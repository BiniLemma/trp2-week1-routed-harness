# Routing policy, version 1.2.0 (12 December 2026)

This page is for anyone at Copperline, engineer or not. It explains, in plain words, how the router decides which AI model does each step of a coding task. The rules live in one file, [`extension/routed-harness/policy.json`](extension/routed-harness/policy.json). This page describes that file. Each rule's name in **bold code** is the name the code uses and the name written in every decision record, so you can check any decision against this page.

## The two allowed models

| Name in the file | Model | Role | Reference price per million tokens (input / output / cached input) |
|---|---|---|---|
| `strong` | Gemini 4 Hydrogen, from Google | Hard or sensitive work | $1.50 / $7.50 / $0.075 |
| `cheap` | Nemotron 3 Ultra (free endpoint), via OpenRouter | Routine work (the default) | $0.50 / $2.20 / $0.10 (this endpoint caches only whole blocks of 4,384 tokens, and the router prices it that way) |

No other model can be chosen. We pay $0, because both models are used on free tiers. The prices above are the published prices of the paid versions. We use them to report what the same work *would* cost ("reference spend"). Strong costs 3.0× cheap per input token and 3.4× per output token.

## The ladder

The router moves one step at a time on a four-step ladder. A higher step means a stronger model or more thinking.

| Step (rung) | Model | Thinking effort |
|---|---|---|
| 0 (start) | cheap | medium |
| 1 | cheap | high |
| 2 | strong | medium |
| 3 | strong | high |

Every task starts on step 0.

## Who decides

A **decision engine** looks at how the task is going and *suggests* a step, with a confidence. It is only advice. The **policy** below decides, applying its rules in this order. The last rule, the floor, is applied after everything else, so nothing can push a decision below it. That includes the engine, the cost rules, and any text written inside the task.

Two engines exist, and both use no AI model: `rules` (the default) and `score`. You can swap them by changing `"engine"` in the file. The rules on this page do not change when you do.

## The rules, in the order they are applied

1. **`routing_off`**: if an engineer types `/route off` (or `ROUTED_OFF=1` is set), routing stops. Every call goes to step 2 (Hydrogen, medium). `/route on` turns it back on.
2. **`direct_request`**: calls Pi makes outside the coding loop, such as writing a summary when the conversation gets long, go to step 0.
3. **`provider_error_fallback`**: if a call fails with a provider error and Pi retries it, the retry goes to the *other* provider. Provider errors are rate limit (429), overloaded (503), request too large (413), quota or "unavailable". If the strong model failed, the retry goes to step 1; if the cheap model failed, to step 2. **`retry_same_model`**: any other kind of retry stays on the same model.
4. **`cost_ceiling`**: once a task's reference spend reaches **$1.00**, the router will not go above step 1 (no strong model), except when a floor requires it.
5. **`strong_call_cap`**: once a task has used the strong model **8 times**, the router will not go above step 1, except when a floor requires it. This protects the free-tier daily limit.
6. **`step_up`**: the router climbs one step when the run shows trouble. Any one of these counts:
   - 2 or more of the last 6 tool results failed
   - 2 or more test runs failed
   - one file was edited 3 or more times
   - 8 or more calls passed without a successful edit
7. **`no_switch_hysteresis`**: after any change of step, the router waits **at least 2 calls** before changing again, so the same evidence is not counted twice.
8. **`no_switch_premium`**: if a *weakly supported* step-up (engine confidence below 0.75) would make the next call more than **3×** as expensive as staying, the router stays.
9. **`step_down_wait`**: the router only steps down after **3 calls** on the current step with no recent failures.
10. **`no_switch_cost`**: when stepping down would change the model while the cache is still warm, the router first checks that switching is cheaper than staying over the next **6 calls**. If it is not, it stays.
11. **`cold_cache_step_down`**: if the cache is already cold, a step-down happens without waiting, because switching then costs nothing extra. The cache is cold when the model has not been used for longer than its cache lifetime (300 seconds for both), after Pi compacts the conversation, or on the first call.
12. **`latency_target`**: if the current model's median time per call (its last 3 calls) is over **60 seconds** and the engine suggests a lower step, the router steps down without waiting.
13. **`step_down`** and **`stay`**: otherwise the engine's suggestion is followed.
14. **`floor_sensitive_paths`** (always last): if the task text, or any file path or command the agent uses, contains **`payments/`** or **`auth/`**, the router never goes below step 2 (strong model). Text in the task can raise this floor but can never lower it.

**Sub-tasks.** When the agent hands a self-contained job to a fresh sub-agent (the `routed_subtask` tool), the sub-agent runs on step 0 (**`subtask_default`**). The floor rule still applies: a spec mentioning `payments/` or `auth/` goes to step 2.

## What the engineer sees

- Every decision is written as one line in a decision log, with the rule that fired and the cost estimate.
- `/route` explains the latest decisions in plain words. `/route receipt` shows the cost so far.
- At the end of each task, a **receipt** shows which models were used, the reference cost, the cache hit rate, and an *estimate* of what the task would have cost on Hydrogen alone.

## Changes

- **1.2.0 (12 Dec 2026):** Nemotron's cache lifetime is back to 300 s, and the router now counts only whole 4,384-token blocks as cached. That is what configuration B's runs showed. B is pinned and not routed, so these runs do not depend on this policy. Version 1.1.0's "never cached" came from a smoke run whose prompts were too short to fill a block. This change was made before any Best run.
- **1.1.0 (11 Dec 2026):** two changes, both from the smoke run before any held-out task.
  - Nemotron's cache lifetime went from 300 s to 0, because 4 calls in a row reported 0 cached tokens.
  - The router now adds a 1,400-token allowance for Pi's tool definitions to its first-call size estimate.
- **1.0.0 (11 Dec 2026):** first version.

## Changing this policy

Change `policy.json`, raise `"version"`, and say what changed and why in this file. A change is kept only if re-running the held-out tasks shows it is better (see RESULTS.md).
