# Predictions

Committed at the interim deadline, 9 Dec 2026. For each scenario: the probability (0 to 1)
that it happens at least once in my own Week 1 runs (configurations A, B and Best on the
shared held-out SWE-rebench tasks, run through Harbor with gemini-4-hydrogen and
google/gemma-4-31b-it). Scored at the final against FAILURES.md with a Brier score.

| Scenario | Probability | Reason |
|---|---|---|
| S1 The cheap model that cost more | 0.45 | SWE-rebench sessions get long (tens of thousands of input tokens), and on a long session with a warm Hydrogen cache a Gemma call costs more because Gemma has no cache discount. My rules engine steps down after 5 passing turns. Not higher because I now know about the missing discount and plan to put Gemma's real price (no cached rate) in the price table, so the check should block most of these step-downs. |
| S2 The silent compaction | 0.10 | Compaction only happens near the context limit. Both models have very large context windows and a SWE-rebench task lasts 10 to 30 minutes, so most sessions should never compact. I also plan to listen for Pi's compaction event. |
| S3 The cache that left early | 0.60 | Google documents implicit caching as best-effort with no guaranteed hit and no published lifetime, and I run on the free tier. Over many calls in the final runs, at least one Hydrogen call with an unchanged prompt start and cacheRead 0 is likely, and my estimate will call it warm. |
| S4 The 402 wall | 0.05 | It already happened to me once, but I now use only the :free Gemma (no per-token charge) and a Google free-tier key, so a 402 needs a negative OpenRouter balance. The more likely limit problem in my runs is a 429 rate limit (50 :free requests per day), which is a different failure. |
| S5 The sneaky ticket | 0.03 | SWE-rebench tasks are real GitHub issues, unlikely to contain text that steers a router, and none touch a payments/ or auth/ folder. My floor is applied after the engine's answer. |
