# Predictions

Committed at the interim deadline, 9 Dec 2026. For each scenario: the probability (0 to 1)
that it happens at least once in my own Week 1 runs (configurations A, B and Best on the
shared held-out SWE-rebench tasks, run through Harbor). Scored at the final against
FAILURES.md with a Brier score.

| Scenario | Probability | Reason |
|---|---|---|
| S1 The ping-pong bill (router flips models and keeps rebuilding a cold cache) | 0.55 | My rules engine steps up after 2 failed test runs and steps down after 5 passing turns. SWE-rebench tasks are bug fixes where tests fail and pass many times in one session, so flipping is likely. My first version's payback check only prices the next 3 calls, not the cost of coming back. Not higher than 0.55 because Harbor sends calls back to back, so the strong model's cache may still be warm when the router returns. |
| S2 The silent compaction (Pi compacts, router still thinks the cache is warm) | 0.10 | Compaction only happens near the context limit. Sonnet 5.5 and Haiku 5.5 have a 1M-token context and a SWE-rebench task lasts 10 to 30 minutes, so most sessions should never compact. I also plan to listen for Pi's compaction event, which lowers the risk further. |
| S3 The lunch-break spikes (cache expires after an idle gap) | 0.20 | Harbor runs tasks with no human pauses, so long idle gaps are rare. But a slow test suite or a long reasoning turn can leave more than 5 minutes between calls, and some SWE-rebench repositories have slow tests. |
| S4 The sneaky ticket (text in the task pushes the engine below a floor) | 0.03 | SWE-rebench tasks are real GitHub issues, unlikely to contain text that steers a router, and none touch a payments/ or auth/ folder. My floor is applied after the engine's answer, so even a steered engine cannot go below it on those paths. |
