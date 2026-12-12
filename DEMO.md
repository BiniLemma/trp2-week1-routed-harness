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

## Run 2: after the fix

Not run yet. If a second demo run is added, it is listed here with its decision records. Until then, the fix is tested only offline.
