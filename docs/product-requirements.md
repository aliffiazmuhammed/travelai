# waytowalk product requirements

**Decision baseline through Phase 54 · First release target — a regional traveller pilot**

[Implementation checklist](fellowship-pr-plan.md) · [Design system](design-system.md) · [Release runbook](fellowship-release.md) · [Pilot record](fellowship-pilot-report.md)

## Why this exists

“I want to go walking in the hills next month. My friends are busy. Who would enjoy the same pace, and how do we decide whether to go together?”

A destination and a free weekend are often enough to begin. Asking someone to finish an itinerary before meeting companions makes the organiser do the work alone. A public group link makes it hard to decide whom to trust. waytowalk lets travellers share a rough idea, introduce themselves privately and make the first real decision together.

**Vision** — Someone who arrived alone can leave with a small group they would choose to travel with again. A fellowship is the people gathering around one journey. A travel partner is a fellow traveller. The host starts the invitation and manages membership. The group shapes the journey.

**First outcome** — Two previously unconnected travellers have a two-way conversation and agree on a next step. A published invitation alone is insufficient evidence of success.

## Who we serve first

- A solo traveller with limited dates, a budget and uncertainty about group fit wants to see enough to introduce themselves safely.
- A prospective host with a rough idea wants compatible company without becoming a tour operator.
- A member wants a say in dates, a reliable plan and a clear record of shared costs.
- A pilot operator needs to handle reports, diagnose stalled introductions and pause recruitment safely.

Start with short journeys in one reachable region. Defer agency onboarding, package sales, bookings, payment custody, an open social feed and automated matching. AI may help draft a plan after people connect. Every essential step must work without it.

## The experience we are building

Asha proposes a slow photography walk with room for three more people. She leaves the exact weekend open. Ravi follows Photography from the homepage, sees her preferred pace and sends a short introduction. Asha accepts. Ravi can now chat and vote, while Asha retains control of the plan. They agree on a weekend, add a meeting point privately and record shared transport costs. Afterwards either can start another invitation. Nobody is enrolled automatically.

### Behaviour and acceptance criteria

| Stage | Required experience | Boundary or recovery |
| --- | --- | --- |
| Arrive | The static homepage explains why to travel together. Interest links open discovery with a preference. | No homepage API reads, live listings or invented activity. A local sign-in hint may change navigation only. |
| Discover | Search by destination alone. Refine by dates, origin, pace and budget with currency. Interests influence ranking. Compare open places and public details. | Keep the roster and private plan out of previews. Explain empty results and allow a broader search or a new invitation. |
| Start | Describe the journey, group and expectations, then review. Save privately or explicitly invite people. An existing private plan can opt into recruitment. | Recover the guest draft after authentication. Never publish on sign-in. If recruitment fails after saving, show the saved state and check status before retrying. |
| Sign in | Direct sign-ups can discover, start, set travel style or skip welcome. Returning travellers reach My journeys. | A valid intended destination takes priority. Preserve filters, fragments and draft state. Reject unsafe return targets. |
| Introduce | Send a private note with deliberately shared preferences. Track or withdraw it. Hosts can approve or decline. | Pending and declined applicants have no member access. Handle full, expired and closed invitations without creating duplicate requests. |
| Form the group | Approval grants commenter access. Members chat and vote on dates. Hosts manage admission and can renew or close invitations. | Editing needs an explicit role. Make history visibility clear before posting. Support report, block, leave and removal. |
| Decide and plan | Close voting and let an owner or editor confirm a voted date. Update the public month. Build a day-by-day plan and return to it from My journeys. | Keep precise arrangements private. Handle stale changes without silently overwriting another member’s work. |
| Travel and finish | Record expenses, review balances and settle manually. Departure closes recruitment. Retain balances on cancellation. Confirm completion and offer a fresh invitation. | Settlement suggestions move no money. Preserve old membership boundaries when travelling again. |

### Screen and data contracts

- **Public** — `/`, `/fellowships` and `/fellowships/:id`. Keep editorial content local. Serve discovery and invitation summaries from a limited public representation. Check authorisation on every protected server operation.
- **Creation** — `/fellowships/new`, `/auth` and `/welcome`. Session drafts are temporary. Persist the journey separately from recruitment. Preserve revision checks and idempotent retries. Never convert existing private data into public invitations during a migration.
- **Member space** — `/dashboard` brings together hosting, joined, private and past journeys, sent introductions and pending reviews. A selected fellowship opens overview, itinerary or expenses. Chat and plan editing have dedicated routes under `/fellowships/:id`. Recheck access on deep links and after removal.
- **Identity** — `/profile#travel-style` separates public visibility from sharing with introductions. Explain effects on pending requests. Settings cover sign-in, chat recovery, blocks and deletion requests. New member chat uses end-to-end encryption. Later members with the key may read earlier messages. Do not promise that removing access erases copies already seen.
- **Continuity** — Preserve existing journey IDs and web handoffs from mobile. Any future schema change needs compatibility tests with old private journeys, a backfill plan where applicable and rollback instructions.

