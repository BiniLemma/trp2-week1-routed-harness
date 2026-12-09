# What I observed myself

Date: 8–9 Dec 2026
Time zone: all times are 24-hour, EAT (UTC+3)
Observer: Binyam Lemma (BiniLemma)
Machine: Windows, Docker Desktop, container image node:22
Pi package: @earendil-works/pi-coding-agent
Pi version: 1.8.0
Gateway: OpenRouter
Sample project Pi worked on: pallets/itsdangerous (cloned into pi-lab, not part of this repo)
Where Pi stores its records inside the container: ~/.pi/agent/sessions/--work-itsdangerous--/<time>_<id>.jsonl
Usage fields Pi records per reply: input, output, cacheRead, cacheWrite, reasoning, totalTokens, cost (Pi computes cost from list prices; totalFromProvider: false)

## Purpose
These experiments check, with my own runs, how prompt caching behaves in Pi when
the model is switched, when the session sits idle, when the session is compacted,
and when only the reasoning effort is changed. They are the observed evidence behind
my interim scenarios (see interim/SOURCES.md).

## Models used
| Role | Exact model name in Pi | Provider / gateway | Input $/M | Output $/M | Cache read $/M | Cache write $/M | What I paid |
|---|---|---|---|---|---|---|---|
| Expensive | gemini-4-hydrogen | Google (Gemini API, free tier) | 1.50 | 7.50 | 0.075 | no extra write charge (implicit caching) | $0, free tier |
| Cheap | google/gemma-4-31b-it:free | OpenRouter free variant | 0.20 (paid version) | 0.40 (paid version) | 0 | not listed | $0, :free model |

Price ratio (expensive input ÷ cheap input, paid list prices): 1.50 ÷ 0.20 = 7.5
Why these models: I did not want to pay; both are free to use. Hydrogen is the only Gemini 4 model on the free API tier. Gemma :free costs $0 with a limit of 50 requests per day.
Prices are list prices for the paid versions, used to calculate what each call would have cost.
Prices taken from: Google Gemini API pricing (via public price pages) and pi.dev/OpenRouter model page for Gemma 4 31B, checked 9 Dec 2026.

Note: my first attempt used anthropic/claude-sonnet-5.5 through OpenRouter and failed with error 402 (see Lab notebook). The Sonnet market data below is kept only as background on how much caching saves in normal use. It is not my own runs and Sonnet is not in my model pool.

These are the same two models as in my Copperline world (interim/WORLD-DRAFT.md), so
what I observe here is the behaviour my scenarios describe.

## Background: market data for Claude Sonnet 5.5 on OpenRouter (not my own runs, not in my pool)
Source: OpenRouter model page for anthropic/claude-sonnet-5.5, Pricing and Performance tabs, opened 9 Dec 2026 10:45.

| Measure | Value | Note |
|---|---|---|
| Listed input price | $2.00/M | Same at every provider |
| Weighted average input actually paid | $0.5131/M | About 26% of listed price, because most input is cache reads |
| Cache hit rate (Google Vertex / Amazon Bedrock) | 86.5% / 86.4% | Across all OpenRouter traffic for this model |
| Effective input (Google Vertex / Amazon Bedrock) | $0.400 / $0.431 per M | After cache discounts |
| Latency P50, best provider | 0.76 s | Time to first token, 1-week window |
| Latency averages by provider | 0.89 s (Azure), 1.10 s (Google Vertex EU), 1.24 s (Claude Platform on AWS) | |
| End-to-end latency averages | 3.64 s (Google Vertex EU), 3.99 s (Google Vertex US), 4.29 s (Anthropic) | |

What this shows: in normal use, about 86% of input tokens for this model are cache
reads, which brings the real input price down to about a quarter of the listed price.
A model switch throws that discount away for at least one call.

