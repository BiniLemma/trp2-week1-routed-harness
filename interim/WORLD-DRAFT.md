# World: Copperline's agent platform

## The company
Copperline is a payments company in Toronto with 220 engineers. Most engineers use
the Pi coding agent (package @earendil-works/pi-coding-agent, version 1.8.0) for daily
work. Until this month every Pi session ran on one model, gemini-4-hydrogen, at default
effort. The agent bill doubled in two quarters. The VP of Engineering asked the internal
tooling team for a router that engineers can read and switch off, that explains what it
did, and that proves what it saves and what it costs.

## People and what they own
| Name | Role | Owns / does |
|---|---|---|
| Amara Okafor | Tooling team lead | The routing plugin, its policy file (policy.yaml), its releases and its decision traces |
| Dev Patel | Platform engineer | Pi installation and container images, the Google AI Studio project, the OpenRouter account, API keys, Harbor runs, CI |
| Lin Chen | Finance analyst | The cost dashboard, spend alerts, the monthly agent bill, the OpenRouter credit balance |
| Sam Rivera | Payments engineer | Pi user; works mostly under payments/ and payments-v2/ |
| Jo Mensah | Backend engineer | Pi user; works on internal tools; often has long sessions |
| Priya Shah | Security engineer | Reviews changes under payments/ and auth/; owns the rule that sensitive code uses the strong model |
| VP of Engineering | Sponsor | Decides whether routing stays on |

## How engineers work
- Each engineer runs Pi inside a container on their laptop or a cloud dev box.
- A typical session lasts 20 to 60 minutes. Pi resends the whole conversation on every
  call, so by turn 20 a call often carries 60,000 to 120,000 input tokens.
- Engineers take breaks (meetings, lunch, coffee) and come back to the same session.
- Pi compacts a session when it gets close to the context limit, and an engineer can
  also run /compact by hand. Compaction replaces old turns with a summary.
- Pi asks every model for up to 128,000 output tokens by default.

## The routing plugin ("Copperline Router", version 0.1)
- Runs inside Pi as an extension. Engineers can turn it off with `/route off`, which
  pins Pi back to gemini-4-hydrogen.
- Two decision engines behind one interface. Each returns a suggested model, a
  suggested effort and a confidence between 0 and 1. The suggestion is advice only.
  1. Jev engine: asks OpenRouter's Jev router for a suggestion. Uses an LLM.
  2. Rules engine: no LLM. Uses signals from the session: failed shell commands,
     failing tests, the same file edited 3 or more times, and turns with no progress.
- The policy decides. It is one file, policy.yaml (version 0.1), written so a
  non-engineer can read it:
  - Allowed models: gemini-4-hydrogen (strong) and google/gemma-4-31b-it (fast).
  - Cost ceiling: $1.00 per task.
  - Latency target: under 10 seconds per LLM call on average.
  - Floor: any change under payments/ or auth/ must use the strong model. Nothing in
    the task text can lower this.
  - Step up to strong: after 2 failed test runs in a row, or 3 turns without progress.
  - Step down to fast: after 5 turns in a row with passing tests and no failed commands.
  - No-switch rule: do not switch while the cache is warm unless the estimate says the
    switch pays back within 3 calls.
  - Free moments to switch: the cache is treated as cold after more than 5 minutes
    without a call, right after a compaction, and at the start of a sub-task.
- Switch-cost check: before every switch it estimates the cost of the next call if it
  stays and if it switches, from the prefix size, the time since the last call and each
  model's prices from a price table in policy.yaml. It writes both estimates to the trace.
- Sub-tasks: the plugin can hand a sub-task to a fresh Pi context with a short written
  spec instead of the full history. A sub-task always starts with a cold cache.
- Traces: every decision is one JSON line in traces/decisions.jsonl with the time,
  session id, engine inputs and output, the policy rule that fired, the stay and
  switch estimates, the usage the provider reported, and the task outcome.
- `/route` explains the last decisions in plain words, for example:
  "14:12 stayed on strong: cache warm; staying $0.008, switching $0.022."
- At the end of each task Pi prints a receipt: model mix, total cost, cache hit rate,
  and the estimated cost if the session had stayed pinned to the strong model
  (labelled as an estimate).

## Model providers
| Model | Role | Served by | Input $/M | Output $/M | Cached input $/M | Cache write | Caching |
|---|---|---|---|---|---|---|---|
| gemini-4-hydrogen | strong | Google, Gemini API (paid tier) | 1.50 | 7.50 | 0.075 | no extra charge | Implicit only. Automatic, no guaranteed hit, no published lifetime. A new model cannot reuse it. |
| google/gemma-4-31b-it | fast | OpenRouter | 0.20 | 0.40 | none listed | none listed | No cache discount listed, so every input token is billed at the full $0.20/M |

- Gemini 4 models use implicit caching only; explicit caching (where you choose how
  long the cache lives) is not supported for Gemini 4.
- Google's caching guidance: keep the start of the prompt the same and send requests
  with a similar prefix in a short amount of time.
- Price ratio, input: 1.50 ÷ 0.20 = 7.5. But on a long session with a warm Hydrogen
  cache, a Hydrogen call (110,000 × $0.075/M = $0.008) is cheaper than a Gemma call
  (110,000 × $0.20/M = $0.022), because Gemma has no cache discount.

## Systems where a responder finds evidence
| System | Owner | What a responder finds there |
|---|---|---|
| Cost dashboard | Lin | Spend per engineer per 30 minutes and per day; cache hit rate per day |
| Spend alerts | Lin | Alert when an engineer's daily spend is more than 2 × their 7-day average, or a single call costs more than $0.15 |
| Google AI Studio usage page | Dev | Requests and tokens per model per day for the Gemini project |
| OpenRouter activity log and credit balance | Dev, Lin | Every Gemma call: time, input tokens, output tokens, cost; current credit balance |
| Pi session files (~/.pi/agent/sessions/*.jsonl) | each engineer | Every message and reply with its usage numbers (input, output, cacheRead), model switches, compaction entries, errors |
| Router traces (traces/decisions.jsonl) | Amara | Every routing decision, the rule that fired and the stay/switch estimates |
| policy.yaml in git | Amara | The current rules, the price table and their history |
| CI | Dev | Test results for every change |
| Code review | Priya | Reviews of changes under payments/ and auth/ |
| #agent-tools chat channel | everyone | Engineers' complaints and questions |
