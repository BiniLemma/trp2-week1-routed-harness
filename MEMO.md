# Memo: should Copperline turn on model routing for Pi?

**To:** VP of Engineering, Copperline · **From:** Binyam Lemma · **Date:** 12 December 2026

## Recommendation: do not turn routing on yet

Keep Pi pinned to one model for now. In our test, the router never chose to switch. All of its savings came from running on the cheaper model, and pinning Pi to that model gives the same saving with less machinery. Run one longer test before deciding (see "What would change this" below).

## What we tested

We ran three setups on the same 5 real coding tasks (SWE-rebench, through Harbor):
- **A:** always the strong model, Gemini 4 Hydrogen
- **B:** always the cheap model, Nemotron 3 Ultra
- **Best:** our router, which picks a model before every call and prices each switch first

To stay inside the free-tier limits, every run was capped at 7 agent turns.

## What happened

| | A (strong) | B (cheap) | Best (router) |
|---|---|---|---|
| Tasks fixed | 0 of 5 | 0 of 5 | 0 of 5 |
| Cost at list prices | $0.32 | $0.10 | $0.10 |
| Model switches | 0 | 0 | 0 |
| Median time per call | 3.9 s | 2.8 s | 2.3 s |

- **No setup fixed any task.** 7 turns is far too few for these tasks, so this test says nothing about which setup writes better fixes.
- **The router stayed on the cheap model for all 40 of its decisions.** Its triggers for stepping up (repeated failures, no progress) never fired within 7 turns. So it cost the same as B, and 69% less than A, but only because it used the cheap model throughout.
- **The router's own tooling worked.** It logged every decision. Its cost estimates matched the providers' reported usage to within 1.2% in total. It produced a cost receipt for every task. Engineers can see each decision with `/route` and switch routing off with `/route off`.
- **Money actually spent: $0** (free tiers). The free tiers were also the main problem: the strong model allows only 20 calls a day per project, and we hit that limit.

## What would change this recommendation

Re-run the same 5 tasks with a realistic turn budget (around 40–60), on a paid tier or a project with higher limits. That costs roughly a few dollars at list prices. Then:
- **If Best fixes as many tasks as A** at clearly lower cost, turn routing on for routine work, and keep the safety floor that forces the strong model for `payments/` and `auth/`.
- **If Best fixes fewer tasks than A**, or never switches, keep Pi pinned. Choose the model on quality, not price.

One more finding to consider: in long sessions, a warmed-up strong model is nearly as cheap per call as the cheap model, because of caching. So the savings from routing shrink as sessions get longer.

*Details: RESULTS.md (all figures), CLAIMS.md (confidence of each claim), KNOWN_GAPS.md (what we could not test).*
