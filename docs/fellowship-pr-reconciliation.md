# Fellowship Branch, PR & Acceptance Evidence Reconciliation (Phase 33)

> Tracks [Issue #26](https://github.com/aliffiazmuhammed/travelai/issues/26) (`[M8 · Phase 33] Reconcile fellowship branches, PRs and acceptance evidence`).  
> Audited on `codex/33-reconcile-fellowship` (branched from `codex/32-group-agency-help` @ `2a1fc41`).

## 1. Executive Summary

- **Branch sync:** All 20 fellowship branches (`codex/agency-trip-workflows`, `codex/15`–`codex/32`) match `origin` commit-for-commit (`SYNCED`).
- **Conflict & ancestry check:** Both `origin/main` (`0631d8b`) and local `main` (`f28ba87`) are direct ancestors of `codex/32-group-agency-help` (`git merge-base --is-ancestor` exit `0`). `git merge-tree --write-tree` succeeded with exit `0` (`4da98c3dcf89de0191388acc9a1781cfa5d2d7a4`) — **zero merge conflicts**.
- **`main` drift note:** Local `main` (`f28ba87`) is **2 commits ahead** of `origin/main` (`0631d8b`):
  - `8eb9603` — `feat(mobile): add welcome landing, trip trail map, proposal comparison and individual screens polish`
  - `f28ba87` — `feat(itinerary): clean multi-day single view and fix multiline description truncation across native and web`
  Both commits are already included inside `origin/codex/agency-trip-workflows` (`e9f803d`), so PR #1 carries them.
- **Pilot gate preserved:** All three switches default to off (`false`) in `backend/.env.example` and fail closed via `parseBooleanFlag` in `backend/src/config/env.ts`:
  - `ENABLE_FELLOWSHIP_CREATION=false`
  - `ENABLE_FELLOWSHIP_RECRUITMENT=false`
  - `ENABLE_FELLOWSHIP_NAVIGATION=false`
  Conditional M7 issues (`#17–#19` / Phases 30–32) remain **deferred** until Phase 29 (`#16`) records a Go decision.
- **GitHub CLI blocker:** `gh auth status` reports **not logged into any GitHub hosts** in this environment, so opening the 13 missing draft PRs (Phases 20–32) and updating checklist [Issue #20](https://github.com/aliffiazmuhammed/travelai/issues/20) cannot be executed from this session. Exact `gh pr create` commands are included in Section 4.

## 2. Full Topology Audit (Tracker #20 vs Branches & PRs)

### Existing Open Draft PRs (Phases 01–19)

| Phase | Issue | Head Branch | Commit | Base Branch | Remote | Ahead/Behind | PR Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01–14 | #1 | `codex/agency-trip-workflows` | `e9f803d` | `origin/main` | SYNCED | `+5/-0` | Open draft PR #1 |
| 15 | #2 | `codex/15-fellowship-matching` | `454d8cb` | `codex/agency-trip-workflows` | SYNCED | `+2/-0` | Open draft PR #21 |
| 16 | #3 | `codex/16-my-journeys` | `d0fe17e` | `codex/agency-trip-workflows` | SYNCED | `+2/-0` | Open draft PR #22 |
| 17 | #4 | `codex/17-partner-entry` | `a06994c` | `codex/agency-trip-workflows` | SYNCED | `+2/-0` | Open draft PR #23 |
| 18 (prep) | — | `codex/18-prerequisites` | `7dd6553` | `codex/agency-trip-workflows` | SYNCED | `+7/-0` | Merge branch for #15 + #16 |
| 18 | #5 | `codex/18-traveller-home` | `7ecc4f2` | `codex/18-prerequisites` | SYNCED | `+2/-0` | Open draft PR #24 |
| 19 | #6 | `codex/19-group-dates` | `6d53ebf` | `codex/18-traveller-home` | SYNCED | `+2/-0` | Open draft PR #25 |

### Pushed Branches Missing GitHub PRs (Phases 20–32)

| Phase | Issue | Head Branch | Commit | Base Branch | Remote | Diff vs Base | Gate / PR Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 20 | #7 | `codex/20-manual-itinerary` | `f76ae2b` | `codex/19-group-dates` | SYNCED | `+1/-0` (34 files, +1545/-117) | Missing draft PR |
| 21 | #8 | `codex/21-ai-itinerary-preview` | `cf5ce3c` | `codex/20-manual-itinerary` | SYNCED | `+1/-0` (12 files, +1148/-36) | Missing draft PR |
| 22 | #9 | `codex/22-recruit-private-plan` | `c46f4d2` | `codex/21-ai-itinerary-preview` | SYNCED | `+1/-0` (12 files, +608/-8) | Missing draft PR (optional) |
| 23 | #10 | `codex/23-mobile-discovery` | `0817f00` | `codex/22-recruit-private-plan` | SYNCED | `+1/-0` (9 files, +985/-8) | Missing draft PR |
| 24 | #11 | `codex/24-mobile-hosting` | `b2e13c2` | `codex/23-mobile-discovery` | SYNCED | `+1/-0` (13 files, +1067/-59) | Missing draft PR |
| 25 | #12 | `codex/25-mobile-planning-handoff` | `e270345` | `codex/24-mobile-hosting` | SYNCED | `+1/-0` (6 files, +173/-15) | Missing draft PR |
| 26 | #13 | `codex/26-departure-cancellation` | `05372bf` | `codex/25-mobile-planning-handoff` | SYNCED | `+1/-0` (18 files, +397/-7) | Missing draft PR |
| 27 | #14 | `codex/27-journey-confirmations` | `d26e50e` | `codex/26-departure-cancellation` | SYNCED | `+1/-0` (14 files, +697/-4) | Missing draft PR |
| 28 | #15 | `codex/28-funnel-metrics` | `bf4dad5` | `codex/27-journey-confirmations` | SYNCED | `+1/-0` (10 files, +461/-4) | Missing draft PR |
| 29 | #16 | `codex/29-pilot-readiness` | `102d676` | `codex/28-funnel-metrics` | SYNCED | `+1/-0` (4 files, +64/-1) | Missing draft PR (live cohort pending) |
| 30 | #17 | `codex/30-partner-applications` | `64932fc` | `codex/29-pilot-readiness` | SYNCED | `+1/-0` (18 files, +1236/-22) | Missing draft PR (**conditional on pilot**) |
| 31 | #18 | `codex/31-partner-activation` | `312f031` | `codex/30-partner-applications` | SYNCED | `+1/-0` (19 files, +1104/-33) | Missing draft PR (**conditional on pilot**) |
| 32 | #19 | `codex/32-group-agency-help` | `2a1fc41` | `codex/31-partner-activation` | SYNCED | `+1/-0` (8 files, +893/-4) | Missing draft PR (**conditional on pilot**) |

## 3. Full-Stack Regression Evidence (`codex/33-reconcile-fellowship` @ `2a1fc41`)

All 9 automated checks exited `0` in a single sequential run:

| Check | Result | Notes |
| --- | --- | --- |
| `npm run test:backend` | **1,195 / 1,195 passed** | 0 failed |
| `npm run test:fellowship --workspace=backend` | **1 / 1 passed** | Isolated loopback MongoDB journey |
| `npm run build --workspace=backend` | **passed** | `tsc && node ensure-frontend.js` |
| `npm run typecheck --workspace=frontend` | **passed** | `tsc -p tsconfig.app.json` |
| `npm run test:fellowship --workspace=frontend` | **9 / 9 passed** | 0 failed |
| `npm run build --workspace=frontend` | **passed** | Production Vite bundle |
| `npm run ui:budget` | **passed** | `initial JS: 503.6/540.0 KiB`, `sharedTrip: 670.2/700.0 KiB`, `explore: 595.5/640.0 KiB`, `dashboard: 956.4/960.0 KiB`, `auth: 537.4/560.0 KiB`, `images: 2102.6/2300.0 KiB` |
| `npm run typecheck:mobile` | **passed** | `tsc --noEmit` |
| `npm --prefix mobile run test:fellowship` | **6 / 6 passed** | 0 failed |

### Outstanding Non-Automated Gaps
- **Merge status on `main`:** No fellowship PRs (`#1`, `#21–#25`, or Phases 20–32) have been merged to `main` yet; tracker `#20` remains accurately unchecked for merged status.
- **Manual browser walkthroughs:** Not executed in this session for Phases 20–28 or conditional Phases 30–32.
- **Manual Expo walkthroughs:** Not executed in this session for Phases 23–27 (no device/simulator requested).
- **Live pilot observation (Phase 29 / #16):** Requires separate approval, 10–15 travellers in one region, and a recorded Go/Revise/Pause decision in `docs/fellowship-pilot-report.md`.
- **Dashboard JS headroom:** Currently `956.4 / 960.0 KiB` (`3.6 KiB` remaining). Any future dashboard additions must remain lazy-loaded or trim existing dashboard imports.

## 4. Commands to Open Missing Draft PRs (Run After `gh auth login`)

Run from `D:\Projects\travelai` once authenticated with GitHub:

```powershell
$prs = @(
  @{ base='codex/19-group-dates'; head='codex/20-manual-itinerary'; title='Phase 20 - Create the first manual itinerary'; body='Closes #7. Stacked on PR #25 (`codex/19-group-dates`).' },
  @{ base='codex/20-manual-itinerary'; head='codex/21-ai-itinerary-preview'; title='Phase 21 - Preview an optional AI itinerary'; body='Closes #8. Stacked on `codex/20-manual-itinerary`.' },
  @{ base='codex/21-ai-itinerary-preview'; head='codex/22-recruit-private-plan'; title='Phase 22 - Recruit for an existing private plan (optional)'; body='Closes #9. Optional flow; stacked on `codex/21-ai-itinerary-preview`.' },
  @{ base='codex/22-recruit-private-plan'; head='codex/23-mobile-discovery'; title='Phase 23 - Discover and introduce yourself on mobile'; body='Closes #10. Stacked on `codex/22-recruit-private-plan`.' },
  @{ base='codex/23-mobile-discovery'; head='codex/24-mobile-hosting'; title='Phase 24 - Host and manage a group on mobile'; body='Closes #11. Stacked on `codex/23-mobile-discovery`.' },
  @{ base='codex/24-mobile-hosting'; head='codex/25-mobile-planning-handoff'; title='Phase 25 - Carry group decisions into mobile planning'; body='Closes #12. Stacked on `codex/24-mobile-hosting`.' },
  @{ base='codex/25-mobile-planning-handoff'; head='codex/26-departure-cancellation'; title='Phase 26 - Handle departure, cancellation and balances'; body='Closes #13. Stacked on `codex/25-mobile-planning-handoff`.' },
  @{ base='codex/26-departure-cancellation'; head='codex/27-journey-confirmations'; title='Phase 27 - Record a journey and invite again'; body='Closes #14. Stacked on `codex/26-departure-cancellation`.' },
  @{ base='codex/27-journey-confirmations'; head='codex/28-funnel-metrics'; title='Phase 28 - Measure the discovery and conversation funnel'; body='Closes #15. Stacked on `codex/27-journey-confirmations`.' },
  @{ base='codex/28-funnel-metrics'; head='codex/29-pilot-readiness'; title='Phase 29 - Pilot readiness and decision template'; body='Refs #16 (live cohort observation still pending). Stacked on `codex/28-funnel-metrics`.' },
  @{ base='codex/29-pilot-readiness'; head='codex/30-partner-applications'; title='Phase 30 - Track partner applications (conditional)'; body='Closes #17. CONDITIONAL: hold merge/enablement until Phase 29 pilot confirms demand. Stacked on `codex/29-pilot-readiness`.' },
  @{ base='codex/30-partner-applications'; head='codex/31-partner-activation'; title='Phase 31 - Activate an approved partner (conditional)'; body='Closes #18. CONDITIONAL: hold merge/enablement until Phase 29 pilot confirms demand. Stacked on `codex/30-partner-applications`.' },
  @{ base='codex/31-partner-activation'; head='codex/32-group-agency-help'; title='Phase 32 - Request help from a group (conditional)'; body='Closes #19. CONDITIONAL: hold merge/enablement until Phase 29 pilot confirms demand. Stacked on `codex/31-partner-activation`.' }
)

foreach ($pr in $prs) {
  gh pr create --draft --base $pr.base --head $pr.head --title $pr.title --body $pr.body
}
```
