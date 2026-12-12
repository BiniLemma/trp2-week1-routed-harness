# Failures

Every failure seen in my Week 1 runs: the smoke run, the held-out runs of A, B and Best, and the dashboards. Each is matched to the scenarios in PREDICTIONS.md (S1, S2 and S3, committed on 9 Dec) or marked as not predicted. The evidence for each is named so it can be checked.

## Failures seen

| # | What failed | Mechanism | Scenario | Evidence |
|---|---|---|---|---|
| F1 | **Google's free-tier daily and per-minute limits were exceeded** | Default Gemini Project: Hydrogen **22 / 20 requests per day** and **7 / 5 per minute**. trp2-project-2: **14 / 20 per day** and **7 / 5 per minute**. Pi sends calls faster than 5 a minute. | **S3** | `evidence/google-ratelimit-default-12dec.png`, `evidence/google-ratelimit-project2-12dec.png` |
| F2 | **Three `503 UNAVAILABLE` errors from Google** in configuration A | "This model is currently experiencing high demand". Pi retried after 2 s, 4 s and 8 s, then succeeded. Those three calls count as failed, and that task's wall-clock rose to 145.7 s. | **S3** | `runs/A/A-20261211-235215/pyinfra-dev__pyinfra-1679_interf__*/agent/pi.txt` (`auto_retry_start` ×3), RESULTS.md |
| F3 | **All 15 held-out runs failed** (0 of 5 passed in A, B and Best) | Every run stopped at the 7-turn limit (`stopReason: "aborted"`). The limit was set to 7 because of the free-tier quotas in F1: with more turns, some held-out tasks would have had no result at all. | **S3** (consequence) | `results/results.json`, RESULTS.md |
| F4 | **The router never escalated** (40 of 40 Best decisions were `stay`) | The step-up thresholds were never reached within 7 calls. The most failed tool results in the window was 1 (the rule needs 2), and calls without progress reached 7 (it needs 8). The thresholds suited longer runs than the quota allowed. | Not predicted (a design gap in my plugin) | `traces/*/decisions-*.jsonl` (`engine.inputs`, `policy.rule_fired`) |
| F5 | **My model of Nemotron's cache was wrong twice before Best ran** | 1.0.0 assumed the whole prefix was cached. 1.1.0 assumed nothing was, because the smoke run's prompts (2.6K–4.6K tokens) were shorter than one cache block. The endpoint actually caches whole **4,384-token blocks** and sometimes misses. Fixed in 1.2.0 before the Best runs. | Not predicted. This is **not** S2: the cached count was read correctly every time, and what was wrong was my assumption about how much the provider caches. | `smoke/`, `runs/B/*` (cache reads 4,384, 8,768 and 17,536), POLICY.md changes |
| F6 | **First-call cost over-estimated about 2×** | With no history, the router guesses 800 output tokens. Real first answers were 100–200 tokens. | Not predicted | RESULTS.md (estimates vs reported) |
| F7 | **The run script would have matched no held-out task** | Harbor names tasks `swe-rebench/<id>` and matches `-i` exactly. Caught in the smoke run and fixed to `*<id>` before any held-out run. | Not predicted | `scripts/run_config.sh` (comment), smoke run |
| F9 | **The only real switch (demo, non-held-out task) failed with HTTP 400** | Nemotron → Gemini 4 Hydrogen at call 6. Gemini 4 requires a thought signature on every earlier tool call; Nemotron's calls have none, Pi drops other models' signatures, Google rejects the request, and Pi does not retry a 400. Fixed in plugin 1.0.1 (`crossprovider.ts`); the demo's second run confirms the fix. | Not predicted (no scenario covered cross-provider format errors) | `demo/demo-best-20261212-121403/*/agent/routed/decisions-*.jsonl` (`usage.error`), DEMO.md |
| F10 | **After the switch, the router under-estimated Hydrogen's cost by 61%** (demo run 2, calls 6–11) | The cost model assumes Hydrogen caches nearly the whole prefix, as in configuration A. After the switch it cached much less, and the effort-only change at call 7 read 0 cached tokens. The cause is not established. | Not predicted. Not S2: cached tokens were read and counted correctly; my estimate of how many would be cached was wrong. | `demo/demo-best-20261212-123923/*/agent/routed/decisions-*.jsonl`, DEMO.md |
| F8 | **Key-shaped strings in a task's own test output** | litellm's test suite prints fake `AIza…` keys. My key scan flagged them, and they were blanked by `scripts/redact_test_keys.sh`. These are not my keys. | Not predicted | `smoke/smoke-best/*/verifier/test-stdout.txt` (redacted) |

Earlier observations from the interim (9 Dec) that S3 already described: two OpenRouter **402** balance errors (Pi asks for 128,000 output tokens) and Google free-tier **429**s at 16:43 (per minute) and 16:47 (per day). See `interim/OBSERVATIONS.md` and `interim/evidence/`.

## Prediction outcomes

"Happened" means the same kind of failure occurred at least once in my own Week 1 runs (A, B or Best on the held-out tasks), as defined in PREDICTIONS.md.

| Scenario | Probability | Happened | Evidence |
|---|---|---|---|
| S1 | 0.10 | 0 | No held-out task touched `payments/` or `auth/`: `sensitivePathHit` is `null` in all 40 Best decisions. Every Best run's first record, `plugin_loaded`, shows `policy_version: "1.2.0"`, so the policy file was read. Every rule in POLICY.md has code with the same name, and unit tests cover the floors. |
| S2 | 0.35 | 0 | Cached tokens were counted on both providers. Hydrogen's cache reads gave A a 53.9% hit rate, and Nemotron reported 4,384-token blocks (33.4% in B, 31.5% in Best). Pi 1.8.0 maps Gemini's `cachedContentTokenCount` and OpenRouter's `prompt_tokens_details.cached_tokens` into `usage.cacheRead`, and the plugin reads that one field. Our reference spend for A equals Pi's own cost figure to the cent ($0.3244), so the cached part was not lost from the bill. |
| S3 | 0.95 | 1 | F1, F2 and F3 above: Hydrogen at 22/20 and 14/20 a day and 7/5 a minute, three 503 retries, and the 7-turn cap the quota forced. |

Brier score: 0.0450

Calculation (`python3 scripts/brier.py`): ((0.10 − 0)² + (0.35 − 0)² + (0.95 − 1)²) ÷ 3 = (0.0100 + 0.1225 + 0.0025) ÷ 3 = **0.0450**. That is well below 0.25, the score for answering 0.5 to everything.

## Why each prediction landed where it did

- **S3 (0.95, happened).** The reason given on 9 Dec held exactly: three configurations on every task needed more calls than the free tiers give. The miss of 0.05 is small. What I did not predict was the *form* it took in the final: not mainly errors, but a turn cap I chose in order to fit the quota, which made every task fail (F3).
- **S2 (0.35, did not happen).** This is the largest part of the score (0.1225). The reason I gave, that the two providers name the cached count differently, is true. But Pi normalises both into one field before my code sees it, and I had noted that as the reason the probability was not higher. In hindsight, Pi's normalisation, which I later read in `pi-ai`'s source, made this failure much less likely than 0.35. The near-miss was a different mechanism (F5): wrong assumptions about how much the provider caches, not reading the wrong field.
- **S1 (0.10, did not happen).** As predicted, SWE-rebench tasks did not touch `payments/` or `auth/`. The floor was never exercised in the held-out runs. It is tested only by unit tests, including one with injected text.
