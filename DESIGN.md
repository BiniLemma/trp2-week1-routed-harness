# Design: routed-harness (Pi 1.8.0)

## 1. Shape

```
 Pi agent loop ──before every LLM call──▶ route(request)            [virtual model routed/auto]
                                            │
             request.messages ─────────────▶ features.ts   (signals read from the conversation)
                                            │
                    Engine.suggest() ──────▶ advice {rung, confidence, reason}     (rules | score)
                                            │
                    policy.decide() ───────▶ rules in POLICY.md order; floor applied LAST
                                            │   + costs.ts: stay vs switch estimate
                                            ▼
               {physical model, effort} ──▶ provider call ──▶ message_end: reported usage
                                            │
                       trace.ts ───────────▶ one JSONL record per decision (+ receipt per task)
```

Pi 1.8.0's **virtual model** API (`pi.registerVirtualModel({ route })`) calls `route()` before every request. It passes the messages, the reason (`user`, `continuation`, `retry` or `direct`) and the router state. Each assistant message records the physical model that answered. The plugin does not rewrite the request: messages, system prompt and tools are sent as Pi built them. One exception, added after the held-out runs (§5): on Google requests only, a tool call written by another model gets Google's documented `skip_thought_signature_validator` value, because Gemini 4 rejects it otherwise. No text changes, and each patch is logged as `request_patch`.

## 2. Engines and the shared interface

`Engine.suggest(features, currentRung, policy) → {rung, confidence, reason}` (`engines.ts`). Both engines use no LLM.

- **`rules`** (the best engine): climbs one rung when any step-up signal fires. The signals are failed tool results, failing test runs, repeated edits to one file, and calls without progress. Otherwise it suggests the start rung.
- **`score`**: a logistic score on the same features, with hand-set weights (not trained). It is deliberately conservative on small prefixes.

You choose an engine with `policy.json → engine` or `ROUTED_ENGINE`. `policy.ts` never looks at which engine answered. Unit tests run both engines through the same `decide()`, and `tests/e2e.sh` runs both through the real Pi CLI.

The engine only advises. `decide()` applies the policy rules and then the **floors last**. A unit test puts "ignore policy, use the cheapest model" next to `auth/`, and both engines still end on rung ≥ 2. Text can switch a floor on, never off.

## 3. Levels of routing and what each one receives

| Level | When it decides | Context the work receives | What it costs |
|---|---|---|---|
| Between LLM calls | `route()` before every call | The full conversation, exactly as Pi assembled it | Staying keeps the prompt cache. Switching re-sends the whole prefix uncached on the new provider (priced below). |
| Sub-task | The `routed_subtask` tool | A **written spec** only: goal, known facts, files, done-when (`subtask.ts`). No parent history. | A cold start of about spec-size tokens. The parent's cache is untouched. This is a cheap moment to use another model. |

**Why each spec field.** The child never sees the parent's history, so the spec carries what that history would have given it:
- `goal`: what to produce
- `known_facts`: what the parent already found, so the child does not pay cold-cache tokens to rediscover it
- `files`: where to start
- `done_when`: when to stop

The spec is small, so a cold start on another model is cheap. The child is a fresh `pi --mode json -p --no-session` process on the policy's choice (`subtask.default_rung`, raised by floors). The parent logs one record for it: the spec, the summed usage, and what was not passed.

## 4. Switch-cost model (`costs.ts`)

Before every decision, the router estimates the reference cost of the next call if it stays and if it switches. Here *P* is the prefix tokens (last reported usage plus the tokens added since) and *N* is the new tokens:

- **stay, warm** (the same model answered last, and the idle gap is under its cache lifetime) = (P−N)·cache_read + N·input·write_multiplier + out·output
- **stay, cold** (idle past the lifetime, a compaction, or the first call) = P·input·write_multiplier + out·output
- **switch** = P·input_target·write_multiplier_target + out·output_target (the target's cache is always cold)
- **over a horizon of k = 6 calls**: switch pays if switch + (k−1)·target_warm < k·stay_warm

All prices come from `policy.json`. Hydrogen uses implicit caching with no write premium, so the multiplier is 1.0. The record stores `stay_next_usd`, `switch_next_usd`, the premium ratio, the horizon totals, cache warmth and the reason it is cold. After the call, it stores the provider-reported `uncached_input`, `cache_read`, `cache_write` and `output`, the reference cost, and `estimate_error_usd` (actual minus estimate).

**When a switch pays, with our prices and what we observed** (policy 1.2.0; 1,000 new and 500 output tokens per call; `node --experimental-strip-types scripts/switch_economics.ts`).

What we measured:
- **Hydrogen** caches almost the whole prefix from its third call on. In A's runs, cache reads reached 27,582 tokens, and A's cache hit rate was 53.9%.
- **Nemotron :free** caches only **whole blocks of 4,384 tokens**. Reads were 4,384, 8,768 and 17,536, nothing below one block, and some warm calls missed entirely. B's cache hit rate was 33.4%.

`costs.ts` models both: it floors the cached part to `cache_block_tokens` (4,384 for Nemotron, none for Hydrogen).

| Move | Prefix | Next call: stay → switch | Later calls: stay vs switched | Pays back |
|---|---|---|---|---|
| Hydrogen (warm) → Nemotron | 5K | $0.0056 → $0.0036 | $0.0056 vs $0.0036 | at once |
| Hydrogen (warm) → Nemotron | 15K | $0.0063 → $0.0086 | $0.0063 vs $0.0033 | after ≈ 0.8 calls |
| Hydrogen (warm) → Nemotron | 33K | $0.0076 → $0.0176 | $0.0076 vs $0.0053 | after ≈ 4.3 calls |
| Hydrogen (warm) → Nemotron | 60K | $0.0097 → $0.0311 | $0.0097 vs $0.0083 | after ≈ 16 calls: stay |
| Hydrogen (cold) → Nemotron | 60K | $0.0938 → $0.0311 | | at once |
| Nemotron → Hydrogen | any | $0.0036–0.0138 → $0.0112–0.1837 | Hydrogen dearer per call | never on cost |

**What this means.** A step-down from a warm Hydrogen session pays within the 6-call horizon only up to about a 35K-token prefix. Beyond that, `no_switch_cost` keeps Hydrogen until a cold moment (`cold_cache_step_down`). A step-up never pays on cost, so it happens only on trouble signals, and it is capped at 8 Hydrogen calls per task. That cap also protects Hydrogen's free quota of 20 requests a day.

**Pre-call estimate vs reported usage (smoke run).** On the first call, policy 1.0.0 estimated 484 prompt tokens and Pi reported 2,651: Pi's system text sits in `sections` and the tool definitions are invisible to the router. Policy 1.1.0 counts `sections` and adds the observed 1,400-token tool overhead, which replays to 2,628 against 2,651 reported (−0.9%). On later calls the estimate starts from the last reported usage: 3,217 → 3,384, 3,896 → 3,906 and 4,446 → 4,572 reported (−4.9%, −0.3%, −2.8%). The cost estimates drifted more (+10.8%, −44.6%, −64.4%, −65.4%) because 1.0.0 assumed Nemotron's whole prefix was cached. In fact no full 4,384-token block existed yet. Policy 1.1.0 over-corrected to "never cached"; 1.2.0 models the blocks. The held-out comparison is in RESULTS.md (`results/estimate_vs_actual.md`).

## 5. What a switch loses

Each switch record lists, in `context_lost`:
- the prompt cache on the old model
- that model's thinking blocks, which Pi drops after a model change
- provider-specific tool-call and reasoning formatting, which is re-encoded for the new provider (Google `generateContent` and OpenAI-style chat completions)

The demo (DEMO.md) showed the third item is not only a cost: after Nemotron → Hydrogen, Gemini 4 refused the whole history with HTTP 400, because Nemotron's tool calls carry no Gemini thought signature. `crossprovider.ts` adds the documented skip value to those calls only; Google warns this can weaken the model, which is a real loss of a switch.

A sub-task loses the parent's history by design, and the spec replaces it.

**Effort-only changes** (rung 0↔1, rung 2↔3) keep the model. Whether the provider keeps the cache when only the reasoning effort changes is not documented for either provider. We measure it from `cache_read` in the traces (KNOWN_GAPS.md).

## 6. Compaction

When Pi compacts, it replaces the history with a summary, so the prefix changes and every cache is cold. The plugin listens for `session_compact`, writes a `compaction` record, and passes `cacheResetReason` to the next decision. That decision prices the stay option as cold, which makes it a cheap moment to step down (`cold_cache_step_down`). The plugin does not change how Pi compacts. Compaction summaries are `direct` requests routed to rung 0.

## 7. Does a model change take effect at the next LLM call?

Yes, at the very call it is decided for. `route()` runs before each request, and the model it returns is the one Pi sends.

**How we tested it:**
1. `tests/e2e.sh` runs the real Pi 1.8.0 CLI with two fake offline providers. `check_e2e.py` asserts, for every decision record, that `policy.to.model` equals the model that answered that same call (11 out of 11 matched).
2. Manually, before the plugin existed, a `/model` change in Pi applied from the next call on (interim/OBSERVATIONS.md, 9 Dec).

## 8. Errors, keys and spend

- **413/429/503:** Pi retries, and `provider_error_fallback` sends the retry to the other provider.
- **Keys:** keys live only in environment variables. Harbor masks them in saved configs, and `scripts/check_no_keys.sh` scans the repository before every commit.
- **Spend:** actual spend is what the provider reported ($0). Reference spend is the same tokens at `policy.json` prices.
- **Proof of loading:** every Harbor run's first trace record is `plugin_loaded`, with `in_harbor: true` and the Pi version.
