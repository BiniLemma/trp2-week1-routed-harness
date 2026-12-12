# Demo: one real-provider switch (not part of RESULTS.md)

**What this is:** one Best run on `BerriAI__litellm-14715`. That task is **not** in HELDOUT.md; it is the smoke-run task. The run used `policy-demo.json` (version `1.2.0-demo`), which is policy 1.2.0 with step-up triggers that fire sooner (3 calls without progress instead of 8). Its only purpose is to show the router switching between real providers, because Best made no switches on the held-out tasks (FAILURES F4). Nothing here is used in RESULTS.md, CLAIMS C5–C12 or the Brier score.

**How to reproduce:** `bash scripts/run_demo.sh` (keys entered with `read -s` first). Output: `demo/`.

## Run 1: `demo/demo-best-20261212-121403` (plugin 1.0.0)

| Call | Rule fired | Model and effort | Router's estimate | Reported (reference $) | Input tokens (uncached / cache read) |
|---|---|---|---|---|---|
| 0 | `stay` | Nemotron, medium | $0.003056 | $0.001652 | 2,652 / 0 |
| 1 | `stay` | Nemotron, medium | $0.001738 | $0.001582 | 2,843 / 0 |
| 2 | `stay` | Nemotron, medium | $0.001866 | $0.001923 | 3,578 / 0 |
| 3 | `step_up` (effort only, same model) | Nemotron, **high** | $0.002106 | $0.002292 | 4,319 / 0 |
| 4 | `no_switch_hysteresis` | Nemotron, high | $0.002360 | $0.002445 | 4,560 / 0 |
| 5 | **`step_up` (model switch)** | **Gemini 4 Hydrogen, medium** | $0.026745 | $0 (HTTP 400, no tokens) | 0 / 0 |

Source: `demo/demo-best-20261212-121403/BerriAI__litellm-14715__3CLAjit/agent/routed/decisions-*.jsonl`.

### The switch decision (call 5)

- **Why it stepped up:** the rules engine saw 5 calls without a successful edit (the demo threshold is 3) and advised rung 2 with confidence 0.75.
- **Why `no_switch_premium` did not stop it:** that rule blocks only weakly supported step-ups (confidence **below** 0.75). Here confidence was exactly 0.75, so the switch went ahead even though it cost 3.75× staying.
- **Why `no_switch_hysteresis` did not stop it:** the last rung change was at call 3, two calls earlier, which meets the minimum of 2.
- **Switch-cost estimate, worked out before the call:**
  - The prefix was 17,455 tokens. It jumped from 4,456 because the previous tool result added 12,895 new tokens (a large file read).
  - Idle time was 2.7 s against a 300 s cache lifetime, so the Nemotron cache counted as warm.
  - Staying on Nemotron: $0.007139 for the next call. Switching to Hydrogen: $0.026745, because the whole 17,455-token prefix is re-sent uncached at Hydrogen's price.
  - Over the 6-call horizon: $0.042833 staying against $0.127980 switching. The router recorded `switch_pays_over_horizon: false`. A step-up is about quality, not cost, so this is the price it accepted.
- **What the switch loses (from the record's `context_lost`):** Nemotron's prompt cache, Nemotron's thinking blocks (Pi drops another model's thinking), and the provider-specific tool-call formatting, which is re-encoded for Google.

### What happened: HTTP 400

The call was sent to `gemini-4-hydrogen`, the model the router chose (CLAIMS C2). Google rejected it:

> Function call is missing a thought_signature in functionCall parts. … function call `default_api:bash`, position 2.

**Mechanism:** Gemini 4 requires a thought signature on every earlier tool call in the history. Nemotron's tool calls have none, and Pi correctly drops another model's signatures. So the history Pi sent had unsigned tool calls, and Google refused the whole request. Pi does not retry a 400, so the task ended after this call. This is the third `context_lost` item turning from a cost into a failure. It is FAILURES F9, and no prediction covered it.

### Estimates against reported usage (calls 0–4)

- The router estimated $0.011126 in total; the reported usage was $0.009894, a drift of +12.5%.
- Most of that is call 0: with no history, the router guesses 800 output tokens, and the real answer was 148 (FAILURES F6).
- The router predicted a warm cache on calls 1–4, but Nemotron reported 0 cached tokens on all of them. Calls 1–3 were shorter than one 4,384-token cache block, so 0 was expected there. Call 4 (4,456 tokens) should have read one block and did not, the same kind of miss seen in the B and Best runs.

### Receipt

```
Routing receipt (policy v1.2.0-demo)
  calls: 6 main + 0 in sub-tasks, model switches: 1
  openrouter/nvidia/nemotron-3-ultra-550b-a55b:free: 5 calls, 17952 in / 417 out tokens, reference $0.0099
  google/gemini-4-hydrogen: 1 calls, 0 in / 0 out tokens, reference $0.0000
  actual spend: $0.0000 (free tiers)   reference spend: $0.0099   (Pi's own figure: $0.0000)
  cache hit rate: 0.0%
  pinned to A (estimate): $0.0301
```

## The fix (plugin 1.0.1)

