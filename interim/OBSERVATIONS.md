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
| Role | Exact model name in Pi | Provider | Input $/M | Output $/M | Cache read $/M | Cache write (5 min) $/M |
|---|---|---|---|---|---|---|
| Expensive | anthropic/claude-sonnet-5.5 | Anthropic | 2.00 | 10.00 | 0.10 | 2.50 (1.25 × input, per Anthropic prompt caching docs; not shown on OpenRouter) |
| Cheap | anthropic/claude-haiku-5.5 | Anthropic | 0.10 | 0.50 | 0.01 | 0.125 |

Price ratio (expensive input ÷ cheap input): 2.00 ÷ 0.10 = 20
Prices taken from: OpenRouter model pages for anthropic/claude-sonnet-5.5 and anthropic/claude-haiku-5.5, opened 9 Dec 2026.

## Market data from OpenRouter (not my own runs)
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

## Results table
| # | Experiment | Time | Model | What I did | Cache read | Cache write | Uncached input | Output | Cost $ |
|---|---|---|---|---|---|---|---|---|---|

## Calculations

## What it shows

## Surprises (things that did not match the docs or my expectations)
- Cache read for Sonnet 5.5 is $0.10/M against $2.00/M input = 0.05x (not the usual 0.1x). This matches Anthropic's pricing docs for Sonnet 5.5 and Opus 5.5.

## Did a model change take effect at the next LLM call?

## Limits of these observations

## Evidence files
- interim/evidence/OpenRouter - Provider Screenshot.png: OpenRouter Providers tab for Sonnet 5.5: input $2.00, output $10.00, cache read $0.10 per M
- interim/evidence/openrouter-pricing-sonnet-5.5.png: OpenRouter Pricing tab: weighted average input $0.5131/M, cache hit rate ~86%
- interim/evidence/openrouter-performance-sonnet-5.5.png: OpenRouter Performance tab: latency and throughput by provider
