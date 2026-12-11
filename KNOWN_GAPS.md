# Known gaps (draft, 11 Dec 2026; finished after the held-out runs)

Every gap I know of. A number in RESULTS.md that depends on one of these says so.

## Prices and caches
1. **Cache lifetimes and blocks.** Both lifetimes (300 s) are assumptions; neither provider documents one. Nemotron's 4,384-token block size was observed in configuration B's runs (11-12 Dec), not documented, and some warm Nemotron calls still got no cache hit. The policy changed twice on the way:
   - 1.0.0 assumed the whole prefix was cached.
   - 1.1.0 assumed nothing was cached (from a smoke run whose prompts were too short).
   - 1.2.0 models the blocks.
   B's runs informed 1.2.0, but B is pinned and not routed, and the change came before Best ran. The trade-off is that the policy was not fixed in advance of all held-out runs.
1b. **Price vs quota trade-off.** Above about 35K tokens, a warm Hydrogen session is cheaper on reference prices than switching down (DESIGN.md §4). The policy still starts on Nemotron and caps Hydrogen at 8 calls per task, because Hydrogen's free quota is 20 requests a day.
2. **Nemotron's output price differs between sources.** The OpenRouter model page (checked 11 Dec 2026) says $2.20/M; Pi 1.8.0's bundled catalog says $2.15/M. The policy uses $2.20. The input gap (exactly 3.0×) is unaffected.
3. **Reference prices are not paid prices.** Actual spend is $0 (free tiers). All costs are reference costs: the same tokens at the paid endpoints' published prices.
4. **Effort-only changes and the cache.** Neither provider documents whether changing reasoning effort keeps the cache. We have not measured it yet; the `cache_read` of the first call after rung 0↔1 or 2↔3 in `traces/` will show it.

## Plugin
5. **The `score` engine's weights are hand-set, not trained.** No labelled data was used. It is the second engine, not the one named Best.
6. **The prefix estimate is approximate.** It is the last reported usage plus 4 characters per token for messages added since. `estimate_error_usd` in each record shows the drift.
6b. **Tool definitions are invisible to the router.** Their size is a fixed 1,400-token allowance (observed once), used only on the first call.
7. **Floors match text, not effects.** The floor fires when `payments/` or `auth/` appears in the task text or in tool-call arguments (paths, commands). A change that reaches those directories without naming them would not trigger it.
8. **The latency rule only sees this process.** Latencies are kept in memory and start empty in each Pi process.
9. **Sub-tasks happen only if the model calls `routed_subtask`.** The tool is offered with guidelines, but the model may never use it. If no sub-task appears in the Best traces, that level is shown only by the offline test.
10. **No key rotation inside the plugin.** On a 429 the plugin moves the retry to the other provider. Switching between Google projects' keys happens between runs, not within one.

## Evaluation
11. **Free-tier limits.** Gemini 4 Hydrogen allows 20 requests a day per project; OpenRouter `:free` models allow 50 a day per account. A SWE-rebench task can take dozens of calls. Runs that hit these limits fail with 429 errors, and that is reported as what happened, not hidden.
12. **`max_turns` is 40 for every configuration.** This caps the calls per task to fit the free tiers. Some tasks might pass with more turns.
13. **One sample per task.** With one run per configuration and task, a difference of one or two tasks is within run-to-run noise.
14. **The cheap model changed after the interim.** The interim world used Gemma 4 31B. The final uses Nemotron 3 Ultra :free, because Gemma's free endpoint returned 429s for us and for the tutors.
