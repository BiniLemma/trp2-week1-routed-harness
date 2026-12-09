# Sources

Each mechanism in my scenarios, where it is documented, and whether I observed it myself.

## Aliases
- **Prompt caching prices A**: Anthropic, Prompt caching, Claude developer documentation, https://platform.claude.com/docs/en/build-with-claude/prompt-caching (opened 9 Dec 2026). Cache write 1.25 × input (5-minute) or 2 × (1-hour); cache read 0.1 × input, 0.05 × on Sonnet 5.5 and Opus 5.5; 5-minute default lifetime; the cache covers tools, system and messages in order.
- **OpenRouter Sonnet page**: OpenRouter, anthropic/claude-sonnet-5.5 model page, Providers, Pricing and Performance tabs (opened 9 Dec 2026). Input $2.00/M, output $10.00/M, cache read $0.10/M; market cache hit rate about 86%; weighted average input paid $0.5131/M. Screenshots in interim/evidence/.
- **OpenRouter Haiku page**: OpenRouter, anthropic/claude-haiku-5.5 model page (opened 9 Dec 2026). Input $0.10/M, output $0.50/M, cache read $0.01/M, cache write $0.125/M.
- **Pi extensions**: Pi, Extension API documentation, https://pi.dev/docs (pi.setModel, model_select, before_provider_request, compaction).
- **Week 1 brief**: TRP2 Week 1, The Routed Harness. States that a new model cannot read the old model's cache, that Pi drops another model's thinking blocks after a switch, and that a compaction should be treated as a cache reset.
- **Jev injection report 2026**: Pulumi, "Route every Claude Code message to the right model with Jev", as cited in the Week 1 brief. Reports that one injected sentence moved Jev's choice on 73.5% of tickets. I did not open the underlying evaluation.
- **Observed**: my own runs of Pi 1.8.0 in Docker through OpenRouter, recorded in interim/OBSERVATIONS.md with evidence in interim/evidence/.

## Mechanism → source
| Scenario | Mechanism | Documented in | Observed by me |
|---|---|---|---|
| S1 The ping-pong bill | Each model has its own cache; returning to a model after more than 5 minutes means a full cache write at 1.25 × input | Prompt caching prices A; Week 1 brief; OpenRouter Sonnet page and Haiku page (prices) | Pending: experiment 2 (switch) and 3 (idle) in OBSERVATIONS.md |
| S2 The silent compaction | Compaction rewrites the start of the prompt, so the cache resets | Pi extensions; Week 1 brief; Prompt caching prices A (cache covers the prefix in order) | Pending: experiment 4 (compact) in OBSERVATIONS.md |
| S3 The lunch-break spikes | The 5-minute cache expires after an idle gap; the next call writes the whole prefix again | Prompt caching prices A | Pending: experiment 3 (idle) in OBSERVATIONS.md |
| S4 The sneaky ticket | One injected sentence can move a hosted decision engine's choice | Jev injection report 2026; Week 1 brief | No |
| World | Normal cache hit rate about 86%; real input price about a quarter of the list price | OpenRouter Sonnet page | No (market data) |
