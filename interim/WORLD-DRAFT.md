# World: Copperline agent platform (plain-language version)

The machine-readable world is `interim/world/world.yaml`. In Sim Hours it is stored as
`software/binyamlemma2-my-world` version 1.0.0 (Sim Hours adds my handle to the id).

## The company
Copperline is a payments company in Toronto with 220 engineers. Engineers run the Pi coding agent
(@earendil-works/pi-coding-agent 1.8.0) on most of their work. Every Pi call now goes through the
Copperline Router, a Pi plugin that picks a model for each call. The agent bill doubled in two
quarters; the VP of Engineering wants a router engineers can read, switch off, and trust.

## Components (what is in world.yaml)
| Id | Sim Hours part | What it stands for |
|---|---|---|
| pi-sessions | software/task-runner 1.0.0 | Engineers' Pi sessions: 4 processes, 6 calls a minute each; 30% are review or plan work (payments/ and auth/); 60,000 input tokens per call, 86% of them a cached prefix; 1,500 output tokens |
| router | software/model-router 1.0.0 | The Copperline Router plugin: tier 3 = gemini-4-hydrogen, tier 2 = google/gemma-4-31b-it, tier 1 = google/gemma-4-31b-it:free. Floor: review and plan must run on tier 3. The plugin reads the floor from the field `floor` of the policy document. Budget 120 requests a minute shared by all processes; one fallback |
| providers | software/llm-provider 1.0.0 | The Gemini API and OpenRouter. Input prices per million tokens: Hydrogen $1.50, Gemma $0.20, Gemma :free about $0.01 (Sim Hours needs a price of at least 1 cent); output 5 × input; cached input 5% of input; 120 requests a minute per key; usage reported in API v1 format |
| cost-meter | software/usage-meter 1.0.0 | Turns each usage report into spend and a cached-token share; reads the field `cached_tokens`; daily budget $200 |
| route-switch | software/feature-flag-service 1.0.0 | The /route off switch (a feature flag with a kill switch) |
| decision-traces | builtin/message_log | traces/decisions.jsonl: one record per routing decision |
| policy-repo | builtin/audit_log | Git history of policy.yaml and the plugin's releases |

Connections: Pi sessions → router → providers → router → Pi sessions; providers' usage reports → cost meter.

## People and what they own
| Person | Role | Owns |
|---|---|---|
| Amara | Tooling team lead | The router plugin, policy.yaml, decision traces |
| Dev | Platform engineer | Pi containers and rollouts, the Gemini API and OpenRouter accounts, API keys |
| Lin | Finance analyst | Cost dashboard, spend alerts, the agent bill |
| Priya | Security engineer | Review of payments/ and auth/ changes; the floor rule |
| Sam | Payments engineer | Heavy Pi user |

## Where a responder finds evidence
| Evidence | Where |
|---|---|
| Router routing view every 5 min: floor the plugin reads, calls per tier, calls under the floor, provider 429s, budget scope | router |
| Pi sessions dashboard: sent, ok, rate-limited, failed; review/plan answered by the strong model | pi-sessions |
| Providers status: API version, ok / 429 / 5xx, latency, per-key limits; account notices | providers |
| Cost dashboard and cached share | cost-meter |
| Decision trace samples | decision-traces |
| Policy and release history | policy-repo |
| Messages in #agent-tools, tickets, provider emails | messages in each scenario |

## Where this world is simpler than the real system
- One "providers" component stands for two real providers (Google's Gemini API and OpenRouter), with one shared rate limit and one usage format.
- Caching is a fixed share of every prompt (86%); in real life it depends on the session, on timing and, for Gemini, on a best-effort implicit cache.
- The router's tiers and the floor are simplified to three tiers and two floor paths (review, plan).
- Prices are in whole cents per million tokens, so Gemma :free costs 1 cent instead of 0.
