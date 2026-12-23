# Fellowship pilot readiness and decision record (Phase 29)

Status: **Engineering ready for internal pilot approval · Public rollout NOT enabled**

> Live invitations, outreach, and public enablement are separate decisions from merging this plan. All three switches (`ENABLE_FELLOWSHIP_CREATION`, `ENABLE_FELLOWSHIP_RECRUITMENT`, `ENABLE_FELLOWSHIP_NAVIGATION`) remain **off by default**.

## Implemented scope (Phases 01–28)

| Milestone | Scope | Status |
|---|---|---|
| M0 (01–03) | Compatibility baseline, itinerary-free idea drafts, two-person journey | Implemented |
| M1 (04–09) | Drafts, invitation publishing, discovery, introductions, approvals, E2EE chat | Implemented |
| M2 (10–13) | Reports/blocks/moderation, expiry/renewal/closure, leave/remove/deletion safety, rollback rehearsal | Implemented |
| M3 (14–18) | Consent-based travel style, availability/style matching, My journeys, partner entry states, home switch | Implemented |
| M4 (19–22) | Date polls/confirmation, manual itinerary apply, optional AI preview, opt-in private-plan recruitment | Implemented |
| M5 (23–25) | Mobile discovery/introductions, mobile hosting/queue/chat, decisions & credential-free web handoff | Implemented |
| M6 (26–28) | Departure closure, host cancellation notices, balance retention, private confirmations & repeat ideas, privacy-safe funnel metrics | Implemented |

## Known gaps before wider pilot

1. **Manual walkthroughs pending** for Phases 20–28 across real browsers (desktop & 390px narrow) and Expo devices (including device-level E2EE key recovery and deep links).
2. **Web-only editing surfaces:** Encrypted date-poll confirmation UI and first-time manual/AI itinerary creation remain web-only (mobile provides credential-free handoff links and refreshes on foreground).
3. **Host ownership transfer:** Disabled during the pilot; hosts close recruitment rather than abandoning an active group.
4. **Live cohort not yet observed:** No external travellers have been recruited yet; metrics schema is ready with 90-day retention in [fellowship-metrics.md](fellowship-metrics.md).
5. **Conditional partner work (M7 · Phases 30–32):** Deferred until pilot evidence shows groups want paid partner help.

## Pilot observation & decision template (fill in after cohort approval)

- **Target cohort:** One reachable region, 10–15 prospective travellers (mix of hosts and newcomers)
- **Pilot window:** TBD
- **Rollback owner:** TBD

| Signal | Result | Interpretation |
|---|---|---|
| Useful discovery (`matched` / total excluding outages) | TBD | Low = missing supply (recruit hosts before tuning ranking) |
| Introductions submitted (`introduction_submitted` / viewers) | TBD | Low = clarity/compatibility/trust issue |
| Host responsiveness (median `responseHours`, % pending >48h) | TBD | Slow = reminders / expiry tuning |
| Reciprocal conversation (`reciprocal_conversation` / approved within 72h) | TBD | Low = welcome prompt / first decision friction |
| Confirmed journeys (`JourneyConfirmation` qualified count) | TBD | Low = planning/commitment gap |
| Safety incidents (reports, blocks, cancellations, unresolved cases) | TBD | Any severe unresolved case = pause |

### Expansion decision
- [ ] **Go** — evidence supports expanding to a second region/cohort
- [ ] **Revise** — address identified supply, conversion, or safety gaps first
- [ ] **Pause** — keep flags disabled and retain existing private groups only

_Decision status: Pending pilot approval and live cohort observation. No automatic wider release._
