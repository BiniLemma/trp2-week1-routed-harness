// Prints when a switch pays for the model pool in policy.json (reference prices, 1,000 new + 500 output tokens per call).
// Run: node --experimental-strip-types scripts/switch_economics.ts
import { estimateSwitch, nextCallCost } from "../extension/routed-harness/costs.ts";
import { loadPolicy } from "../extension/routed-harness/policy.ts";
const p = loadPolicy(new URL("../extension/routed-harness/policy.json", import.meta.url).pathname);
const S = p.models.strong, C = p.models.cheap;
const perCall = (m: typeof S, prefix: number) => nextCallCost(m, prefix, 1000, 500, m.cache_ttl_seconds > 0);
console.log(`policy ${p.version}: ${S.label} lifetime ${S.cache_ttl_seconds}s, ${C.label} lifetime ${C.cache_ttl_seconds}s`);
for (const [cur, tgt, name] of [[S, C, "Hydrogen -> Nemotron"], [C, S, "Nemotron -> Hydrogen"]] as const) {
	for (const prefix of [5_000, 15_000, 33_000, 60_000, 120_000]) {
		const e = estimateSwitch({ current: cur, target: tgt, prefixTokens: prefix, newTokens: 1000, expectedOutputTokens: 500, idleSeconds: 10, currentAnsweredLast: true, cacheResetReason: null, horizon: 6 });
		const sc = perCall(cur, prefix), tc = perCall(tgt, prefix);
		const be = sc > tc ? Math.max(0, (e.switch_next_usd - e.stay_next_usd) / (sc - tc)) : Infinity;
		const cold = estimateSwitch({ current: cur, target: tgt, prefixTokens: prefix, newTokens: 1000, expectedOutputTokens: 500, idleSeconds: 9999, currentAnsweredLast: true, cacheResetReason: "idle", horizon: 6 });
		console.log(`${name} prefix ${prefix}: next call stay $${e.stay_next_usd.toFixed(4)} (${e.cache_warm ? "warm" : "cold"}) vs switch $${e.switch_next_usd.toFixed(4)} | per later call stay $${sc.toFixed(4)} vs $${tc.toFixed(4)} | pays back after ${Number.isFinite(be) ? be.toFixed(1) + " calls" : "never (on cost)"} | 6-call horizon: stay $${e.stay_horizon_usd.toFixed(4)} vs switch $${e.switch_horizon_usd.toFixed(4)} | if current cache cold: stay $${cold.stay_next_usd.toFixed(4)} vs switch $${cold.switch_next_usd.toFixed(4)}`);
	}
}
