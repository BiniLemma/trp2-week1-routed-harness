# Admission results

Checked with the Sim Hours Admission check over MCP (project_scenario_check), 9 Dec 2026.
Sim Hours stores my ids with my handle added: software/binyamlemma2-my-world for the world and
binyamlemma2-<id> for each scenario.

| Scenario | Caused by | Result | Attempts | What failed and how I fixed it |
|---|---|---|---|---|
| S1 Payment work on the cheap model (s1-floor-dropped) | Our plugin | Admitted (passed 15:14 EAT) | 1 | — |
| S2 The cache that vanished from the bill (s2-cache-share-zero) | Provider | PENDING | 1 | — |
| S3 The free-tier wall (s3-retry-wall) | Provider (made worse by Pi) | PENDING | 2 | First version failed a static check (no_symptom_checks: it had only a containment check). I replaced it with a fix check that the provider has stopped rate-limiting. |
