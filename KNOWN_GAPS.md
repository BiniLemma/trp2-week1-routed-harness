# Known gaps (final, 12 December 2026)

Every gap I know of, including required features that were built but never exercised in the held-out runs. A figure in RESULTS.md that depends on one of these says so.

## Exercised only in tests, not in the held-out runs

1. **Model switching.** Best made 0 switches on the held-out tasks: all 40 decisions were `stay`. The switching path is shown by:
   - the offline end-to-end test (`tests/e2e.sh`: real Pi CLI, fake providers, 2 switches, 11 of 11 decisions took effect on the same call)
   - the unit tests

   It is not shown with real providers.
2. **Sub-tasks.** The `routed_subtask` tool was offered in every Best run, but the model never called it, so no held-out record has `level: "subtask"`. The code (`subtask.ts`, `index.ts`) is type-checked against Pi 1.8.0, but no test spawns a child Pi.
3. **Compaction.** No held-out run grew long enough for Pi to compact. Handling a compaction as a cache reset (`session_compact` → `cacheResetReason`) is covered by a unit test of the cost model, not by a real compaction.
4. **Floors.** No held-out task touched `payments/` or `auth/`. The floors, including against injected text, are shown only by unit tests.
5. **Effort-only changes and the cache.** No effort change happened on the held-out runs (rung 0↔1 or 2↔3), so on those runs whether a provider keeps its cache when only the reasoning effort changes is still unmeasured. In the demo only (DEMO.md, non-held-out task): Nemotron medium → high at call 3 of run 2 still read its 4,384-token block, while Hydrogen medium → high at call 7 read 0. That is one observation each.
6. **The `score` engine** was never used on the held-out tasks. Best used `rules`. Its weights are hand-set, not trained.

## Prices and caches

7. **Cache lifetimes are assumptions.** Both are set to 300 s; neither provider documents one.
8. **Nemotron's 4,384-token cache blocks are observed, not documented.** All 80 calls in B and Best read a multiple of 4,384, and 20 of 30 warm Best calls had no cache read at all. The policy changed twice:
   - 1.0.0 assumed the whole prefix was cached.
   - 1.1.0 assumed nothing was (from a smoke run whose prompts were too short to fill a block).
   - 1.2.0 models the blocks.

   B's runs informed 1.2.0. B is pinned and not routed, and the change came before Best ran, but the policy was not fixed in advance of every held-out run.
9. **Nemotron's output price differs by source.** The OpenRouter page says $2.20/M; Pi 1.8.0's catalog says $2.15/M. We use $2.20. The input gap (exactly 3.0×) is unaffected.
10. **Reference prices are not money spent.** Actual spend is $0. Pi's own cost figure for A ($0.3244) comes from Pi's built-in price list. It matches our reference spend, but nothing was charged.

## Estimates

11. **First-call output guess.** With no history, the router assumes 800 output tokens. Real first answers were 100–200 tokens, so each first-call estimate is about 2× too high (RESULTS.md). Tool definitions are a fixed 1,400-token allowance, observed once.

## Evaluation

12. **Turn limit of 7.** It is the same for A, B and Best, and quota forced it: Hydrogen allows 20 requests a day per project. Every run stopped at the limit and no task passed, so these runs cannot compare quality. The next step is the same three configurations without a turn limit. That needs a fresh day's quota on both providers: OpenRouter's free limit (about 50 calls a day) cannot cover B and Best at 40 or more turns in one day.
13. **One sample per task, 5 tasks.** Differences of one or two tasks would be noise. No outcome claim reaches beyond these runs. C2, a mechanism claim, also cites the demo on a non-held-out task and says so.
14. **Runs were split across days and keys.** A's tasks ran in 3 jobs, on two Google projects (Default, trp2-project-2) and after one daily reset. Best ran on trp2-project-2. All used the same Pi version, model ids and turn limit.
15. **The step-up thresholds did not fit the turn budget.** "Calls without progress ≥ 8" can never fire in a 7-turn run. "2 failed tool results in the window" never happened. I did not lower the thresholds after seeing the held-out runs, because that would be tuning on the test set. The result is that Best could not escalate.
16. **No key rotation inside the plugin.** On a 429 or 503, the plugin moves the retry to the other provider (`provider_error_fallback`). Different Google projects were used per run instead. The fallback never fired in the held-out runs: Best had 0 failed calls.
17. **The cheap model changed after the interim.** PREDICTIONS.md (9 Dec) names Gemma 4 31B. The final uses Nemotron 3 Ultra :free, because Gemma's free endpoint returned 429s for me and for the tutors. The predictions describe kinds of failure and were scored unchanged.
18. **Test output from tasks was redacted.** A task's own test suite (litellm, in the smoke run) printed fake key-shaped strings. They were replaced with `[REDACTED-test-fixture]` by `scripts/redact_test_keys.sh`. Only run output folders are touched.
19. **The real-provider switch is shown only by a demo, not by the held-out runs.** `scripts/run_demo.sh` runs Best once on a task that is **not** in HELDOUT.md (`BerriAI__litellm-14715`, the smoke-run task). It uses `policy-demo.json`, which is policy 1.2.0 with step-up triggers that fire sooner. Its output is in `demo/` and DEMO.md. It is not part of RESULTS.md, and the held-out runs were not re-run with that policy.
20. **A switch to Gemini 4 from another provider broke the run until a late fix.** In the demo's first run the switch happened, but Google answered HTTP 400 (missing thought signature on Nemotron's earlier tool calls) and Pi does not retry a 400, so the task ended. Plugin 1.0.1 adds Google's documented skip value to those calls (`crossprovider.ts`, one unit test). It was added after the held-out runs; Best made no switches there, so their results do not change. Google says the skip value may lower the model's quality, and that is not measured. The demo's second run shows it works against the real API: Hydrogen answered 7 calls after the switch. That run also showed the router's estimates for Hydrogen after a switch were 61% too low, because Hydrogen cached much less than in configuration A, and an effort-only change read 0 cached tokens (DEMO.md, run 2). The cache model is not yet updated for this.
