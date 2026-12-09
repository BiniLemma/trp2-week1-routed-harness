# What I observed myself

Date: 8–9 Dec 2026
Time zone: all times are 24-hour, EAT (UTC+3)
Observer: Binyam Lemma (BiniLemma)
Machine: Windows, Docker Desktop, container image node:22
Pi package: @earendil-works/pi-coding-agent
Pi version: 1.8.0
Gateway: OpenRouter
Sample project Pi worked on: pallets/itsdangerous (cloned into pi-lab, not part of this repo)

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
- 8 Dec 23:48 Installed Pi with npm install -g --ignore-scripts @earendil-works/pi-coding-agent. pi --version printed 1.8.0.
- 9 Dec 10:45 Checked OpenRouter Pricing and Performance tabs for Sonnet 5.5. Cache write price not shown on OpenRouter; using 1.25 × input = $2.50 from Anthropic docs. Recorded market cache hit rate (~86%) and latency.
- 9 Dec 11:50 First Pi call on anthropic/claude-sonnet-5.5 failed with OpenRouter error 402 "billing_error": Pi asked for up to 128,000 output tokens, but the account balance could only cover 4,000. OpenRouter checks the balance against the maximum possible answer, not the real one. Request id gen-1796806374-SeJXImYYgKFY8QMn2w2t.
- 9 Dec 12:20 Decided not to pay. Switched to free models: gemini-4-hydrogen (Google AI Studio free key) as expensive and google/gemma-4-31b-it:free (OpenRouter) as cheap.

## Results table
| # | Experiment | Time | Model | What I did | Cache read | Cache write | Uncached input | Output | Cost $ |
|---|---|---|---|---|---|---|---|---|---|

## Calculations

## What it shows

## Surprises (things that did not match the docs or my expectations)
- Cache read for Sonnet 5.5 is $0.10/M against $2.00/M input = 0.05x (not the usual 0.1x). This matches Anthropic's pricing docs for Sonnet 5.5 and Opus 5.5.
- OpenRouter rejected a call before it started because Pi requests max_tokens = 128,000 by default. At Sonnet's $10/M output price, that reserves about $1.28 per call, even for a one-sentence answer. With a low balance, every call fails with error 402. A router that picks models only by price would not see this: the cheap model would also fail if the balance were low enough.

## Did a model change take effect at the next LLM call?

## Limits of these observations

## Evidence files
Models in my pool (used in my experiments and in my world):
- interim/evidence/google-pricing-gemini-4-hydrogen.png: Google Gemini API pricing for gemini-4-hydrogen (free tier and paid prices)
- interim/evidence/openrouter-gemma-4-31b-free.png: OpenRouter page for google/gemma-4-31b-it:free ($0)

My own errors and runs:
- interim/evidence/openrouter-402-error.txt: the exact 402 error text Pi showed in my terminal (copied, not a screenshot), when Pi asked for 128,000 max output tokens with a low balance

Background only (first attempt with Claude Sonnet 5.5, not in my pool):
- interim/evidence/OpenRouter - Provider Screenshot.png: OpenRouter Providers tab for Sonnet 5.5 (input $2.00, output $10.00, cache read $0.10 per M)
- interim/evidence/openrouter-pricing-sonnet-5.5.png: OpenRouter Pricing tab for Sonnet 5.5 (weighted average input $0.5131/M, cache hit rate ~86%)
- interim/evidence/openrouter-performance-sonnet-5.5.png: OpenRouter Performance tab for Sonnet 5.5 (latency and throughput by provider)
