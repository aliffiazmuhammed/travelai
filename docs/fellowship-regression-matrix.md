# Multi-User Fellowship Regression Matrix (Phase 39 / Issue #32)

> Tracks [Issue #32](https://github.com/aliffiazmuhammed/travelai/issues/32) (`[M8 · Phase 39] Automate multi-user fellowship regression tests`).  
> Automated unit + isolated MongoDB regression checks run on `codex/39-multiuser-regression-tests`. Playwright is a frontend dev dependency, but no multi-user browser E2E suite exists yet (see §4).

## 1. Automated Suites Currently Running

| Suite | Command | Scope |
| --- | --- | --- |
| Backend unit + M8 regression | `npm run test:backend` | Includes `fellowshipRegression.test.ts`, `applicationTracking.test.ts`, `activation.test.ts`, `tripLifecycle.test.ts`, `fellowshipRanking.test.ts`, `groupHelp.test.ts`, `routerCoverage.test.ts`, `realmCoverage.test.ts` (runs in CI without MongoDB) |
| Isolated MongoDB multi-user journey | `npm run test:fellowship --workspace=backend` | Separate HTTP sessions for **host**, **applicant**, and **outsider**: discovery, ranking, empty alternatives, introductions, approval, private chat, blocking, cancellation, journey confirmation, repeat idea, and metric payload sanitization |
| Frontend fellowship unit tests | `npm run test:fellowship --workspace=frontend` | Draft prefill, resume isolation, manual/AI plan payloads |
| Frontend typecheck, build & budgets | `npm run typecheck --workspace=frontend`, `build`, `ui:budget` | Type safety & bundle ceiling (`dashboard JS <= 960 KiB`) |
| Frontend traveller route check | `npm run ui:travellers --workspace=frontend` (after `build`) | Playwright, one signed-in browser with mocked API responses: each traveller route renders a heading without page errors and without horizontal overflow at 320, 390, 768, 1024 and 1360 px, with axe checks at 320 and 1360 px, plus a fresh-account publish flow. Runs in CI (`verify` job), uploading a trace and screenshot on failure |
| Mobile typecheck & unit tests | `npm run typecheck:mobile`, `npm --prefix mobile run test:fellowship` | Query pairing, receipts, credential-free handoff URLs, agreed-date labels, UTC trip days |

## 2. Flag-On / Flag-Off Safety & Rollback Rehearsal

- **Flags default on.** `parseFellowshipFlag` in `backend/src/config/features.ts` treats an unset `ENABLE_FELLOWSHIP_CREATION`, `ENABLE_FELLOWSHIP_RECRUITMENT` or `ENABLE_FELLOWSHIP_NAVIGATION` as true. Only an explicit non-truthy value (for example `false`) turns one off.
- With flags explicitly off, discovery returns `404`, creation returns `404`, and nav remains unchanged — while existing trips, private plans, and agency workspaces stay untouched.
- **Rollback steps:**
  1. Set all three `ENABLE_FELLOWSHIP_*` flags to `false` and restart the backend.
  2. Confirm `/api/fellowships/config` returns `{ enabled: false, recruitment: false, navigation: false }`.
  3. Revert the top branch commit if rolling back schema/route changes; all Phase 20–39 fields are additive and optional so existing documents remain valid.

## 3. Isolated Test Data

- `backend/scripts/fellowshipJourney.test.ts` spins up an isolated loopback MongoDB instance / temp directory and tears down all test records automatically after exit.
- No production or staging database credentials are used by any automated test.

## 4. Pending Browser E2E Follow-Up (Playwright)

Playwright (`playwright` in `frontend/package.json` devDependencies) currently drives only the single-user, mocked-API `ui:travellers` check. Before live pilot rollout (`#16`), add a Playwright suite with separate browser contexts for host, applicant, and outsider across desktop and mobile viewports (flags on and off) in `.github/workflows/ci.yml`.
