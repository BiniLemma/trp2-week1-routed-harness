/**
 * routed-harness: a Pi 1.8.0 extension that routes each LLM call (and each sub-task) between a strong and a
 * cheap model, prices every switch against the warm cache, logs every decision as JSONL, prints a receipt,
 * and can be switched off with one command.
 *
 * Model:   select `routed/auto` (pi --provider routed --model auto)
 * Commands: /route            explain the latest decisions in plain words
 *           /route off        switch routing off: pin Pi to one model (policy.pinned_rung_when_off)
 *           /route on         switch routing back on
 *           /route receipt    show the receipt so far
 * Env:     ROUTED_ENGINE=rules|score   ROUTED_POLICY=path   ROUTED_OFF=1   ROUTED_TRACE_DIR=dir
 *
 * Built on Pi's virtual-model API (docs/virtual-models.md). The registerVirtualModel/route pattern follows
 * Pi's examples/extensions/jev-router.ts (MIT, Earendil); the engines, policy, cost model, traces, receipt
 * and commands are my own (Binyam Lemma, with an AI coding agent).
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { callCostUsd, round6 } from "./costs.ts";
import { getEngine } from "./engines.ts";
import { extractFeatures } from "./features.ts";
import { decide, loadPolicy, modelOfRung, type RouterState } from "./policy.ts";
import { addMissingGeminiSignatures, SKIP_SIGNATURE } from "./crossprovider.ts";
import { renderSpec, runSubtask } from "./subtask.ts";
import { buildReceipt, receiptText, specForMessage, splitFromUsage, TraceWriter, type CallRow } from "./trace.ts";

export const PLUGIN_VERSION = "1.0.1"; // 1.0.1 (12 Dec, after the held-out runs): Gemini thought-signature fix, crossprovider.ts
const VIRTUAL_PROVIDER = "routed";
const VIRTUAL_ID = "auto";

function piVersion(): string | null {
	try {
		let dir = dirname(realpathSync(process.argv[1] ?? "."));
		for (let i = 0; i < 6 && dir && dir !== "/"; i++) {
			const pkg = join(dir, "package.json");
			if (existsSync(pkg)) {
				const data = JSON.parse(readFileSync(pkg, "utf8"));
				if (String(data.name).includes("pi-coding-agent")) return data.version ?? null;
			}
			dir = dirname(dir);
		}
	} catch {}
	return null;
}

function median(xs: number[]): number | null {
	if (xs.length === 0) return null;
	const s = [...xs].sort((a, b) => a - b);
	const m = Math.floor(s.length / 2);
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export default function routedHarness(pi: ExtensionAPI) {
	// Sub-task children are started pinned to one model by the parent, which records their usage.
	if (process.env.ROUTED_CHILD === "1") return;

	const policy = loadPolicy();
	const engine = getEngine(process.env.ROUTED_ENGINE || policy.engine);
	let routingOff = process.env.ROUTED_OFF === "1";
	let writer: TraceWriter | null = null;
	let sessionId = `pid${process.pid}`;
	let cacheResetReason: string | null = null;
	let pending: Record<string, any> | null = null;
	let seq = 0;
	const recent: Record<string, any>[] = [];
	const calls: CallRow[] = [];
	const subCalls: CallRow[] = [];
	const latencies = new Map<string, number[]>();
	let switches = 0;
	const taskId = process.env.ROUTED_TASK_ID || null;

	const getWriter = (cwd: string) => (writer ??= new TraceWriter(cwd, sessionId));
	const remember = (rec: Record<string, any>) => {
		recent.push(rec);
		if (recent.length > 50) recent.shift();
	};

	pi.on("session_start", async (event, ctx) => {
		try { sessionId = ctx.sessionManager.getSessionId() || sessionId; } catch {}
		writer = new TraceWriter(ctx.cwd, sessionId);
		writer.write({
			type: "plugin_loaded",
			ts: new Date().toISOString(),
			plugin: "routed-harness",
			plugin_version: PLUGIN_VERSION,
			policy_version: policy.version,
			engine: engine.name,
			pi_version: piVersion(),
			in_harbor: existsSync("/logs/agent"),
			cwd: ctx.cwd,
			session_id: sessionId,
			task_id: taskId,
			routing_off: routingOff,
			start_reason: event.reason,
		});
	});

	pi.registerVirtualModel<RouterState>({
		provider: VIRTUAL_PROVIDER,
		id: VIRTUAL_ID,
		name: `Routed (policy v${policy.version}, ${engine.name} engine)`,
		thinkingLevels: ["medium"],
		contextWindow: 1_000_000,
		maxTokens: 65_536,
		async route(request, ctx) {
			const now = Date.now();
			const state: RouterState = request.state ?? { rung: policy.start_rung, lastSwitchCall: 0, switches: 0 };
			const f = extractFeatures(request.messages, request.reason, {
				window: policy.step_up.window_tool_results,
				sensitivePatterns: policy.floors.flatMap((fl) => fl.patterns),
				now,
				failedMessage: request.failed?.message,
				firstCallOverheadTokens: policy.first_call_overhead_tokens ?? 0,
			});
			const advice = engine.suggest(f, state.rung, policy);

			// Facts from the conversation the policy needs (computed, not taken from the engine).
			let strongCalls = 0;
			let refSpent = subCalls.reduce((s, c) => s + (specForMessage(policy, c.provider, c.model) ? callCostUsd(specForMessage(policy, c.provider, c.model)!.reference_price_usd_per_mtok, c.usage) : 0), 0);
			for (const m of request.messages as any[]) {
				if (m.role !== "assistant" || !m.usage) continue;
				const spec = specForMessage(policy, m.provider, m.model);
				if (spec === policy.models.strong) strongCalls++;
				if (spec) refSpent += callCostUsd(spec.reference_price_usd_per_mtok, splitFromUsage(m.usage));
			}
			const cur = modelOfRung(policy, state.rung);
			const curLat = median((latencies.get(`${cur.provider}/${cur.id}`) ?? []).slice(-3));

			const resetReason = cacheResetReason;
			if (request.reason !== "direct") cacheResetReason = null;
			const d = decide({
				policy,
				features: f,
				advice,
				state,
				strongCallsSoFar: strongCalls,
				referenceSpentUsd: refSpent,
				currentModelMedianLatencyS: curLat === null ? null : Math.round(curLat / 100) / 10,
				cacheResetReason: resetReason,
				routingOff,
			});

			const model = ctx.modelRegistry.find(d.model.provider, d.model.id);
			if (!model) throw new Error(`routed-harness: ${d.model.provider}/${d.model.id} is not in Pi's model catalog`);

			let newState: RouterState | undefined;
			if (request.reason !== "direct" && (d.rung !== state.rung)) {
				newState = { rung: d.rung, lastSwitchCall: f.callIndex, switches: state.switches + (d.model_changed ? 1 : 0) };
			}
			if (request.reason !== "direct" && d.model_changed) switches++;

			const from = policy.ladder[state.rung];
			const record = {
				type: "decision",
				level: "call",
				id: `${sessionId}-${++seq}`,
				ts: new Date(now).toISOString(),
				session_id: sessionId,
				task_id: taskId,
				call_index: f.callIndex,
				request_reason: request.reason,
				engine: { name: engine.name, inputs: f, output: advice },
				policy: {
					version: policy.version,
					rule_fired: d.rule_fired,
					rules: d.rules,
					from: { rung: state.rung, model: `${cur.provider}/${cur.id}`, effort: from.effort },
					to: { rung: d.rung, model: `${d.model.provider}/${d.model.id}`, effort: d.effort },
					floor: d.floor,
					routing_off: routingOff,
				},
				switched: d.model_changed && request.reason !== "direct",
				effort_changed: d.effort_changed,
				estimate: d.estimate,
				estimate_for_chosen_usd: d.model_changed ? d.estimate.switch_next_usd : d.estimate.stay_next_usd,
				context_lost: d.context_lost,
				cache_reset_reason: resetReason,
				context_sent: "full conversation as assembled by Pi; the only change the plugin can make is request_patch (Gemini thought signatures), recorded below when it happens",
				request_patch: null as any,
				usage: null as any,
				outcome: null as any,
			};
			pending = record;
			return { model, thinkingLevel: d.effort as any, state: newState };
		},
	});

	// The only place the plugin changes an outgoing request (see crossprovider.ts and DESIGN.md §5):
	// Google payloads only, adds the documented skip value to tool calls that carry no thought signature
	// (written by another provider before a switch). Text, system instruction and tools are not changed.
	pi.on("before_provider_request", async (event, _ctx) => {
		const { payload, patched } = addMissingGeminiSignatures(event.payload);
		if (!patched) return undefined;
		if (pending) pending.request_patch = { field: "contents[].parts[].thoughtSignature", value: SKIP_SIGNATURE, function_calls_patched: patched, why: "tool calls written by another provider have no Gemini thought signature; without one Gemini 4 returns HTTP 400" };
		return payload;
	});

	pi.on("message_end", async (event, ctx) => {
		const m: any = event.message;
		if (m?.role !== "assistant") return;
		const latency = m.timestamp ? Date.now() - m.timestamp : null;
		const key = `${m.provider}/${m.model}`;
		if (latency !== null && m.stopReason !== "error") {
			const arr = latencies.get(key) ?? [];
			arr.push(latency);
			latencies.set(key, arr);
		}
		const spec = specForMessage(policy, m.provider, m.model);
		const split = splitFromUsage(m.usage);
		const refCost = spec ? callCostUsd(spec.reference_price_usd_per_mtok, split) : 0;
		calls.push({ provider: m.provider, model: m.model, usage: split, reported_cost_usd: m.usage?.cost?.total ?? 0, latency_ms: latency });
		const usage = {
			provider: m.provider,
			model: m.model,
			thinking_level: m.thinkingLevel ?? null,
			uncached_input: split.uncachedInput,
			cache_read: split.cacheRead,
			cache_write: split.cacheWrite,
			output: split.output,
			reported_cost_usd: m.usage?.cost?.total ?? 0,
			reference_cost_usd: round6(refCost),
			latency_ms: latency,
			stop_reason: m.stopReason,
			error: m.errorMessage ?? null,
		};
		const w = getWriter(ctx.cwd);
		if (pending) {
			pending.usage = usage;
			pending.estimate_error_usd = round6(refCost - (pending.estimate_for_chosen_usd ?? 0));
			w.write(pending);
			remember(pending);
			pending = null;
		} else {
			// A call the router did not route (routing switched off with /route off, or another model selected).
			const rec = { type: "call", id: `${sessionId}-${++seq}`, ts: new Date().toISOString(), session_id: sessionId, task_id: taskId, routing_off: routingOff, usage, outcome: null };
			w.write(rec);
			remember(rec);
		}
	});

	pi.on("session_compact", async (event, ctx) => {
		cacheResetReason = `Pi compaction (${event.reason}): the conversation prefix changed, so every provider cache is cold`;
		getWriter(ctx.cwd).write({ type: "compaction", ts: new Date().toISOString(), session_id: sessionId, task_id: taskId, reason: event.reason, will_retry: event.willRetry, note: "treated as a cache reset for the next decision" });
	});

	const writeReceipt = (ctx: ExtensionContext) => {
		if (calls.length === 0 && subCalls.length === 0) return null;
		const receipt = { ...buildReceipt(policy, calls, switches, subCalls), ts: new Date().toISOString(), session_id: sessionId, task_id: taskId };
		const w = getWriter(ctx.cwd);
		w.writeJson(`receipt-${sessionId}.json`, receipt);
		return receipt;
	};

	pi.on("agent_settled", async (_event, ctx) => {
		const r = writeReceipt(ctx);
		if (!r) return;
		const text = receiptText(r);
		if (ctx.hasUI) ctx.ui.notify(text, "info");
		else process.stderr.write(text + "\n");
	});

	pi.on("session_shutdown", async (_event, ctx) => {
		const r = writeReceipt(ctx);
		if (r) getWriter(ctx.cwd).write(r);
	});

	const plain = (r: Record<string, any>): string => {
		if (r.type === "call") return `• ${r.usage.provider}/${r.usage.model}: not routed (routing ${r.routing_off ? "off" : "not selected"}), ${r.usage.uncached_input + r.usage.cache_read} in / ${r.usage.output} out tokens.`;
		if (r.level === "subtask") return `• Sub-task on ${r.policy.to.model} (${r.policy.to.effort}) — ${r.policy.rule_fired}. It got only a written spec (~${r.estimate.prefix_tokens} tokens), not the history.`;
		const p = r.policy;
		const moved = r.switched ? `switched ${p.from.model} → ${p.to.model}` : `stayed on ${p.to.model}`;
		const rule = p.rules.filter((x: any) => x.id === p.rule_fired).map((x: any) => x.effect).join("; ") || p.rule_fired;
		const est = r.estimate;
		const cost = `next call est. (reference): stay $${est.stay_next_usd.toFixed(4)} vs switch $${est.switch_next_usd.toFixed(4)}; cache ${est.cache_warm ? "warm" : "cold: " + est.cache_cold_reason}`;
		const actual = r.usage ? `; actual ${r.usage.uncached_input + r.usage.cache_read + r.usage.cache_write} in (${r.usage.cache_read} cached) / ${r.usage.output} out, reference $${r.usage.reference_cost_usd.toFixed(4)}` : "";
		return `• Call ${r.call_index + 1} (${r.request_reason}): ${moved} at effort ${p.to.effort} — rule ${p.rule_fired}: ${rule}. ${cost}${actual}.`;
	};

	pi.registerCommand("route", {
		description: "Explain recent routing decisions; /route off | on | receipt",
		handler: async (args, ctx) => {
			const arg = (args ?? "").trim().toLowerCase();
			const say = (text: string) => (ctx.hasUI ? ctx.ui.notify(text, "info") : process.stderr.write(text + "\n"));
			if (arg === "off") {
				routingOff = true;
				const pinned = modelOfRung(policy, policy.pinned_rung_when_off);
				const model = ctx.modelRegistry.find(pinned.provider, pinned.id);
				const ok = model ? await pi.setModel(model) : false;
				getWriter(ctx.cwd).write({ type: "routing_off", ts: new Date().toISOString(), session_id: sessionId, pinned: `${pinned.provider}/${pinned.id}`, set_model_ok: ok });
				say(`Routing is OFF. Pi is pinned to ${pinned.label} (${pinned.provider}/${pinned.id}). Use /route on to turn it back on.`);
				return;
			}
			if (arg === "on") {
				routingOff = false;
				const v = ctx.modelRegistry.find(VIRTUAL_PROVIDER, VIRTUAL_ID);
				const ok = v ? await pi.setModel(v) : false;
				getWriter(ctx.cwd).write({ type: "routing_on", ts: new Date().toISOString(), session_id: sessionId, set_model_ok: ok });
				say(`Routing is ON (${VIRTUAL_PROVIDER}/${VIRTUAL_ID}, policy v${policy.version}, ${engine.name} engine).`);
				return;
			}
			if (arg === "receipt") {
				const r = writeReceipt(ctx);
				say(r ? receiptText(r) : "No calls yet.");
				return;
			}
			const n = Number.parseInt(arg, 10) || 5;
			const items = recent.slice(-n);
			say(items.length ? [`Last ${items.length} routing decisions (policy v${policy.version}, ${engine.name} engine, routing ${routingOff ? "OFF" : "ON"}):`, ...items.map(plain)].join("\n") : "No routing decisions yet.");
		},
	});

	pi.registerTool({
		name: "routed_subtask",
		label: "Routed sub-task",
		description: "Hand a self-contained piece of work to a fresh sub-agent that sees only a written spec (not this conversation). The routing policy picks its model.",
		promptSnippet: "Delegate a self-contained investigation to a fresh sub-agent with a written spec",
		promptGuidelines: [
			"Use routed_subtask for self-contained investigations that would add a lot of output to this conversation, such as finding where something is defined and summarising it, or running the test suite and summarising the failures.",
			"When calling routed_subtask, write known_facts so the sub-agent does not have to rediscover what you already know.",
		],
		parameters: Type.Object({
			goal: Type.String({ description: "What the sub-agent must achieve" }),
			known_facts: Type.String({ description: "What is already known: findings, constraints, file locations" }),
			files: Type.Array(Type.String(), { description: "Files that matter" }),
			done_when: Type.String({ description: "How the sub-agent knows it is finished" }),
		}),
		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			const spec = { goal: params.goal, known_facts: params.known_facts, files: params.files ?? [], done_when: params.done_when };
			const prompt = renderSpec(spec);
			const specTokens = Math.ceil(prompt.length / 4);
			let rung = routingOff ? policy.pinned_rung_when_off : policy.subtask.default_rung;
			let rule = routingOff ? "routing_off" : "subtask_default";
			let floor: any = { active: false, name: null, pattern: null };
			for (const fl of policy.floors) {
				const hit = fl.patterns.find((p) => prompt.includes(p));
				if (hit) {
					floor = { active: true, name: fl.name, pattern: hit };
					if (rung < fl.min_rung) { rung = fl.min_rung; rule = `floor_${fl.name}`; }
				}
			}
			const target = modelOfRung(policy, rung);
			const effort = policy.ladder[rung].effort;
			const estimate = {
				prefix_tokens: specTokens,
				cache_warm: false,
				cache_cold_reason: "fresh sub-task context",
				first_call_reference_usd: round6(callCostUsd(target.reference_price_usd_per_mtok, { uncachedInput: 0, cacheRead: 0, cacheWrite: specTokens, output: 800 })),
			};
			const res = await runSubtask(target, effort, prompt, ctx.cwd, signal);
			const rows: CallRow[] = res.calls.map((c) => ({ provider: c.provider, model: c.model, usage: splitFromUsage(c.usage), reported_cost_usd: c.usage?.cost?.total ?? 0, latency_ms: c.latency_ms }));
			subCalls.push(...rows);
			const refCost = rows.reduce((s, c) => { const sp = specForMessage(policy, c.provider, c.model); return s + (sp ? callCostUsd(sp.reference_price_usd_per_mtok, c.usage) : 0); }, 0);
			const record = {
				type: "decision",
				level: "subtask",
				id: `${sessionId}-${++seq}`,
				ts: new Date().toISOString(),
				session_id: sessionId,
				task_id: taskId,
				engine: { name: "policy_subtask_rule", inputs: { spec, spec_tokens: specTokens }, output: { rung, confidence: 1, reason: rule } },
				policy: { version: policy.version, rule_fired: rule, rules: [{ id: rule, effect: `sub-task runs on rung ${rung}` }], from: null, to: { rung, model: `${target.provider}/${target.id}`, effort }, floor, routing_off: routingOff },
				switched: false,
				estimate,
				context_sent: `written spec only (~${specTokens} tokens); parent history, thinking and cache are not passed`,
				context_lost: ["the parent's full history (replaced by the spec)", "any prompt cache: the sub-task starts cold"],
				usage: { calls: rows.length, uncached_input: rows.reduce((s, c) => s + c.usage.uncachedInput, 0), cache_read: rows.reduce((s, c) => s + c.usage.cacheRead, 0), cache_write: rows.reduce((s, c) => s + c.usage.cacheWrite, 0), output: rows.reduce((s, c) => s + c.usage.output, 0), reported_cost_usd: rows.reduce((s, c) => s + c.reported_cost_usd, 0), reference_cost_usd: round6(refCost), error: res.error },
				outcome: null,
			};
			getWriter(ctx.cwd).write(record);
			remember(record);
			const text = res.error && !res.text ? `Sub-task failed: ${res.error}` : res.text || "(sub-task returned no text)";
			return { content: [{ type: "text", text }], details: { model: `${target.provider}/${target.id}`, effort, calls: rows.length, error: res.error } };
		},
	});
}
