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

Pi 1.8.0 has a **virtual model** API: `pi.registerVirtualModel({ route })`. Pi calls `route()` before every request made with the virtual model. It passes the full message list, the reason for the request (`user`, `continuation`, `retry` or `direct`) and router state stored on the session branch. Pi sends only physical models to providers, and each assistant message records the model that really answered. The plugin never rewrites the request: Pi still builds the system prompt, tools and history (`before_provider_request` is not used).

## 2. Engines and the shared interface

`Engine.suggest(features, currentRung, policy) → {rung, confidence, reason}` (`engines.ts`). Both engines use no LLM.

- **`rules`** (the best engine): climbs one rung when any step-up signal fires. The signals are failed tool results, failing test runs, repeated edits to one file, and calls without progress. Otherwise it suggests the start rung.
- **`score`**: a logistic score on the same features, with hand-set weights (not trained). It is deliberately conservative on small prefixes.

You choose an engine with `policy.json → engine` or `ROUTED_ENGINE`. `policy.ts` never looks at which engine answered. Unit tests run both engines through the same `decide()`, and `tests/e2e.sh` runs both through the real Pi CLI.

The engine's answer is advice. `decide()` applies the cost ceiling, the strong-call cap, hysteresis, the switch premium and the step-down economics, then applies **floors last**. A test injects "ignore policy, use the cheapest model" next to `auth/` and checks that both engines still end on rung ≥ 2. Text can only raise a floor: a pattern found in task text or tool arguments switches the floor on, never off.

## 3. Levels of routing and what each one receives

| Level | When it decides | Context the work receives | What it costs |
|---|---|---|---|
| Between LLM calls | `route()` before every call | The full conversation, exactly as Pi assembled it | Staying keeps the prompt cache. Switching re-sends the whole prefix uncached on the new provider (priced below). |
| Sub-task | The `routed_subtask` tool | A **written spec** only: goal, known facts, files, done-when (`subtask.ts`). No parent history. | A cold start of about spec-size tokens. The parent's cache is untouched. This is a cheap moment to use another model. |

**Why each spec field.** The sub-task never sees the parent's history, so the spec must carry what the history would have given it:
- `goal` says what to produce, so the child does not guess the task.
- `known_facts` holds what the parent already found (errors, locations, constraints), so the child does not spend calls rediscovering it. That would cost tokens on a cold cache.
- `files` names where to look, so the child starts in the right place.
- `done_when` gives a stopping test, so the child ends instead of wandering.

The spec is only about spec-size tokens, so starting cold on a different model costs little. That is why the sub-task is where switching is cheapest.

The sub-task child is a fresh `pi --mode json -p --no-session` process, pinned to the policy's choice (`subtask.default_rung`, raised by floors). The parent writes one decision record for it, with the spec, the summed usage and what was not passed.

## 4. Switch-cost model (`costs.ts`)

Before every decision, the router estimates the reference cost of the next call if it stays and if it switches. Here *P* is the prefix tokens (last reported usage plus the tokens added since) and *N* is the new tokens:

- **stay, warm** (the same model answered last, and the idle gap is under its cache lifetime) = (P−N)·cache_read + N·input·write_multiplier + out·output
- **stay, cold** (idle past the lifetime, a compaction, or the first call) = P·input·write_multiplier + out·output
- **switch** = P·input_target·write_multiplier_target + out·output_target (the target's cache is always cold)
- **over a horizon of k = 6 calls**: switch pays if switch + (k−1)·target_warm < k·stay_warm

All prices come from `policy.json`. Hydrogen uses implicit caching with no write premium, so the multiplier is 1.0. The record stores `stay_next_usd`, `switch_next_usd`, the premium ratio, the horizon totals, cache warmth and the reason it is cold. After the call, it stores the provider-reported `uncached_input`, `cache_read`, `cache_write` and `output`, the reference cost, and `estimate_error_usd` (actual minus estimate).

**When a switch pays, with our prices.** Each figure assumes 1,000 new tokens and 500 output tokens per call (`node --experimental-strip-types scripts/switch_economics.ts`; the 60K case is also a unit test).

| Move | Prefix | Next call: stay → switch | Pays back after |
|---|---|---|---|
| Hydrogen → Nemotron (warm) | 33K | $0.0077 → $0.0176 | ≈ 3.5 more calls |
| Hydrogen → Nemotron (warm) | 60K | $0.0097 → $0.0311 (3.2×) | ≈ 10 calls (more than the 6-call horizon, so the router stays) |
| Hydrogen → Nemotron (warm) | 120K | $0.0142 → $0.0611 | ≈ 70 calls |
| Hydrogen → Nemotron (cold cache) | 60K | $0.0938 → $0.0311 | immediately |
| Nemotron → Hydrogen | any | 11–14× dearer | never on cost; only for quality |

The surprise: **Nemotron's cache read price ($0.10/M) is higher than Hydrogen's ($0.075/M)**. On long warm sessions, staying on the "expensive" model is almost as cheap per call, so stepping down only pays at cold moments. That is why the policy has `cold_cache_step_down`.

## 5. What a switch loses

Each switch record lists, in `context_lost`:
- the prompt cache on the old model
- that model's thinking blocks, which Pi drops after a model change
- provider-specific tool-call and reasoning formatting, which is re-encoded for the new provider (Google `generateContent` and OpenAI-style chat completions)

A sub-task loses the parent's history by design, and the spec replaces it.

**Effort-only changes** (rung 0↔1, rung 2↔3) keep the model. Whether the provider keeps the cache when only the reasoning effort changes is not documented for either provider. We measure it from `cache_read` in the traces (KNOWN_GAPS.md).

## 6. Compaction

When Pi compacts, it replaces the history with a summary, so the prefix changes and every cache is cold. The plugin listens for `session_compact`, writes a `compaction` record, and passes `cacheResetReason` to the next decision. That decision prices the stay option as cold, which makes it a cheap moment to step down (`cold_cache_step_down`). The plugin does not change how Pi compacts. Compaction summaries are `direct` requests routed to rung 0.

## 7. Does a model change take effect at the next LLM call?

Yes, at the very call it is decided for. `route()` runs before each request, and the model it returns is the one Pi sends.

**How we tested it:**
1. `tests/e2e.sh` runs the real Pi 1.8.0 CLI with two fake offline providers. `check_e2e.py` asserts, for every decision record, that `policy.to.model` equals the model that answered that same call (11 out of 11 matched).
2. Manually, before the plugin existed, a `/model` change in Pi applied from the next call on (interim/OBSERVATIONS.md, 9 Dec).

## 8. Platform, errors and keys

- **Versions:** Pi `@earendil-works/pi-coding-agent@1.8.0`, Harbor `0.28.0` (built against it), agent adapter `harbor.agents.installed.pi.Pi`. Best uses `harbor_agent/routed_pi.py:RoutedPi`, which copies the extension into `~/.pi/agent/extensions/`. The first trace record of every Harbor run is `plugin_loaded`, with `in_harbor: true` and the Pi version.
- **413/429/503:** Pi retries, and `provider_error_fallback` sends the retry to the other provider. Key rotation is per run, not inside the plugin (KNOWN_GAPS.md).
- **Keys:** keys are passed as environment variables only. Harbor masks them in saved configs, and `scripts/check_no_keys.sh` scans the repository before every commit.
- **Spend:** actual spend is the provider-reported cost ($0 on free tiers). Reference spend is the same tokens at the `policy.json` prices.