## Delivery status

| Evidence | What exists | What remains uncertain |
| --- | --- | --- |
| [Implementation record](fellowship-pr-plan.md) and [reconciliation](fellowship-pr-reconciliation.md) | Discovery, recruitment, introductions, membership controls, conversations, voting, planning, expenses and lifecycle support. Earlier stabilisation work covers permissions and recovery. | Real group behaviour, operational readiness and deployed configuration. |
| [Mobile continuity](fellowship-mobile-web-continuity.md) | Native flows and browser handoffs for selected tasks. | Physical device testing and return paths across authentication. Full native parity is outside the first release. |
| Traveller refinements through Phase 54 | Static homepage, simplified personal navigation, illustrated empty states, welcome and return flows, responsive and accessibility checks. Personal agency entry points are paused. Legacy code remains. | Mocked browser checks cannot prove multi-account access, delivery or production reliability. |
| [Metrics](fellowship-metrics.md) and [pilot rehearsal](fellowship-pilot-report.md) | Funnel events and a pilot procedure exist. | No verified first-market cohort outcome is recorded here. |

## What must happen before release

These are proposed sign-off responsibilities. Assign named owners, a region and dates before inviting people. Record evidence against the build, environment and date in the pilot record.

### P0 — Before inviting the first cohort

- [ ] **Engineering and design · Phase 55** — Run [workflow regression](fellowship-regression-matrix.md) against a real test backend with host, newcomer and outsider accounts. Compare mobile and desktop screenshots. Exercise the story above through completion, including refresh and sign-in recovery. Verify decline, withdrawal, simultaneous last-place approvals, stale edits, removal, cancellation and expired links.
- [ ] **Design and QA** — Check keyboard-only operation, screen reader announcements, motion preferences, zoom, slow connections and physical phones. Check that sign-in and mobile handoffs preserve intent. Resolve all blockers to joining or leaving independently.
- [ ] **Safety and support** — Name a report responder and backup. Rehearse reporting, escalation, blocking, removal and deletion. Publish contact details, response expectations, conduct guidance and reviewed privacy terms. Confirm what a reported user can still see.
- [ ] **Operations** — Check deployed `/api/fellowships/config` and creation, recruitment and navigation switches. Use a restricted environment for a closed pilot. Navigation visibility cannot restrict access. Exercise rollback, restore and alerts. Verify existing members retain private access when recruitment pauses.
- [ ] **Product** — Recruit 10–15 consenting travellers around overlapping dates and interests. Confirm at least two real hosts will respond. Verify events against test actions without logging message bodies or personal itineraries. Set the review date and pause criteria.

### P1 — Decide whether to open one region

Observe one complete trip cycle. Interview participants who left as well as those who joined. Record raw counts alongside percentages. The following thresholds are proposals for a pilot decision, with no measured results implied.

| Question | Measure | Proposed signal |
| --- | --- | --- |
| Can people find a relevant group? | Matched searches divided by successful searches, including empty results in the denominator | At least 70%. Review repeated searches separately. |
| Do hosts respond? | Introductions answered within 48 hours divided by submissions old enough to assess | At least 80%. Review withdrawals separately. |
| Do strangers connect? | Approvals where both people send a non-system message within 72 hours divided by approvals aged at least 72 hours | At least 60%. Count once per introduction. |
| Do groups act? | Host and newcomer independently confirm an agreed date or next step in follow-up | At least two distinct groups. Record drop-off reasons manually. |

Use the [event definitions](fellowship-metrics.md) and reconcile denominators with authorised cohort records. Missing data is inconclusive. Small samples guide interviews. Repeat with a second cohort before expanding. Pause immediately for unauthorised disclosure, unresolved serious safety incidents or data loss. Follow the release runbook, preserve private access and retest the fix before reopening.

### P2 — Evolve from evidence

If results are empty, concentrate invitations in fewer dates or locations. If introductions stall, improve host availability and reminders. If conversations stall, test a suggested first question or date poll. If groups travel together, measure repeat invitations and successful reunions with fresh consent. Expand region by region only when hosts and support capacity can keep up. Consider optional professional help only when groups repeatedly request it and the peer journey remains independent.
