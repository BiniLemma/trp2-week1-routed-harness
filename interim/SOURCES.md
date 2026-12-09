# Sources

Each mechanism, where it is documented, and whether I observed it myself.

## Aliases
- **Week 1 brief**: TRP2 Week 1, The Routed Harness. Requirement 1 (policy floors for payments/ and auth/, applied after the engine's answer); the interim's examples of routing failures (a sentence in a ticket pushing the engine, a provider reporting usage that does not match its price sheet).
- **Sim Hours software library**: the published components the world uses (software/model-router, software/llm-provider, software/task-runner, software/usage-meter, software/feature-flag-service, all 1.0.0). Their documented faults are the mechanisms planted in each scenario.
- **Prompt caching prices A**: Anthropic, Prompt caching, https://platform.claude.com/docs/en/build-with-claude/prompt-caching (checked 9 Dec 2026). Usage reports cached input as cache_read_input_tokens.
- **Prompt caching prices B**: OpenAI, Prompt caching (API documentation). Usage reports cached input under prompt_tokens_details.cached_tokens.
- **Gemini caching docs**: Google, Context caching, https://ai.google.dev/gemini-api/docs/caching (checked 9 Dec 2026). Usage reports cached input as cached_content_token_count.
- **Gemini pricing**: Google, Gemini API pricing, https://ai.google.dev/gemini-api/docs/pricing (checked 9 Dec 2026). gemini-4-hydrogen: $1.50/M input, $7.50/M output, $0.075/M cached input; free tier available.
- **Gemma model page**: OpenRouter, google/gemma-4-31b-it (paid $0.20/M input, $0.40/M output) and google/gemma-4-31b-it:free ($0) (checked 9 Dec 2026).
- **Gemini rate limits**: Google, Gemini API rate limits, https://ai.google.dev/gemini-api/docs/rate-limits (limits per project and model; per-day quotas reset at midnight Pacific time). My own 429 errors named the free-tier limits for gemini-4-hydrogen: 5 requests per minute and 20 per day.
- **OpenRouter limits**: OpenRouter, API rate limits, https://openrouter.ai/docs/api/reference/limits (checked 9 Dec 2026). :free models: 20 requests per minute, 50 a day under $10 of lifetime purchases; a negative balance blocks free requests; failed attempts count toward the daily limit.
- **Jev injection report 2026**: as cited in the Week 1 brief. One injected sentence moved Jev's choice on 73.5% of tickets. I did not open the underlying evaluation.
- **Observed**: my own runs of Pi 1.8.0 in Docker, recorded in interim/OBSERVATIONS.md with evidence in interim/evidence/.

## Mechanism → source
| Scenario | Mechanism | Documented in | Observed by me |
|---|---|---|---|
| S1 | The plugin reads the floor from one named field; when the field is renamed it reads nothing and the floor becomes 0 (renamed field read as a default) | Week 1 brief (requirement 1, floors); Sim Hours software library (model-router: policy_field_renamed) | No |
| S1 decoy | Text in a ticket can steer a hosted decision engine | Jev injection report 2026; Week 1 brief | No |
| S2 | Providers name the cached-token field differently (cache_read_input_tokens, cached_tokens, cached_content_token_count); a meter reading the wrong name reads nothing | Prompt caching prices A; Prompt caching prices B; Gemini caching docs; Week 1 brief; Sim Hours software library (llm-provider: usage_fields_renamed) | No |
| S2 decoy | A model switch empties the cache for the next call only | Week 1 brief ("a new model cannot read the old model's cache") | Not yet: the switch experiment was not run on 9 Dec because the Hydrogen free tier ran out (OBSERVATIONS.md) |
| S3 | A low OpenRouter balance limits or refuses requests; :free models are limited to 20 requests a minute | OpenRouter limits; Sim Hours software library (llm-provider: rate_limit_cut) | **Yes**: OpenRouter 402 "requires more credits" twice on 9 Dec (11:50 and 16:31 EAT); Google free-tier 429s for gemini-4-hydrogen at 16:43 (5 per minute) and 16:47 (20 per day). See interim/OBSERVATIONS.md and interim/evidence/ |
