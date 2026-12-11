/**
 * Decision engines. An engine only gives ADVICE: a rung on the ladder (model + effort) and a confidence.
 * The policy (policy.ts) decides. Both engines use no LLM, so they cost nothing and cannot be talked into
 * a cheaper model by text in the task.
 *
 * Shared interface: suggest(features, currentRung, policy) -> Advice. Swap engines with the "engine" field
 * in policy.json or the ROUTED_ENGINE environment variable; the policy code does not change.
 *
 * Written by Binyam Lemma (with an AI coding agent) for TRP2 Week 1. Not forked.
 */
import type { Features } from "./features.ts";
import type { Policy } from "./policy.ts";

export interface Advice {
	rung: number;
	confidence: number;
	reason: string;
}

export interface Engine {
	name: string;
	suggest(f: Features, currentRung: number, policy: Policy): Advice;
}

/** Engine 1: explicit rules on run signals. */
export const rulesEngine: Engine = {
	name: "rules",
	suggest(f, currentRung, policy) {
		const up = policy.step_up;
		const top = policy.ladder.length - 1;
		const signals: string[] = [];
		if (f.failedToolResultsRecent >= up.failed_tool_results_in_window) signals.push(`${f.failedToolResultsRecent} failed tool results in the last ${up.window_tool_results}`);
		if (f.failingTestRuns >= up.failing_test_runs) signals.push(`${f.failingTestRuns} failing test runs`);
		if (f.maxSameFileEdits >= up.same_file_edits) signals.push(`${f.maxSameFileEdits} edits to ${f.mostEditedFile}`);
		if (f.callsWithoutProgress >= up.calls_without_progress) signals.push(`${f.callsWithoutProgress} calls without a successful edit`);
		if (signals.length > 0) {
			return { rung: Math.min(top, currentRung + 1), confidence: Math.min(0.95, 0.6 + 0.15 * signals.length), reason: `step-up signals: ${signals.join("; ")}` };
		}
		return { rung: policy.start_rung, confidence: 0.6, reason: "no trouble signals: routine work fits the start rung" };
	},
};

/**
 * Engine 2: a small logistic score on the same features with hand-set weights (not trained on data;
 * see KNOWN_GAPS.md). Probability that the work needs a stronger rung -> rung.
 */
export const scoreEngine: Engine = {
	name: "score",
	suggest(f, currentRung, policy) {
		const top = policy.ladder.length - 1;
		const z =
			-2.2 +
			0.9 * f.failedToolResultsRecent +
			0.8 * Math.min(f.failingTestRuns, 4) +
			0.5 * Math.min(f.maxSameFileEdits, 6) +
			0.15 * Math.min(f.callsWithoutProgress, 20) +
			0.4 * Math.log(Math.max(1, f.prefixTokens) / 30_000);
		const p = 1 / (1 + Math.exp(-z));
		let rung = p > 0.85 ? 3 : p > 0.7 ? 2 : p > 0.55 ? 1 : 0;
		rung = Math.min(top, Math.max(policy.start_rung, rung));
		return { rung, confidence: Math.round(Math.abs(p - 0.5) * 200) / 100, reason: `score p(needs stronger)=${p.toFixed(2)} (z=${z.toFixed(2)})` };
	},
};

export const ENGINES: Record<string, Engine> = { rules: rulesEngine, score: scoreEngine };

export function getEngine(name: string): Engine {
	const engine = ENGINES[name];
	if (!engine) throw new Error(`Unknown engine "${name}". Known: ${Object.keys(ENGINES).join(", ")}`);
	return engine;
}
