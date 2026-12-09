# Admission results

Checked with the Sim Hours Admission check over MCP (project_scenario_check), 9 Dec 2026.
Sim Hours stores my ids with my handle added: software/binyamlemma2-my-world for the world and
binyamlemma2-<id> for each scenario.

| Scenario | Caused by | Result | Attempts | What failed and how I fixed it |
|---|---|---|---|---|
| S1 Payment work on the cheap model (s1-floor-dropped) | Our plugin | Admitted (passed 15:14 EAT) | 1 | — |
| S2 The cache that vanished from the bill (s2-cache-share-zero) | Provider | Admitted (passed 15:59 EAT) | 1 | — |
| S3 The free-tier wall (s3-retry-wall) | Provider | Admitted (passed 17:59 EAT, version 4) | 4 | Version 1 failed a static check (no_symptom_checks: it had only a containment check); I replaced it with a fix check that the provider has stopped rate-limiting. Version 2 failed with an engine error (ComponentLimitError): a second fault, Pi resending every 429 three times, made the simulation exceed its per-minute limit. I removed that second fault and kept the provider's rate-limit cut. Version 3 failed symptom_not_observed: my fix check read the provider's 5-minute 429 counter, which a headless simulation (world_simulate) showed stays at 0 in this world even while the router counts 429s; so the check already passed at the page. Version 4 checks the Pi sessions' own rate-limited count for the last 5 minutes instead, and adds the router's 429 count as evidence. |

All three scenarios admitted; project checklist all green on 9 Dec 2026 at 18:05 EAT.
