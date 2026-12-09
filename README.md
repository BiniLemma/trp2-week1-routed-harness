# TRP2 Week 1: The Routed Harness (BiniLemma)

## Interim submission: A World Where Routing Fails
| Path | What it holds |
|---|---|
| interim/world/world.yaml | The Sim Hours world (Copperline agent platform), as saved over MCP |
| interim/world/scenarios/<id>/ | Each scenario: scenario.yaml (public half), sealed.yaml (sealed half), rubric.yaml |
| interim/ADMISSION.md | The Admission result for each scenario |
| interim/SOURCES.md | Where each mechanism is documented or observed |
| PREDICTIONS.md | Probability that each scenario happens in my own runs, with reasons |
| interim/WORLD-DRAFT.md | Plain-language version of the world, and where it simplifies reality |
| interim/SCENARIOS-DRAFT.md | Plain-language version of the three scenarios |
| interim/OBSERVATIONS.md | My own runs of Pi 1.8.0 and what I observed |
| interim/evidence/ | Screenshots, error text and Pi session files behind the observations |

Sim Hours ids (my handle is added automatically): world software/binyamlemma2-my-world 1.0.0;
scenarios binyamlemma2-s1-floor-dropped, binyamlemma2-s2-cache-share-zero, binyamlemma2-s3-retry-wall.

Pi: @earendil-works/pi-coding-agent 1.8.0, run in Docker (node:22).
Model pool: gemini-4-hydrogen (Google Gemini API, strong) and google/gemma-4-31b-it (OpenRouter, fast).
