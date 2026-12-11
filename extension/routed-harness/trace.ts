/**
 * Decision records (one JSONL line per decision) and the end-of-task receipt.
 *
 * Where records go: $ROUTED_TRACE_DIR, else /logs/agent/routed inside a Harbor task container (Harbor copies
 * /logs/agent back to the job folder), else ./.routed in the working directory.
 *
 * Written by Binyam Lemma (with an AI coding agent) for TRP2 Week 1. Not forked.
 */
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { callCostUsd, costParts, round6, type ModelSpec, type TokenSplit } from "./costs.ts";
import type { Policy } from "./policy.ts";

export function traceDir(cwd: string): string {
	if (process.env.ROUTED_TRACE_DIR) return process.env.ROUTED_TRACE_DIR;
	if (existsSync("/logs/agent")) return "/logs/agent/routed";
	return join(cwd, ".routed");
}

export class TraceWriter {
	readonly dir: string;
	readonly file: string;
	constructor(cwd: string, sessionId: string) {
		this.dir = traceDir(cwd);
		mkdirSync(this.dir, { recursive: true });
		this.file = join(this.dir, `decisions-${sessionId}.jsonl`);
	}
	write(record: Record<string, unknown>): void {
		appendFileSync(this.file, JSON.stringify(record) + "\n");
	}
	writeJson(name: string, data: unknown): string {
		const path = join(this.dir, name);
		writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
		return path;
	}
}

/** Token split from a Pi usage object. Pi reports `input` as the uncached input tokens. */
export function splitFromUsage(u: any): TokenSplit {
	return { uncachedInput: u?.input ?? 0, cacheRead: u?.cacheRead ?? 0, cacheWrite: u?.cacheWrite ?? 0, output: u?.output ?? 0 };
}

export function specForMessage(policy: Policy, provider: string, model: string): ModelSpec | null {
	for (const spec of [policy.models.strong, policy.models.cheap]) if (spec.provider === provider && spec.id === model) return spec;
	return null;
}

export interface CallRow {
	provider: string;
	model: string;
	usage: TokenSplit;
	reported_cost_usd: number;
	latency_ms: number | null;
}

/** Receipt for one task: model mix, cost, cache hit rate and the estimated cost of staying pinned to A's model. */
export function buildReceipt(policy: Policy, calls: CallRow[], switches: number, subtasks: CallRow[] = []) {
	const all = [...calls, ...subtasks];
	const mix: Record<string, { calls: number; input: number; cache_read: number; cache_write: number; output: number; reference_usd: number }> = {};
	let ref = 0;
	let parts = { cached_input_usd: 0, uncached_input_usd: 0, output_usd: 0 };
	let pinnedA = 0;
	let reported = 0;
	let cacheRead = 0;
	let promptTokens = 0;
	const a = policy.models.strong;
	for (const c of all) {
		const key = `${c.provider}/${c.model}`;
		const spec = specForMessage(policy, c.provider, c.model);
		const cost = spec ? callCostUsd(spec.reference_price_usd_per_mtok, c.usage) : 0;
		const pp = spec ? costParts(spec.reference_price_usd_per_mtok, c.usage) : { cached_input_usd: 0, uncached_input_usd: 0, output_usd: 0 };
		mix[key] ??= { calls: 0, input: 0, cache_read: 0, cache_write: 0, output: 0, reference_usd: 0 };
		mix[key].calls++;
		mix[key].input += c.usage.uncachedInput;
		mix[key].cache_read += c.usage.cacheRead;
		mix[key].cache_write += c.usage.cacheWrite;
		mix[key].output += c.usage.output;
		mix[key].reference_usd = round6(mix[key].reference_usd + cost);
		ref += cost;
		parts = { cached_input_usd: parts.cached_input_usd + pp.cached_input_usd, uncached_input_usd: parts.uncached_input_usd + pp.uncached_input_usd, output_usd: parts.output_usd + pp.output_usd };
		// Same token counts and cache split, priced at configuration A's model. An estimate: A would have
		// produced a different conversation, and its cache hits would differ.
		pinnedA += callCostUsd(a.reference_price_usd_per_mtok, c.usage);
		reported += c.reported_cost_usd;
		cacheRead += c.usage.cacheRead;
		promptTokens += c.usage.uncachedInput + c.usage.cacheRead + c.usage.cacheWrite;
	}
	return {
		type: "receipt",
		policy_version: policy.version,
		calls: calls.length,
		subtask_calls: subtasks.length,
		switches,
		model_mix: mix,
		actual_spend_usd: 0,
		actual_spend_label: "free tiers with no billing set up: nothing is charged",
		pi_catalog_cost_usd: round6(reported),
		reference_spend_usd: round6(ref),
		reference_spend_parts_usd: { cached_input: round6(parts.cached_input_usd), uncached_input: round6(parts.uncached_input_usd), output: round6(parts.output_usd) },
		cache_hit_rate: promptTokens > 0 ? Math.round((cacheRead / promptTokens) * 10000) / 10000 : null,
		estimated_cost_if_pinned_to_A_usd: round6(pinnedA),
		estimated_cost_if_pinned_to_A_label: `ESTIMATE: the same token counts priced at ${a.label} reference prices; a pinned run would differ`,
	};
}

export function receiptText(r: ReturnType<typeof buildReceipt>): string {
	const lines = [
		`Routing receipt (policy v${r.policy_version})`,
		`  calls: ${r.calls} main + ${r.subtask_calls} in sub-tasks, model switches: ${r.switches}`,
		...Object.entries(r.model_mix).map(([k, v]) => `  ${k}: ${v.calls} calls, ${v.input + v.cache_read + v.cache_write} in / ${v.output} out tokens, reference $${v.reference_usd.toFixed(4)}`),
		`  actual spend: $${r.actual_spend_usd.toFixed(4)} (free tiers)   reference spend: $${r.reference_spend_usd.toFixed(4)}   (Pi's own figure: $${r.pi_catalog_cost_usd.toFixed(4)})`,
		`  cache hit rate: ${r.cache_hit_rate === null ? "n/a" : (r.cache_hit_rate * 100).toFixed(1) + "%"}`,
		`  pinned to A (estimate): $${r.estimated_cost_if_pinned_to_A_usd.toFixed(4)}`,
	];
	return lines.join("\n");
}
