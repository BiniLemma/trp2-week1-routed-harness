// Prints when a switch pays for the model pool in policy.json. Run: node --experimental-strip-types scripts/switch_economics.ts
import { estimateSwitch, nextCallCost } from "../extension/routed-harness/costs.ts";
import { loadPolicy } from "../extension/routed-harness/policy.ts";
const p = loadPolicy(new URL("../extension/routed-harness/policy.json", import.meta.url).pathname);
const S = p.models.strong, C = p.models.cheap;
for (const [cur, tgt, name] of [[S, C, "Hydrogen->Nemotron (step down)"], [C, S, "Nemotron->Hydrogen (step up)"]] as const) {
  for (const prefix of [33_000, 60_000, 120_000]) {
    const e = estimateSwitch({ current: cur, target: tgt, prefixTokens: prefix, newTokens: 1000, expectedOutputTokens: 500, idleSeconds: 10, currentAnsweredLast: true, cacheResetReason: null, horizon: 6 });
    const stayWarm = nextCallCost(cur, prefix, 1000, 500, true), tgtWarm = nextCallCost(tgt, prefix, 1000, 500, true);
    const be = stayWarm > tgtWarm ? (e.switch_next_usd - e.stay_next_usd) / (stayWarm - tgtWarm) : Infinity;
    const cold = estimateSwitch({ current: cur, target: tgt, prefixTokens: prefix, newTokens: 1000, expectedOutputTokens: 500, idleSeconds: 999, currentAnsweredLast: true, cacheResetReason: null, horizon: 6 });
    console.log(name, prefix, "stay", e.stay_next_usd, "switch", e.switch_next_usd, "x", e.switch_premium_ratio, "warm/call stay", stayWarm.toFixed(6), "target", tgtWarm.toFixed(6), "breakeven calls after switch", be.toFixed(1), "| cold: stay", cold.stay_next_usd, "switch", cold.switch_next_usd);
  }
}