Google's documentation says that tool calls the API did not generate itself, for example history moved over from a model without thought signatures, may carry the value `skip_thought_signature_validator`, as a last resort that can lower model quality. `extension/routed-harness/crossprovider.ts` adds that value, and only that value, to Google tool calls that have no signature. It changes no text, system instruction or tool list. Every time it fires, the decision record shows `request_patch` (DESIGN.md §1 and §5). A unit test checks that only unsigned Google tool calls change.

The fix came after the held-out runs. Best made no switches there, so those results are unchanged (KNOWN_GAPS #20).

## Run 2: `demo/demo-best-20261212-123923` (plugin 1.0.1, after the fix)

Same task, same demo policy, same 12-turn limit. Reward 0 (the task was not solved in 12 turns), no exceptions.

| Call | Rule fired | Model and effort | Router's estimate | Reported (reference $) | Input tokens (uncached / cache read) |
|---|---|---|---|---|---|
| 0 | `stay` | Nemotron, medium | $0.003056 | $0.001634 | 2,652 / 0 |
| 1 | `stay` | Nemotron, medium | $0.001875 | $0.001922 | 3,588 / 0 |
| 2 | `stay` | Nemotron, medium | $0.002330 | $0.002933 | 5,311 / 0 |
| 3 | `step_up` (effort only) | Nemotron, high | $0.001244 | $0.001205 | 1,072 / 4,384 |
| 4 | `no_switch_hysteresis` | Nemotron, high | $0.001335 | $0.001314 | 1,400 / 4,384 |
| 5 | **`step_up` (model switch)** | **Hydrogen, medium** | $0.009533 | **$0.008328 (answered)** | 5,212 / 0 |
| 6 | `no_switch_hysteresis` | Hydrogen, medium | $0.001943 | $0.005889 | 2,968 / 3,163 |
| 7 | `step_up` (effort only) | Hydrogen, high | $0.003559 | $0.012114 | 7,411 / 0 |
| 8 | `stay` | Hydrogen, high | $0.003532 | $0.006531 | 3,716 / 5,362 |
| 9 | `stay` | Hydrogen, high | $0.003112 | $0.006482 | 3,510 / 7,029 |
| 10 | `stay` | Hydrogen, high | $0.001962 | $0.005068 | 2,484 / 8,490 |
| 11 | `stay` | Hydrogen, high | $0.003237 | $0.008073 | 3,201 / 8,925 |
| 12 | `stay` | Hydrogen, high | $0.005640 | none: stopped at the turn limit (`aborted`) | 0 / 0 |

### What it shows

1. **The fix works against the real API.** Gemini 4 Hydrogen answered call 5 and every call after it. Each of those requests carries `request_patch` with `function_calls_patched: 5`: the five tool calls Nemotron wrote before the switch, and only those. Hydrogen's own later tool calls kept their real signatures.
2. **The switch took effect on the call it was chosen for.** Call 5's `usage.model` is `gemini-4-hydrogen`, the model in `policy.to` (CLAIMS C2).
3. **The switch decision, priced before the call:** the prefix was 5,955 tokens and idle time 2 s against a 300 s lifetime, so the Nemotron cache counted as warm. Staying would have cost $0.001400 and switching $0.009533, 6.8× more, because the whole prefix is re-sent uncached at Hydrogen's price. The engine's confidence was 0.75 again, so `no_switch_premium` did not apply. The switch call itself was estimated within 14% ($0.009533 against $0.008328).
4. **Nemotron's cache blocks behaved as modelled.** Once the prefix passed 4,384 tokens (calls 3 and 4), Nemotron read exactly one 4,384-token block, as policy 1.2.0 predicts.
5. **The estimates for Hydrogen after the switch were far too low.** For calls 6–11 the router estimated $0.017345 in total, and the reported usage was $0.044157, so it under-estimated by 61%. The router assumed Hydrogen would cache almost the whole prefix, as it did in configuration A. Here it cached much less:
   - Call 6, the first call after the switch, read 3,163 of about 6,100 tokens from cache.
   - Call 7 changed only the effort (medium → high) and read **0** from cache. That is one observation that an effort change on Gemini may lose the cache (KNOWN_GAPS #5 asked this).
   - Calls 8–11 read 5,362–8,925 cached tokens, while 2,484–3,716 tokens per call stayed uncached.
   
   Why Hydrogen cached less here than in A is not established. Possible reasons: the effort change, Gemini's implicit caching being best effort, or the history Pi re-encoded after the switch. One run cannot separate these.
6. **Receipt detail:** the receipt counts the aborted call 12 as a Hydrogen call (8 calls, 0 tokens), while `collect_results.py` skips aborted calls. The money figures are not affected.

### Receipt (run 2)

```
calls: 13 main + 0 in sub-tasks, model switches: 1
openrouter/nvidia/nemotron-3-ultra-550b-a55b:free: 5 calls, 14023 in / 509 out tokens, 8768 cache read, reference $0.0090
google/gemini-4-hydrogen: 8 calls (1 aborted), 28502 in / 968 out tokens, 32969 cache read, reference $0.0525
actual spend: $0.0000 (free tiers)   reference spend: $0.0615   (Pi's own figure: $0.0525)
cache hit rate: 49.5%
pinned to A (estimate): $0.0780
```

Pi's own figure covers only Hydrogen, because Pi's catalog prices the `:free` Nemotron endpoint at $0.

**What this does not show:** whether switching helps. The task failed both with and without the switch, and this is one run on one task.