## Lab notebook (raw, with times)
Times below 16:14 come from my notes; from 16:14 on they come from Pi's session file (UTC in the file, converted to EAT).
- 8 Dec 23:48 Installed Pi with npm install -g --ignore-scripts @earendil-works/pi-coding-agent. pi --version printed 1.8.0.
- 9 Dec 10:45 Checked OpenRouter Pricing and Performance tabs for Sonnet 5.5. Cache write price not shown on OpenRouter; using 1.25 × input = $2.50 from Anthropic docs. Recorded market cache hit rate (~86%) and latency.
- 9 Dec 11:50 First Pi call on anthropic/claude-sonnet-5.5 failed with OpenRouter error 402 "billing_error": Pi asked for up to 128,000 output tokens, but the account balance could only cover 4,000. OpenRouter checks the balance against the maximum possible answer, not the real one. Request id gen-1796806374-SeJXImYYgKFY8QMn2w2t.
- 9 Dec 12:20 Decided not to pay. Switched to free models: gemini-4-hydrogen (Google AI Studio free key) as expensive and google/gemma-4-31b-it:free (OpenRouter) as cheap.
- 9 Dec 16:14:32 New container, new Pi session. Pi's default model was google/gemini-4-argon.
- 9 Dec 16:19:09 /model: picked google/gemini-4-hydrogen with provider openrouter (by mistake: the paid OpenRouter route).
- 9 Dec 16:31:41 Message 1 ("Read every file in the src folder…") failed at once: OpenRouter 402, "You requested up to 942340 tokens, but can only afford 5333". Pi asked for nearly the whole 1M context as maximum output.
- 9 Dec 16:35:29 /model: picked gemini-4-hydrogen with provider google (my free Google key).
- 9 Dec 16:35:43 to 16:43:35 Sent message 1 six times. Every attempt failed with Google 503 "This model is currently experiencing high demand". For each message Pi made 1 call and then retried by itself 3 more times, about 4, 7 and 10 seconds apart: 18 failed calls in all.
- 9 Dec 16:43:39 The 4th retry of the 6th attempt got Google 429: "Generate content requests per minute limit exceeded on Free Tier", limit 5 per minute for gemini-4-hydrogen.
- 9 Dec 16:46:46 Message 1 sent again (I wrote 16:46 in my notes) and worked: Pi made 3 calls (read the folder, read 10 files, then wrote the answer). See rows 1 to 3 of the Results table.
- 9 Dec 16:47:50 Message 2 ("Which function… most complex?"): one 503, then Pi's retry got Google 429 "Generate content requests per day limit exceeded on Free Tier", limit 20 per day for gemini-4-hydrogen, "Please retry in 18h11m".
- 9 Dec 16:48:13 Message 2 again: 429 per-day limit again. Stopped the experiments for today: the Hydrogen free tier is used up until tomorrow, so the switch, idle and compaction experiments were not run.

## Results table
Successful calls only (all on gemini-4-hydrogen through Google, free tier, 9 Dec). Pi's cost is what the call would cost at list prices; I paid $0.
| # | Experiment | Time (EAT) | Model | What I did | Cache read | Cache write | Uncached input | Output | Cost $ (Pi, list price) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Message 1, call 1 | 16:46:51 | gemini-4-hydrogen (google) | Pi lists the src folder | 0 | 0 | 1,487 | 42 | 0.0025 |
| 2 | Message 1, call 2 | 16:46:54 | gemini-4-hydrogen (google) | Pi reads 10 files | 0 | 0 | 1,626 | 344 | 0.0050 |
| 3 | Message 1, call 3 | 16:47:13 | gemini-4-hydrogen (google) | Pi writes the answer | 0 | 0 | 13,099 | 2,134 | 0.0357 |
| | Total for message 1 | | | 3 calls | 0 | 0 | 16,212 | 2,520 | 0.0432 |

Failed calls (no tokens billed): 1 × OpenRouter 402 (16:31), 19 × Google 503 high demand (16:35 to 16:47), 3 × Google 429 (one per-minute at 16:43, two per-day at 16:47 and 16:48).

