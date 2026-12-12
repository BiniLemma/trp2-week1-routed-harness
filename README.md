# TRP2 Week 1: The Routed Harness (BiniLemma)

**routed-harness** is a Pi plugin that, before every LLM call and for every sub-task, picks a model and reasoning effort from a small policy. It prices every switch against the warm cache, writes one JSONL record per decision, prints a receipt per task, and can be switched off with one command.

- **Pi:** `@earendil-works/pi-coding-agent@1.8.0`, always run inside a Docker container.
- **Harbor:** `0.28.0`. Adapter: Harbor's built-in `pi` agent (`harbor.agents.installed.pi.Pi`). For Best, `harbor_agent/routed_pi.py:RoutedPi` (a subclass that installs the plugin).
- **Model pool:**
  - strong: `google/gemini-4-hydrogen` (Google AI Studio free tier)
  - cheap: `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`

  Reference prices are in [POLICY.md](POLICY.md). Strong costs 3.0× cheap on input and 3.4× on output. Actual spend is $0.

## Install the plugin into the pinned Pi version (one command)

Run this inside your Pi Docker container, from the repo root:

```bash
bash scripts/install_plugin.sh
```

Then start Pi with routing: `pi --provider routed --model auto`. Inside Pi:
- `/route` explains the latest decisions
- `/route off` pins one model (Hydrogen); `/route on` turns routing back on
- `/route receipt` shows the cost so far

## Run a configuration through Harbor on a list of task ids (one command)

Run this in Ubuntu (WSL) with Docker running, with `GEMINI_API_KEY` and `OPENROUTER_API_KEY` exported:

```bash
bash scripts/run_config.sh Best HELDOUT.md      # or A, or B
```

What each configuration does:
- **A:** Pi pinned to gemini-4-hydrogen (default effort)
- **B:** Pi pinned to nemotron-3-ultra :free
- **Best:** Pi plus routed-harness with the `rules` engine

All three use Pi 1.8.0 and the same `max_turns` (40). Output goes to `runs/<config>/<job>/<trial>/`.

When the runs are done:
- `python3 scripts/collect_results.py` computes every RESULTS.md figure from those files and copies the decision records, with task outcomes, into `traces/`.
- `bash scripts/check_no_keys.sh` must pass before any commit.

## Tests (no network, no keys)

```bash
node --experimental-strip-types --test tests/unit.test.ts   # policy, floors, engines, cost model (16 tests)
bash tests/e2e.sh                                           # real Pi CLI + plugin + two fake providers
```

## What is where

| Path | What it holds |
|---|---|
| `extension/routed-harness/` | The plugin. `index.ts` (Pi wiring, `/route`, receipt, sub-task tool), `policy.ts` + `policy.json` (the policy), `engines.ts` (two engines), `costs.ts` (switch-cost model), `features.ts` (run signals), `trace.ts` (records and receipt), `subtask.ts` (fresh-context sub-tasks) |
| `POLICY.md` | The policy in plain words (version 1.2.0) |
| `DESIGN.md` | Engines, levels, switch-cost model, what a switch loses, compaction, next-call test |
| `harbor_agent/routed_pi.py` | Harbor agent for Best |
| `scripts/` | Install, run, collect results, key check, switch economics |
| `tests/` | Unit tests and the offline end-to-end test |
| `HELDOUT.md` | The shared held-out task ids, unchanged |
| `demo/`, `DEMO.md`, `scripts/run_demo.sh`, `extension/routed-harness/policy-demo.json` | One demo run on a **non**-held-out task with triggers that fire sooner, to show a real-provider switch. Not part of RESULTS.md. |
| `runs/`, `traces/`, `results/` | Harbor output of A, B and Best; decision records with outcomes; computed figures |
| `RESULTS.md`, `FAILURES.md`, `CLAIMS.md`, `KNOWN_GAPS.md`, `MEMO.md` | The write-ups |
| `PREDICTIONS.md` | Committed at the interim (9 Dec), before any held-out run. Not edited since. |
| `interim/` | The interim Sim Hours world, scenarios, sources, observations and evidence |

## Credit: forked or adapted code, and what is mine

- **Pi's virtual-model API and `examples/extensions/jev-router.ts`** (Pi 1.8.0, MIT, Earendil): the `registerVirtualModel({ route })` pattern in `index.ts` follows this example.
- **Pi's `examples/extensions/subagent/index.ts`** (MIT, Earendil): `subtask.ts` follows its way of spawning `pi --mode json -p --no-session` and reading `message_end` usage.
- **Harbor's `harbor.agents.installed.pi.Pi`** (Apache-2.0): `RoutedPi` subclasses it unchanged and only adds the plugin install step.
- **Mine** (Binyam Lemma, written with an AI coding agent, every part reviewed and tested by me):
  - the policy and its rules
  - both engines
  - the feature extraction
  - the switch-cost model
  - the trace and receipt format
  - the `/route` command
  - the sub-task spec format and its routing
  - the Harbor agent's install step
  - all scripts and tests

No third-party npm or pip package was added. The plugin only imports Pi's host packages (`@earendil-works/pi-ai`, `typebox`) and Node built-ins.

## Interim submission: A World Where Routing Fails

| Path | What it holds |
|---|---|
| interim/world/world.yaml | The Sim Hours world (Copperline agent platform), as saved over MCP |
| interim/world/scenarios/<id>/ | Each scenario: scenario.yaml (public half), sealed.yaml (sealed half), rubric.yaml |
| interim/ADMISSION.md | The Admission result for each scenario |
| interim/SOURCES.md | Where each mechanism is documented or observed |
| interim/WORLD-DRAFT.md, interim/SCENARIOS-DRAFT.md | Plain-language world and scenarios |
| interim/OBSERVATIONS.md | My own runs of Pi 1.8.0 and what I observed |
| interim/evidence/ | Screenshots, error text and Pi session files |

Sim Hours ids: world `software/binyamlemma2-my-world` 1.0.0; scenarios `binyamlemma2-s1-floor-dropped`, `binyamlemma2-s2-cache-share-zero` and `binyamlemma2-s3-retry-wall`. The interim model pool used Gemma 4 31B as the cheap model. The final uses Nemotron 3 Ultra instead, because Gemma's free endpoint kept returning 429s (interim/OBSERVATIONS.md; the tutors' free-API note of 8 Dec 2026).
