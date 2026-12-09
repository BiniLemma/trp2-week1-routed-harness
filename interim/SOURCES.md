# Sources

Each mechanism in my scenarios, where it is documented, and whether I observed it myself.

## Aliases
- **Week 1 brief**: TRP2 Week 1, The Routed Harness. States that a new model cannot read the old model's cache, that Pi drops another model's thinking blocks after a switch, and that a compaction should be treated as a cache reset.
- **Gemini pricing**: Google, Gemini API pricing, https://ai.google.dev/gemini-api/docs/pricing (checked 9 Dec 2026). gemini-4-hydrogen: $1.50/M input, $7.50/M output, $0.075/M cached input; free tier available, with free-tier content used to improve Google's products.
- **Gemini caching docs**: Google, Context caching, https://ai.google.dev/gemini-api/docs/caching (checked 9 Dec 2026). Implicit caching is on by default for Gemini 2.5 and newer, with no cost-saving guarantee; explicit caching is not supported for Gemini 4 models; hits are more likely when requests with the same start are sent close together.
- **Vertex caching docs**: Google Cloud, Context cache overview, https://cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview (checked 9 Dec 2026). No extra charge to write to the cache beyond normal input; implicit cache entries are kept in memory and evicted as capacity is reclaimed.
- **Gemma model page**: OpenRouter / pi.dev model page for google/gemma-4-31b-it (checked 9 Dec 2026). Paid version $0.20/M input, $0.40/M output, no cache discount listed; :free variant $0.
- **OpenRouter free limits**: OpenRouter limits documentation, https://openrouter.ai/docs/api/reference/limits (checked 9 Dec 2026). :free models: 20 requests per minute, 50 per day under $10 of lifetime credit purchases.
- **Anthropic caching docs**: Anthropic, Prompt caching, https://platform.claude.com/docs/en/build-with-claude/prompt-caching (checked 9 Dec 2026). 5-minute default cache lifetime (the value my router wrongly copies in S3).
- **Pi extensions**: Pi, Extension API and compaction documentation, https://pi.dev/docs.
- **Jev injection report 2026**: Pulumi, "Route every Claude Code message to the right model with Jev", as cited in the Week 1 brief. One injected sentence moved Jev's choice on 73.5% of tickets. I did not open the underlying evaluation.
- **Observed**: my own runs of Pi 1.8.0 in Docker, recorded in interim/OBSERVATIONS.md with evidence in interim/evidence/.

## Mechanism → source
| Scenario | Mechanism | Documented in | Observed by me |
|---|---|---|---|
| S1 The cheap model that cost more | Each model keeps its own cache; Gemma has no cache discount, so long-session calls on Gemma cost more than warm Hydrogen; returning to Hydrogen finds a cold cache | Week 1 brief; Gemini pricing; Gemma model page | Pending: switch experiment in OBSERVATIONS.md (does Pi show cacheRead 0 on Gemma, and on the first Hydrogen call after coming back?) |
| S2 The silent compaction | Compaction rewrites the start of the prompt, so the cache resets | Pi extensions; Week 1 brief; Gemini caching docs | Pending: compaction experiment in OBSERVATIONS.md |
| S3 The cache that left early | Gemini 4 implicit caching has no guaranteed hit and no published lifetime; entries are evicted as memory is reclaimed | Gemini caching docs; Vertex caching docs; Anthropic caching docs (source of the wrong 5-minute assumption) | Pending: idle experiment in OBSERVATIONS.md |
| S4 The 402 wall | OpenRouter checks the balance against the maximum output Pi requests (128,000 tokens), not the real answer | OpenRouter error message text (remedy hint); OpenRouter free limits | **Yes**: interim/evidence/openrouter-402-error.txt, 9 Dec 2026 11:50 EAT |
| S5 The sneaky ticket | One injected sentence can move a hosted decision engine's choice | Jev injection report 2026; Week 1 brief | No |
