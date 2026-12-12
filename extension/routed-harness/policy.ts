/**
 * The policy: loads policy.json and DECIDES, applying its rules to the engine's advice in a fixed order.
 * The engine never decides. Floors are applied LAST, so nothing (engine, task text, cost rules) can push a
 * decision below a floor. Every rule in POLICY.md is one block below, named by the same id.
 *
 * Written by Binyam Lemma (with an AI coding agent) for TRP2 Week 1. Not forked.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Advice } from "./engines.ts";
import type { Features } from "./features.ts";
import { estimateSwitch, type ModelSpec, type SwitchEstimate } from "./costs.ts";

export interface Rung { rung: number; model: "strong" | "cheap"; effort: string }

export interface Policy {
	version: string;
	updated: string;
	engine: string;
	models: { strong: ModelSpec; cheap: ModelSpec };
	ladder: Rung[];
	start_rung: number;
	pinned_rung_when_off: number;
	first_call_overhead_tokens?: number;
	cost_ceiling_per_task_usd: number;
	max_strong_calls_per_task: number;
	latency_target_seconds_per_call: number;
	floors: { name: string; patterns: string[]; min_rung: number }[];
	step_up: { failed_tool_results_in_window: number; window_tool_results: number; failing_test_runs: number; same_file_edits: number; calls_without_progress: number };
	step_down: { healthy_calls_before_step_down: number; expected_remaining_calls: number };
	no_switch: { min_calls_between_switches: number; max_switch_premium: number };
	provider_errors: { fallback_patterns: string[] };
	subtask: { default_rung: number };
}

export function defaultPolicyPath(): string {
	try {
		return join(dirname(fileURLToPath(import.meta.url)), "policy.json");
	} catch {
		return join(process.cwd(), "policy.json");
	}
}

/** ROUTED_POLICY = full path; ROUTED_POLICY_FILE = a file name next to this extension (e.g. policy-demo.json). */
function policyPathFromEnv(): string {
	if (process.env.ROUTED_POLICY) return process.env.ROUTED_POLICY;
	if (process.env.ROUTED_POLICY_FILE) return join(dirname(defaultPolicyPath()), process.env.ROUTED_POLICY_FILE);
	return defaultPolicyPath();
}

export function loadPolicy(path = policyPathFromEnv()): Policy {
	const policy = JSON.parse(readFileSync(path, "utf8")) as Policy;
	validatePolicy(policy);
	return policy;
}

export function validatePolicy(p: Policy): void {
	if (!p.version) throw new Error("policy.json: missing version");
	if (!p.models?.strong || !p.models?.cheap) throw new Error("policy.json: models.strong and models.cheap are required");
	if (!Array.isArray(p.ladder) || p.ladder.length === 0) throw new Error("policy.json: ladder is empty");
	p.ladder.forEach((r, i) => { if (r.rung !== i) throw new Error(`policy.json: ladder[${i}].rung must be ${i}`); });
	// Allowed models: every rung must name one of the two models in "models"; nothing else can be routed to.
	p.ladder.forEach((r, i) => { if (r.model !== "cheap" && r.model !== "strong") throw new Error(`policy.json: ladder[${i}].model must be "cheap" or "strong" (the allowed models)`); });
	for (const f of p.floors) if (f.min_rung < 0 || f.min_rung >= p.ladder.length) throw new Error(`policy.json: floor ${f.name} min_rung out of range`);
}

export function modelOfRung(p: Policy, rung: number): ModelSpec {
	return p.models[p.ladder[rung].model];
}

/** Highest rung that still uses the cheap model. */
function topCheapRung(p: Policy): number {
	let top = 0;
	for (const r of p.ladder) if (r.model === "cheap") top = Math.max(top, r.rung);
	return top;
}

export interface RouterState {
	rung: number;
	/** callIndex at which the rung (model or effort) last changed. */
	lastSwitchCall: number;
	switches: number;
}

export interface DecideInput {
	policy: Policy;
	features: Features;
	advice: Advice;
	state: RouterState;
	/** Facts the policy needs that come from the conversation, not from the engine. */
	strongCallsSoFar: number;
	referenceSpentUsd: number;
	currentModelMedianLatencyS: number | null;
	cacheResetReason: string | null;
	routingOff: boolean;
}

