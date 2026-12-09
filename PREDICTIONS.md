# Predictions

Committed at the interim deadline, 9 Dec 2026. For each scenario: the probability (0 to 1) that
the same kind of failure happens at least once in my own Week 1 runs (configurations A, B and
Best on the shared held-out SWE-rebench tasks, run through Harbor with gemini-4-hydrogen on the
Google free tier and google/gemma-4-31b-it:free on OpenRouter). Scored at the final against
FAILURES.md with a Brier score.

| Scenario | Probability | Reason |
|---|---|---|
| S1 Payment work on the cheap model (the floor is not read, so work runs below it) | 0.10 | My policy file and my plugin are written together by me, so a renamed field is unlikely, and SWE-rebench tasks do not touch payments/ or auth/. The closest real risk is a rule in POLICY.md with no code behind it, which I will test. |
| S2 The cache that vanished from the bill (cached tokens read from the wrong field) | 0.35 | My two providers really do name the cached count differently (Gemini: cached_content_token_count; OpenRouter: prompt_tokens_details.cached_tokens), and my switch-cost check and receipt must read both through Pi. Getting one of them wrong at least once is a real risk. Not higher because Pi already normalises usage into one shape, and I will check my numbers against the providers' own pages. |
| S3 The free-tier wall (rate limits or a low balance stop calls) | 0.95 | It already happened to me three times on 9 Dec: two OpenRouter 402 balance errors (Pi asks for a huge maximum answer), and Google's free-tier 429s for gemini-4-hydrogen (5 requests a minute, 20 a day). Only 3 of my 23 calls to Google returned an answer: 503 errors and Pi's automatic retries used up the limits. Three configurations on every held-out task need far more calls than 20 a day, unless I change models or pay. |
