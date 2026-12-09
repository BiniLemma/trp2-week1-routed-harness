# World: Copperline's agent platform

## The company
Copperline is a payments company in Toronto with 220 engineers. Most engineers use
the Pi coding agent (package @earendil-works/pi-coding-agent, version 1.8.0) for daily
work. Until this month every Pi session ran on one frontier model,
anthropic/claude-sonnet-5.5, at default effort. The agent bill doubled in two quarters.
The VP of Engineering asked the internal tooling team for a router that engineers can
read and switch off, that explains what it did, and that proves what it saves and
what it costs.

## People and what they own
| Name | Role | Owns / does |
|---|---|---|
| Amara Okafor | Tooling team lead | The routing plugin, its policy file (policy.yaml), its releases and its decision traces |
| Dev Patel | Platform engineer | Pi installation and container images, the OpenRouter account and API keys, Harbor runs, CI |
| Lin Chen | Finance analyst | The cost dashboard, spend alerts, the monthly agent bill |
| Sam Rivera | Payments engineer | Pi user; works mostly under payments/ and payments-v2/ |
| Jo Mensah | Backend engineer | Pi user; works on internal tools; often has long sessions |
| Priya Shah | Security engineer | Reviews changes under payments/ and auth/; owns the rule that sensitive code uses the strong model |
| VP of Engineering | Sponsor | Decides whether routing stays on |

## How engineers work
- Each engineer runs Pi inside a container on their laptop or a cloud dev box.
- A typical session lasts 20–60 minutes. Pi resends the whole conversation on every
  call, so by turn 20 a call often carries 60,000–120,000 input tokens.
- Engineers take breaks (meetings, lunch, coffee) and come back to the same session.
- Pi compacts a session automatically when it gets close to the context limit, and an
  engineer can also run /compact by hand. Compaction replaces old turns with a summary.

## The routing plugin ("Copperline Router", version 0.1)
- Runs inside Pi as an extension. Engineers can turn it off with `/route off`, which
  pins Pi back to anthropic/claude-sonnet-5.5.
- Two decision engines behind one interface. Each returns a suggested model, a
  suggested effort and a confidence between 0 and 1. The suggestion is advice only.
  1. Jev engine: asks OpenRouter's Jev router for a suggestion. Uses an LLM.
  2. Rules engine: no LLM. Uses signals from the session: failed shell commands,
     failing tests, the same file edited 3 or more times, and turns with no progress.
- The policy decides. It is one file, policy.yaml (version 0.1), written so a
  non-engineer can read it:
  - Allowed models: anthropic/claude-sonnet-5.5 (strong) and
    anthropic/claude-haiku-5.5 (fast).
  - Cost ceiling: $2.00 per task.
  - Latency target: under 10 seconds per LLM call on average.
  - Floor: any change under payments/ or auth/ must use the strong model. Nothing in
    the task text can lower this.
  - Step up to strong: after 2 failed test runs in a row, or 3 turns without progress.
  - Step down to fast: after 5 turns in a row with passing tests and no failed commands.
  - No-switch rule: do not switch while the cache is warm unless the estimate says the
    switch pays back within 3 calls.
  - Free moments to switch: the cache is treated as cold after more than 5 minutes
    without a call, right after a compaction, and at the start of a sub-task.
- Switch-cost check: before every switch it estimates the cost of the next call if
  it stays and if it switches, from the prefix size, the time since the last call
  (cache lifetime 5 minutes) and the provider prices, including the 1.25 × premium for
  writing a new cache. It writes both estimates to the trace.
- Sub-tasks: the plugin can hand a sub-task to a fresh Pi context with a short written
  spec instead of the full history. A sub-task always starts with a cold cache.
- Traces: every decision is one JSON line in traces/decisions.jsonl with the time,
  session id, engine inputs and output, the policy rule that fired, the stay and
  switch estimates, the usage the provider reported, and the task outcome.
- `/route` explains the last decisions in plain words, for example:
  "14:12 stayed on fast: 5 passing turns; switching would cost $0.30 vs $0.0012 to stay."
- At the end of each task Pi prints a receipt: model mix, total cost, cache hit rate,
  and the estimated cost if the session had stayed pinned to the strong model
  (labelled as an estimate).

## Model providers (through OpenRouter)
| Model | Role | Input $/M | Output $/M | Cache read $/M | Cache write (5 min) $/M | Cache lifetime |
|---|---|---|---|---|---|---|
| anthropic/claude-sonnet-5.5 | strong | 2.00 | 10.00 | 0.10 | 2.50 | 5 minutes from last use |
| anthropic/claude-haiku-5.5 | fast | 0.10 | 0.50 | 0.01 | 0.125 | 5 minutes from last use |

- Each model has its own cache. A new model cannot read another model's cache.
- In normal use about 86% of Sonnet input tokens are cache reads, which brings the real
  input price to about $0.51/M instead of $2.00/M (OpenRouter market data).
- A model from a second provider will be added to the pool for the final benchmark runs.

## Systems where a responder finds evidence
| System | Owner | What a responder finds there |
|---|---|---|
| Cost dashboard | Lin | Spend per engineer per 30 minutes and per day; cache hit rate per day |
| Spend alerts | Lin | Alert when an engineer's daily spend is more than 2 × their 7-day average, or a single call costs more than $0.25 |
| OpenRouter activity log | Dev | Every call: time, model, input tokens, cached tokens, output tokens, cost |
| Pi session files (~/.pi/agent/sessions/*.jsonl) | each engineer | Every message and reply with its usage numbers, model switches and compaction entries |
| Router traces (traces/decisions.jsonl) | Amara | Every routing decision, the rule that fired and the stay/switch estimates |
| policy.yaml in git | Amara | The current rules and their history |
| CI | Dev | Test results for every change |
| Code review | Priya | Reviews of changes under payments/ and auth/ |
| #agent-tools chat channel | everyone | Engineers' complaints and questions |
