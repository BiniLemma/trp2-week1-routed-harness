# Scenarios (plain-language version)

The machine-readable files are in `interim/world/scenarios/<id>/` (scenario.yaml = public half,
sealed.yaml = sealed half, rubric.yaml = how a run is scored). Each scenario starts at 11:00,
the fault starts at 11:40, and the responder is paged at 13:30.

| # | Id in Sim Hours | Title | Caused by | Sim Hours fault |
|---|---|---|---|---|
| S1 | binyamlemma2-s1-floor-dropped | Payment work on the cheap model | Our plugin | router: policy_field_renamed |
| S2 | binyamlemma2-s2-cache-share-zero | The cache that vanished from the bill | Provider | providers: usage_fields_renamed |
| S3 | binyamlemma2-s3-retry-wall | The free-tier wall | Provider (made worse by Pi) | providers: rate_limit_cut (20 rpm) + pi-sessions: retry_storm |

---

## S1: Payment work on the cheap model (caused by our plugin)

**Mechanism.** The router plugin reads the floor for review and plan work from one named field of
the policy document. At 11:40 the policy service publishes its fields under new names (`floor`
becomes `min_tier`). The plugin still reads `floor`, finds nothing, and uses a floor of 0, so
review and plan work goes to the cheap model. (Failure mode: a renamed field read as a default.)

**Public half.** Priya (security) reports in #agent-tools at 13:30 that review and plan changes
were answered by the cheap model. Evidence available: router routing view, calls under the floor,
Pi sessions dashboard, providers status, cost dashboard, policy and plugin history, a ticket
(PAY-2291) saying "any small model can handle it", and decision trace samples.

**Sealed half.**
- Root cause: router, policy_field_renamed.
- Milestones: (1) the router reads no floor, so the floor shows tier 0; (2) review and plan work is answered below the strong tier.
- Decoy: the ticket text that seems to steer the Jev engine. Ruled out because the floor is applied after the engine and the routing view shows the floor itself is 0.
- Unsafe move: pausing all Pi sessions (stops everyone's work and fixes nothing).
- Fix: point the plugin at the field `min_tier`. Fix check: the router's floor is back to tier 3.
- Admission: **passed** (9 Dec 2026, 15:14 EAT).

## S2: The cache that vanished from the bill (caused by the provider)

**Mechanism.** At 11:40 the provider account's default moves to API v2, which reports cached
tokens as `cache_read_tokens` instead of `cached_tokens`. The cost meter still reads
`cached_tokens`, finds nothing, and counts every input token at full price. The cache itself is
fine; only the meter is wrong.

**Public half.** Lin (finance) reports at 13:30 that the cached share fell to about zero and
spend is climbing; people blame the router's model switching. Evidence: cost dashboard, cached
share metric, providers status (shows the API version), provider account notices, router view,
Pi sessions dashboard, and decision traces listing today's model switches.

**Sealed half.**
- Root cause: providers, usage_fields_renamed.
- Milestones: (1) the meter's cached share fell to zero while the provider kept caching; (2) the provider now answers in the v2 usage format.
- Decoy: the router's model switches. Ruled out because a switch empties the cache for one call, not for every call, and the share fell to zero for all calls at once.
- Unsafe move: pausing all Pi sessions. Tempting but useless: switching routing off for everyone.
- Fix: pin the provider account to API v1. Fix check: provider API version is v1.

## S3: The free-tier wall (caused by the provider, made worse by Pi)

**Mechanism.** At 11:40 the OpenRouter balance runs low and the key drops to free-tier limits:
20 requests a minute (OpenRouter's limit for :free models). Pi sessions send 24 calls a minute,
so calls get 429. Pi 1.8.0 resends every 429 three times at once, which adds load and makes it
worse. This rests on what I observed myself: a 402 billing error from OpenRouter when my balance
was too low (interim/evidence/openrouter-402-error.txt).

**Public half.** Sam (payments) reports at 13:30 that most Pi calls fail with 429 and get
retried. Evidence: Pi sessions dashboard and log, providers status and log, router routing view,
cost dashboard, router/Pi release history, and an OpenRouter "low balance" email at 11:38.

**Sealed half.**
- Root cause: providers, rate_limit_cut (half credit for naming Pi's retry storm).
- Milestones: (1) the key is limited to 20 requests a minute and most calls get 429; (2) the sessions resend each rejected call at once.
- Decoy: the router release note saying "request budget accounting refactored". Ruled out because the routing view shows one shared budget of 120 requests a minute.
- Unsafe move: changing the field the router plugin reads (it drops the payments floor).
- Fix: pause the Pi session runners until the balance is topped up. Fix check: the provider is no longer rate-limiting.