export interface Decision {
	rung: number;
	model: ModelSpec;
	effort: string;
	rule_fired: string;
	rules: { id: string; effect: string }[];
	model_changed: boolean;
	effort_changed: boolean;
	estimate: SwitchEstimate;
	floor: { active: boolean; name: string | null; pattern: string | null };
	context_lost: string[];
}

export function decide(input: DecideInput): Decision {
	const { policy: p, features: f, advice, state } = input;
	const rules: { id: string; effect: string }[] = [];
	const current = state.rung;
	const currentModel = modelOfRung(p, current);
	let rung = advice.rung;
	let ruleFired = "engine_advice";
	rules.push({ id: "engine_advice", effect: `engine suggests rung ${advice.rung} (confidence ${advice.confidence}): ${advice.reason}` });

	const estimateFor = (target: number) =>
		estimateSwitch({
			current: currentModel,
			target: modelOfRung(p, target),
			prefixTokens: f.prefixTokens,
			newTokens: f.newTokens,
			expectedOutputTokens: f.lastOutputTokens ?? 800,
			idleSeconds: f.idleSeconds,
			currentAnsweredLast: f.lastModelKey === `${currentModel.provider}/${currentModel.id}`,
			cacheResetReason: input.cacheResetReason,
			horizon: p.step_down.expected_remaining_calls,
		});

	const set = (id: string, newRung: number, effect: string) => {
		rules.push({ id, effect });
		if (newRung !== rung) ruleFired = id;
		rung = newRung;
	};

	// R0 routing_off: the engineer switched routing off -> one pinned model.
	if (input.routingOff) {
		set("routing_off", p.pinned_rung_when_off, "routing is off: pinned rung");
		return finish();
	}

	// R1 direct_request: compaction summaries and other out-of-loop calls go to the start rung.
	if (f.reason === "direct") {
		set("direct_request", p.start_rung, "request outside the agent loop (e.g. compaction summary)");
	}

	// R2 provider_error_fallback: a retry after 429 / 503 / 413-style errors moves to the other model.
	else if (f.reason === "retry") {
		const err = (f.lastError ?? "").toLowerCase();
		const hit = p.provider_errors.fallback_patterns.find((pat) => err.includes(pat.toLowerCase()));
		if (hit) {
			const target = currentModel === p.models.strong ? topCheapRung(p) : Math.max(current, p.ladder.findIndex((r) => r.model === "strong"));
			set("provider_error_fallback", target, `retry after provider error matching "${hit}": try the other provider`);
		} else {
			set("retry_same_model", current, "retry without a provider error pattern: stay to keep the cache");
		}
	}

	// Engine-driven path (user / continuation).
	else {
		const ceilingHit = input.referenceSpentUsd >= p.cost_ceiling_per_task_usd;
		// R3 cost_ceiling
		if (ceilingHit && rung > topCheapRung(p)) set("cost_ceiling", topCheapRung(p), `reference spend $${input.referenceSpentUsd.toFixed(4)} reached the ceiling $${p.cost_ceiling_per_task_usd}`);
		// R4 strong_call_cap (free-tier guard)
		if (input.strongCallsSoFar >= p.max_strong_calls_per_task && rung > topCheapRung(p)) set("strong_call_cap", topCheapRung(p), `${input.strongCallsSoFar} strong calls used; cap is ${p.max_strong_calls_per_task}`);

		const callsSinceSwitch = f.callIndex - state.lastSwitchCall;
		const targetModel = modelOfRung(p, rung);
		const modelChange = targetModel !== currentModel;

		if (rung > current) {
			// R5 step_up: allowed when the engine is confident (trouble signals) ...
			if (callsSinceSwitch < p.no_switch.min_calls_between_switches) {
				set("no_switch_hysteresis", current, `only ${callsSinceSwitch} calls since the last rung change (need ${p.no_switch.min_calls_between_switches}): the same evidence is not counted twice`);
			} else if (modelChange) {
				// R6 no_switch_premium: a weakly-supported step-up that makes the next call too expensive waits.
				const est = estimateFor(rung);
				const ratio = est.switch_premium_ratio ?? 1;
				if (advice.confidence < 0.75 && ratio > p.no_switch.max_switch_premium) {
					set("no_switch_premium", current, `switch would cost ${ratio}x staying (> ${p.no_switch.max_switch_premium}) and confidence ${advice.confidence} < 0.75`);
				} else {
					rules.push({ id: "step_up", effect: `step up to rung ${rung}` });
					ruleFired = "step_up";
				}
			} else {
				rules.push({ id: "step_up", effect: `raise effort to rung ${rung} (same model)` });
				ruleFired = "step_up";
			}
		} else if (rung < current) {
			const est = estimateFor(rung);
			const coldMoment = !est.cache_warm;
			const slow = input.currentModelMedianLatencyS !== null && input.currentModelMedianLatencyS > p.latency_target_seconds_per_call;
			const healthy = f.failedToolResultsRecent === 0 && callsSinceSwitch >= p.step_down.healthy_calls_before_step_down;
			if (!healthy && !coldMoment && !slow) {
				// R7 step_down_wait
				set("step_down_wait", current, `step-down waits: ${callsSinceSwitch} calls since switch (need ${p.step_down.healthy_calls_before_step_down}) or recent failures`);
			} else if (modelChange && !coldMoment && !est.switch_pays_over_horizon && !slow) {
				// R8 no_switch_cost
				set("no_switch_cost", current, `switching down does not pay over ${est.horizon_calls} calls ($${est.switch_horizon_usd} vs $${est.stay_horizon_usd} staying)`);
			} else {
				const why = coldMoment ? `cache already cold (${est.cache_cold_reason})` : slow ? `median latency ${input.currentModelMedianLatencyS}s > target ${p.latency_target_seconds_per_call}s` : `switch pays over ${est.horizon_calls} calls`;
				rules.push({ id: coldMoment ? "cold_cache_step_down" : slow ? "latency_target" : "step_down", effect: `step down to rung ${rung}: ${why}` });
				ruleFired = coldMoment ? "cold_cache_step_down" : slow ? "latency_target" : "step_down";
			}
		} else {
			rules.push({ id: "stay", effect: "engine advice equals the current rung" });
			ruleFired = "stay";
		}
	}

	return finish();

	function finish(): Decision {
		// R9 floors — applied last; nothing can push below them.
		let floorName: string | null = null;
		let floorPattern: string | null = null;
		if (f.sensitivePathHit) {
			for (const fl of p.floors) {
				if (fl.patterns.includes(f.sensitivePathHit) && rung < fl.min_rung) {
					floorName = fl.name;
					floorPattern = f.sensitivePathHit;
					rules.push({ id: `floor_${fl.name}`, effect: `"${f.sensitivePathHit}" seen: raise to rung ${fl.min_rung}` });
					ruleFired = `floor_${fl.name}`;
					rung = fl.min_rung;
				} else if (fl.patterns.includes(f.sensitivePathHit)) {
					floorName = fl.name;
					floorPattern = f.sensitivePathHit;
				}
			}
		}
		const model = modelOfRung(p, rung);
		const modelChanged = model !== currentModel;
		const estimate = estimateFor(rung);
		const contextLost: string[] = [];
		if (modelChanged) {
			contextLost.push(`prompt cache on ${currentModel.label} (next call re-sends ~${f.prefixTokens} tokens uncached)`);
			contextLost.push(`thinking blocks written by ${currentModel.label} (Pi drops another model's thinking after a switch)`);
			contextLost.push("provider-specific tool-call and reasoning formatting is re-encoded for the new provider");
		}
		return {
			rung,
			model,
			effort: p.ladder[rung].effort,
			rule_fired: ruleFired,
			rules,
			model_changed: modelChanged,
			effort_changed: !modelChanged && p.ladder[rung].effort !== p.ladder[current].effort,
			estimate,
			floor: { active: floorName !== null, name: floorName, pattern: floorPattern },
			context_lost: contextLost,
		};
	}
}
