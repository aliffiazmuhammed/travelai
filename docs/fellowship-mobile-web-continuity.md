# Mobile & Web Continuity Verification (Phase 38 / Issue #31)

> Tracks [Issue #31](https://github.com/aliffiazmuhammed/travelai/issues/31) (`[M8 · Phase 38] Verify mobile and web continuity across the journey`).  
> Automated unit and typecheck verification completed on `codex/38-mobile-web-continuity`. **Physical iOS/Android device testing was not executed in this session.**

## 1. Parity Matrix (Native Mobile vs Authenticated Web Handoff)

| Journey Step | Mobile App | Web App | Continuity Mechanism |
| --- | --- | --- | --- |
| Discover & filter fellowships | Native (`FellowshipDiscoverSection`, `fellowship/[id].tsx`) | Native (`/fellowships`, `/fellowships/:id`) | Shared `GET /api/fellowships` ranking & eligibility |
| Send / withdraw introduction | Native | Native | Same `TripJoinRequest` API with server-side dedupe |
| Host queue (approve/decline/block) | Native (`FellowshipGroupCard`) | Native (`IntroductionQueue`) | Same atomic membership & `recruitmentClosed` state |
| Encrypted group chat & key sync | Native (`chat/[id].tsx`, `useDiscussionCrypto`) | Native (`/fellowships/:id/chat`) | Shared E2EE envelope API + key backup |
| Agreed date label display | Native (`formatAgreedDateLabel`) | Native (`TripHeader`) | `confirmedDatePolls` + `startDate`/`endDate` |
| **Encrypted date-poll voting & confirmation** | **Web handoff** | Native (`/fellowships/:id/chat`) | Credential-free URL via `buildFellowshipWebUrl(origin, id, 'chat')` |
| **First-time manual / AI itinerary creation** | **Web handoff** | Native (`/fellowships/:id/plan`) | Credential-free URL via `buildFellowshipWebUrl(origin, id, 'plan')` |
| Itinerary viewing, departure day & edits | Native (`my-trip/[id].tsx`, `edit-trip/[id].tsx`) | Native (`Dashboard.tsx`) | Foreground `AppState` refresh + `baseRev` `409` handling |
| Journey confirmation & memories | Native (`JourneyConfirmationSection.tsx`) | Native (`JourneyConfirmationCard.tsx`) | Shared unique `(tripId, userId)` `JourneyConfirmation` |

## 2. Handoff Link Security Contract

`buildFellowshipWebUrl` (`mobile/src/lib/webHandoff.ts`) enforces:
- Strict 24-hex ObjectId validation on `tripId`.
- `http:` / `https:` protocol allowlist only.
- Rejects URLs containing embedded `username`/`password`, query parameters (`?`), or fragments (`#`).
- Outputs only `<origin><basePath>/fellowships/<tripId>/<plan|chat>` with zero tokens or credentials.

## 3. Stale Revisions, Retries & Offline Recovery

- **Stale revisions (`409`):** Server enforces `baseRev` atomically on `confirmDates`, `cancelTrip`, `applyManualPlan`, and `reviseIdea`. Mobile `my-trip/[id].tsx` refetches on foreground (`AppState === 'active'`), and `edit-trip/[id].tsx` surfaces `409` conflicts instead of overwriting.
- **Duplicate requests:** `saveNewIdea` uses owner-scoped SHA-256 retry IDs; `applyManualPlan` tracks `manualPlanAttempt`; `TripJoinRequest` enforces unique pending rows; `JourneyConfirmation` enforces unique `(tripId, userId)`.
- **Offline / reconnect:** Both clients disable silent mutation retries and display recoverable inline retry actions.

## 4. Physical Device Execution Log (Pending)

| Scenario | Platform / Build | Status | Notes |
| --- | --- | --- | --- |
| Web host + mobile applicant (discover → apply → approve → chat → agree dates → handoff) | iOS / Android | **Pending** | No physical device attached in this session |
| Mobile host + web applicant (create idea → review queue → chat → plan handoff → departure) | iOS / Android | **Pending** | No physical device attached in this session |
| Offline toggle during chat/refresh + reconnect sync | iOS / Android | **Pending** | Verify both accounts converge on same membership & dates |
| Deep link cold-start (`/fellowships/:id/plan`, `/fellowships/:id/chat`) | iOS / Android | **Pending** | Verify authenticated redirect with no credentials in URL |
