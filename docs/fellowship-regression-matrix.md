# Multi-User Fellowship Regression Matrix (Phase 39 / Issue #32)

> Tracks [Issue #32](https://github.com/aliffiazmuhammed/travelai/issues/32) (`[M8 · Phase 39] Automate multi-user fellowship regression tests`).  
> Automated unit + isolated MongoDB regression checks run on `codex/39-multiuser-regression-tests`. **Playwright browser E2E is not installed in this repository yet** and is noted honestly below.

## 1. Automated Suites Currently Running

| Suite | Command | Scope |
| --- | --- | --- |
| Backend unit + M8 regression | `npm run test:backend` | Includes `fellowshipRegression.test.ts`, `applicationTracking.test.ts`, `activation.test.ts`, `tripLifecycle.test.ts`, `fellowshipRanking.test.ts`, `groupHelp.test.ts`, `routerCoverage.test.ts`, `realmCoverage.test.ts` (runs in CI without MongoDB) |
| Isolated MongoDB multi-user journey | `npm run test:fellowship --workspace=backend` | Separate HTTP sessions for **host**, **applicant**, and **outsider**: discovery, ranking, empty alternatives, introductions, approval, private chat, blocking, cancellation, journey confirmation, repeat idea, and metric payload sanitization |
| Frontend fellowship unit tests | `npm run test:fellowship --workspace=frontend` | Draft prefill, resume isolation, manual/AI plan payloads |
| Frontend typecheck, build & budgets | `npm run typecheck --workspace=frontend`, `build`, `ui:budget` | Type safety & bundle ceiling (`dashboard JS <= 960 KiB`) |
| Mobile typecheck & unit tests | `npm run typecheck:mobile`, `npm --prefix mobile run test:fellowship` | Query pairing, receipts, credential-free handoff URLs, agreed-date labels, UTC trip days |

## 2. Flag-On / Flag-Off Safety & Rollback Rehearsal

- **Flags default off** (`ENABLE_FELLOWSHIP_CREATION=false`, `ENABLE_FELLOWSHIP_RECRUITMENT=false`, `ENABLE_FELLOWSHIP_NAVIGATION=false`).
- With flags off, discovery returns `404`, creation returns `404`, and nav remains unchanged — while existing trips, private plans, and agency workspaces stay untouched.
- **Rollback steps:**
  1. Set all three `ENABLE_FELLOWSHIP_*` flags to `false` and restart the backend.
  2. Confirm `/api/fellowships/config` returns `{ enabled: false, recruitment: false, navigation: false }`.
  3. Revert the top branch commit if rolling back schema/route changes; all Phase 20–39 fields are additive and optional so existing documents remain valid.

## 3. Isolated Test Data

- `backend/scripts/fellowshipJourney.test.ts` spins up an isolated loopback MongoDB instance / temp directory and tears down all test records automatically after exit.
- No production or staging database credentials are used by any automated test.

## 4. Pending Browser E2E Follow-Up (Playwright)

Playwright is not currently in `package.json` dependencies. Before live pilot rollout (`#16`), add Playwright with separate browser contexts for host, applicant, and outsider across desktop and mobile viewports (flags on and off) in `.github/workflows/ci.yml`.
