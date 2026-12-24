# Fellowship pilot readiness and decision record (Phase 29)

Status: **Engineering ready for internal pilot approval · Public rollout NOT enabled**

> Live invitations, outreach, and public enablement are separate decisions from merging this plan. All three switches (`ENABLE_FELLOWSHIP_CREATION`, `ENABLE_FELLOWSHIP_RECRUITMENT`, `ENABLE_FELLOWSHIP_NAVIGATION`) now **default to enabled**. Explicit environment overrides take precedence. This report records the earlier rehearsal.

## Implemented scope (Phases 01–39)

| Milestone | Scope | Status |
|---|---|---|
| M0 (01–03) | Compatibility baseline, itinerary-free idea drafts, two-person journey | Implemented |
| M1 (04–09) | Drafts, invitation publishing, discovery, introductions, approvals, E2EE chat | Implemented |
| M2 (10–13) | Reports/blocks/moderation, expiry/renewal/closure, leave/remove/deletion safety, rollback rehearsal | Implemented |
| M3 (14–18) | Consent-based travel style, availability/style matching, My journeys, partner entry states, home switch | Implemented |
| M4 (19–22) | Date polls/confirmation, manual itinerary apply, optional AI preview, opt-in private-plan recruitment | Implemented |
| M5 (23–25) | Mobile discovery/introductions, mobile hosting/queue/chat, decisions & credential-free web handoff | Implemented |
| M6 (26–28) | Departure closure, host cancellation notices, balance retention, private confirmations & repeat ideas, privacy-safe funnel metrics | Implemented |
| M7 (30–32, conditional) | Private partner application tracking, single-use activation links, minimal-brief group help requests | Implemented (gated behind pilot demand) |
| M8 (33–39, stabilisation) | Branch/PR reconciliation, separate mailbox proof verification, centralized lifecycle/date guards, compatibility ranking, UX simplification, handoff hardening, cross-phase regression suite | Implemented |

## Latest automated verification (`codex/39-multiuser-regression-tests` @ `4917af5`)

All 9 checks exited `0` (see [fellowship-regression-matrix.md](fellowship-regression-matrix.md) and [fellowship-pr-reconciliation.md](fellowship-pr-reconciliation.md)):

- `npm run test:backend`: **1,207 / 1,207 passed**
- `npm run test:fellowship --workspace=backend`: **1 / 1 passed** (isolated loopback MongoDB host/applicant/outsider journey)
- `npm run build --workspace=backend`: **passed**
- `npm run typecheck --workspace=frontend`: **passed**
- `npm run test:fellowship --workspace=frontend`: **9 / 9 passed**
- `npm run build --workspace=frontend`: **passed**
- `npm run ui:budget`: **passed** (`dashboard JS: 957.8 KiB / 960.0 KiB`)
- `npm run typecheck:mobile`: **passed**
- `npm --prefix mobile run test:fellowship`: **6 / 6 passed**

## Known gaps before wider pilot

1. **Manual browser & Expo walkthroughs pending** for Phases 20–32 and [fellowship-mobile-web-continuity.md](fellowship-mobile-web-continuity.md) (no physical devices attached in automated sessions).
2. **No multi-user browser E2E yet:** Playwright is a frontend dev dependency used only by the single-user `ui:travellers` route check. Host/applicant/outsider regression runs via the isolated MongoDB HTTP test suite and dependency-free CI checks.
3. **Web-only editing surfaces:** Encrypted date-poll confirmation UI and first-time manual/AI itinerary creation remain web-only (mobile provides credential-free handoff links and refreshes on foreground).
4. **Live cohort not yet observed:** No external travellers have been recruited yet; metrics schema is ready with 90-day retention in [fellowship-metrics.md](fellowship-metrics.md).
5. **Conditional partner work (M7 · Phases 30–32):** Implemented and verified on stacked branches, but **do not enable/roll out** until live pilot evidence confirms demand.
6. **GitHub PR & tracker sync pending:** Local branches `codex/20`–`codex/39` are ready; `gh` CLI authentication is required to open draft PRs and update tracker `#20`.

## Pilot observation & decision template (fill in after cohort approval)

- **Target cohort:** One reachable region, 10–15 prospective travellers (mix of hosts and newcomers)
- **Pilot window:** TBD
- **Rollback owner:** TBD

**How to fill in the funnel rows:** run the [pilot funnel report](fellowship-metrics.md#pilot-funnel-report-41) for the pilot window, for example `npm run metrics:fellowship --workspace=backend -- --from=<start> --to=<end>`, or call `GET /api/admin/fellowship-metrics?from=<start>&to=<end>` as a platform admin. It gives matched searches, introductions answered within 48h and two-way conversations within 72h against the PRD targets. "Groups confirming a next step" is not recorded as an event; take it from manual follow-up. No pilot results have been recorded yet.

| Signal | Result | Interpretation |
|---|---|---|
| Useful discovery (`matched` / total excluding outages) | TBD | Low = missing supply (recruit hosts before tuning ranking) |
| Introductions submitted (`introduction_submitted` / viewers) | TBD | Low = clarity/compatibility/trust issue |
| Host responsiveness (median `responseHours`, % pending >48h) | TBD | Slow = reminders / expiry tuning |
| Reciprocal conversation (`reciprocal_conversation` / approved within 72h) | TBD | Low = welcome prompt / first decision friction |
| Confirmed journeys (`JourneyConfirmation` qualified count) | TBD | Low = planning/commitment gap |
| Safety incidents (reports, blocks, cancellations, unresolved cases) | TBD | Any severe unresolved case = pause |

### Safety and support contact

- **Support address:** [alifmgdi@gmail.com](mailto:alifmgdi@gmail.com), shown on `/terms`, `/privacy`, `/guidelines`, the site footer and the report dialog (source: `frontend/src/content/support.ts`). Published expectation: a reply within two working days.
- **Report responder:** TBD — owner to fill
- **Backup responder:** TBD — owner to fill
- [ ] Responder and backup named, and both can read the support inbox and the admin report queue

### Expansion decision
- [ ] **Go** — evidence supports expanding to a second region/cohort
- [ ] **Revise** — address identified supply, conversion, or safety gaps first
- [ ] **Pause** — keep flags disabled and retain existing private groups only

_Decision status: Pending pilot approval and live cohort observation. No automatic wider release._