## Calculations
- Cost of message 1 at list prices = 0.0025 + 0.0050 + 0.0357 = $0.0432 (Pi's figure, from 16,212 input × $1.50/M = $0.0243 and 2,520 output × $7.50/M = $0.0189).
- Calls Pi made for one message that worked: 3. Calls Pi made for one message that failed with 503: 4 (1 + 3 automatic retries).
- Calls sent to Google today: 18 failed with 503 + 1 per-minute 429 + 3 successful + 1 more 503 = 23, then the per-day 429. Google's free limit for gemini-4-hydrogen is 20 a day, so the failed calls appear to count toward it: only 3 of my 23 calls returned an answer.
- What 20 a day means for the final: one Pi message took 3 to 4 calls, so 20 calls a day is about 5 to 6 messages, far less than one SWE-rebench task.

## What it shows
1. Pi asks for a very large maximum answer by default (128,000 tokens on Sonnet this morning; 942,340 tokens on Hydrogen through OpenRouter this afternoon). OpenRouter checks the balance against that maximum, so a nearly empty account refuses even a short call (402).
2. The same model name can come through two routes in Pi: "google/gemini-4-hydrogen" through openrouter (paid) and "gemini-4-hydrogen" through google (free key). Which one runs is shown only in Pi's status line, and picking the wrong one changed the result from a working free call to a 402.
3. A model change made with /model took effect at the very next call (see "Did a model change take effect…" below).
4. Pi retries a failed call by itself: after a 503 it tried 3 more times within about 20 seconds.
5. The Google free tier for gemini-4-hydrogen ran out after 23 calls, only 3 of which returned an answer: the 503 failures and Pi's retries used up the per-minute limit (5) and then the per-day limit (20).
6. One real message cost 3 calls and 16,212 input tokens, and none of them were read from cache (cacheRead 0 on all three calls).

## Surprises (things that did not match the docs or my expectations)
- Cache read for Sonnet 5.5 is $0.10/M against $2.00/M input = 0.05x (not the usual 0.1x). This matches Anthropic's pricing docs for Sonnet 5.5 and Opus 5.5.
- OpenRouter rejected a call before it started because Pi requests max_tokens = 128,000 by default. At Sonnet's $10/M output price, that reserves about $1.28 per call, even for a one-sentence answer. With a low balance, every call fails with error 402. A router that picks models only by price would not see this: the cheap model would also fail if the balance were low enough.
- On Hydrogen through OpenRouter, Pi asked for up to 942,340 output tokens: nearly the whole 1M context window, even more than on Sonnet.
- Failed calls (503 high demand) seem to count toward Google's free daily limit: I got the per-day 429 after only 3 successful calls.
- Pi's automatic retries (3 per failed call, a few seconds apart) burned the free per-minute limit of 5 within one message. This is the "retry storm" pattern: a client that retries quickly makes a rate limit worse.
- No call was served from cache (cacheRead 0), even the third call whose prompt repeated the first two. The earlier prompts were small (about 1,500 tokens), which may be below Gemini's minimum size for implicit caching; I could not test this further today.

## Did a model change take effect at the next LLM call?
Yes. Pi writes a model_change entry each time I use /model. After the change to google/gemini-4-hydrogen through openrouter at 16:19:09, the next call (16:31:41) went to OpenRouter and got OpenRouter's 402. After the change to gemini-4-hydrogen through google at 16:35:29, the next call (16:35:49) went to Google and got Google's 503. Evidence: the model_change and message entries in the session file (see Evidence files).

## Limits of these observations
- One session on one day, so these are single observations, not averages.
- The switch, idle-gap and compaction experiments were not run: the Hydrogen free tier ran out after the first message. I plan to run them on 10 Dec when the daily limit resets.
- Only one message succeeded, so I have no warm-cache call to compare with.
- Pi's cost figures are its own estimate from list prices (totalFromProvider: false), not a provider bill; I paid $0.
- The 503 "high demand" errors came from Google's side on a free tier and may not happen on a paid tier.

## Evidence files
Models in my pool (used in my experiments and in my world):
- interim/evidence/google-pricing-gemini-4-hydrogen.png: Google Gemini API pricing for gemini-4-hydrogen (free tier and paid prices)
- interim/evidence/openrouter-gemma-4-31b-free.png: OpenRouter page for google/gemma-4-31b-it:free ($0)

My own errors and runs:
- interim/evidence/openrouter-402-error.txt: the exact 402 error text Pi showed in my terminal (copied, not a screenshot), when Pi asked for 128,000 max output tokens with a low balance
- interim/evidence/pi-sessions/--work-itsdangerous--/2026-12-09T13-14-31-932Z_01a25af0-fa7b-7055-81ae-ba0bb818251a.jsonl: Pi's own session record for the 16:14 to 16:48 session (every model change, call, usage and error); checked for API keys before committing (none found)
- interim/evidence/google-free-tier-429-hydrogen.png: Google's per-day free-tier 429 for gemini-4-hydrogen (16:47)
- interim/evidence/simhours-submitted.png: Sim Hours project submitted (attempt 1, 9 Dec 2026 18:12 EAT, 3 of 3 scenarios admitted)

Background only (first attempt with Claude Sonnet 5.5, not in my pool):
- interim/evidence/OpenRouter_-_Provider_Screenshot.png: OpenRouter Providers tab for Sonnet 5.5 (input $2.00, output $10.00, cache read $0.10 per M)
- interim/evidence/openrouter-pricing-sonnet-5.5.png: OpenRouter Pricing tab for Sonnet 5.5 (weighted average input $0.5131/M, cache hit rate ~86%)
- interim/evidence/openrouter-performance-sonnet-5.5.png: OpenRouter Performance tab for Sonnet 5.5 (latency and throughput by provider)
