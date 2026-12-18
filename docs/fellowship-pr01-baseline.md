# M0 · PR 01 compatibility baseline

17 December 2026 · [Implementation checklist](fellowship-pr-plan.md) · Characterization only

## What is exercised

[Fixtures](../backend/scripts/fellowshipFixtures.ts) create fresh unsaved Mongoose documents and distinct host, applicant, outsider and agency IDs on each call. The applicant is a commenter only on the shared trip. The agency owns a separate tenant trip. These are membership fixtures, not authenticated sessions. No database writes, real invitations or AI calls are required.

[Regression tests](../backend/src/services/gallery/fellowshipBaseline.test.ts) exercise validation, role lookup, member sanitization, public projections and the actual web and mobile normalization helpers. Existing gallery and collaboration tests cover the underlying service guards. These checks do not prove a full authenticated database round trip.

## Existing read contracts

| Surface | Current behaviour to preserve |
|---|---|
| Personal list | `getUserTrips` in backend/src/controllers/itinerary.controller.ts selects title, status, version, edit state, revision, dates, timestamps, members, workspace and tenant reference. Nested details are limited to trip_title, duration_days, budget_per_person, group_type and season. The response is an array with caller role and, when available, pendingJoinRequests on personal owner rows. Missing days on a list row do **not** identify an unplanned journey. |
| Member detail | `getTripById` uses trip context, then `sanitizeTripFor` and role, optionally agencyRole. Versions are omitted. Non-owners also lose shareId, isPublic and generationMeta. Enforce membership before sanitization because a null role is not an access denial in the sanitizer. |
| Unlisted link | `collab/publicTrip.ts` checks share ID, isPublic, deletion and applicable tenant status. The projection contains _id, title, status, tripDetails, customRoutes and createdAt. It removes budget fields but still exposes the plan. Never place a private invitation note inside tripDetails. |
| Published gallery | `gallery/explore.ts` requires public visibility, publication timestamp, personal scope and no deletion or moderation hide. Live includes undated trips. `gallery/projection.ts` emits card identity, title, destination, summary, tags, dates, durationDays, season, groupType, publisher and publishedAt. Detail adds itinerary and customRoutes. The tests pin exact projection keys. |

## Draft compatibility findings

| Consumer | Evidence | PR 02 action |
|---|---|---|
| Trip schema | Executed probe. Omitting tripDetails fails required validation. A title-only object validates. | Keep a non-empty representation and test persistence. Do not infer readiness from a truthy object. |
| Web dashboard and initial detail | Dashboard.tsx passes selectedTrip.tripDetails into ItineraryDisplay. The tested withItineraryDefaults helper returns an empty array but invents duration 1 and budget 0 for a title-only input. | Give unplanned trips an explicit empty state and leave duration and cost unknown. |
| Web refresh and recovery | Source review of ItineraryDisplay.tsx at lines 531, 907 and 939 found direct assignments from raw day_by_day_itinerary. Missing days can put undefined into state before length and map reads. The first-day control at line 1045 is agency-specific. | Guard these transitions, test remote refresh and conflict recovery, and keep personal drafts usable. |
| Exports | ShareExportModal.tsx formats numeric budgets and maps highlights and days. pdfExport.ts iterates days. Raw partial details violate those assumptions. Normalized input may instead create a misleading export. | Gate plan-only exports until a plan exists. These are source risks, not reproduced crashes. |
| Mobile private views | Executed tripTitle and toGalleryDays return the title and an empty array. Source review of my-trip/[id].tsx, its map and discussion, and edit-trip/[id].tsx found optional access or empty arrays. Missing duration may display as zero days. | Test reload, editing and empty-state wording on a native device before release. |
| Gallery clients | GalleryTrip.tsx and mobile trip/[id].tsx expect a projected itinerary with an array. A raw draft is not that contract. | Keep raw drafts outside these endpoints. Test with an independent invitation projection. |

## Writes that can change the outcome

1. **Invites.** backend/src/services/collab/invites.ts → redeemInvite reserves usage on the invite and applies membership and a hashed replay guard in one Trip update. It checks the global cap. Enforce future capacity on this path too.
2. **Approval.** backend/src/services/gallery/joinRequests.ts → approveJoinRequest claims a pending row, conditionally pushes a commenter under the global cap and compensates if the push fails. This is separate from invite redemption. Exercise both paths against the last place before opening recruitment.
3. **Generation.** backend/src/controllers/itinerary.controller.ts → generateItinerary and generateItineraryStream each construct a new Trip. saveTripItinerary instead sanitizes media, snapshots changes, increments version and saves the existing document. A fellowship must preview generated content before applying it to its existing ID. Preserve membership and chat.

## Verification record

- Four focused tests passed, including after moving the fixtures into a reusable script. Both client typechecks passed. The existing compiled frontend and Expo web each rendered Trail weekend, one day and the Trail heading without exposing budget or member controls. Native Android and iOS were not exercised.
- Full backend run in the sandbox recorded 1,139 passes and 16 failures out of 1,155. A targeted rerun outside the sandbox of the five affected suites plus the new baseline recorded 62 passes and three failures out of 65. The loopback-dependent backup and PDF cases passed on rerun. This was not a second complete suite run.
- Three existing assertions remain red. The personal enquiry route list includes an additional POST /:id/trip-access/accept in realmCoverage.test.ts. The proposal summary adds acceptancePending in proposalSummary.test.ts. routerCoverage.test.ts detects a direct trip lookup in collab.controller.ts. Investigate the access boundary before updating those expectations. The baseline does not modify these modules or relax their checks.
- Mobile lint returned one error and six warnings. The conditional hook is in the public gallery detail screen, distinct from the shared-link walkthrough.

## Reproduce locally

Run from the repository root with dependencies installed. The focused suite uses only pure client helpers and unsaved backend models.

| Command | Expected observation |
|---|---|
| From backend/ run `../node_modules/.bin/tsx --test src/services/gallery/fellowshipBaseline.test.ts` | Four passing characterizations. In PR 02 update the draft expectations alongside intentional behaviour changes. |
| `npm run test:backend` | Existing backend suite including the four new cases. |
| `npm run typecheck --workspace=frontend` and `npm run typecheck:mobile` | Both exit successfully. |
| `npm --prefix mobile run lint` | Existing conditional useState at mobile/src/app/(app)/trip/[id].tsx:393 and six warnings. No mobile source changed here. |

For the shared-link walkthrough, use a frontend build with a relative API URL. Build with `npm run build --workspace=frontend` if needed. From backend/ run `../node_modules/.bin/tsx scripts/previewFellowshipBaseline.ts`. Open `http://127.0.0.1:5058/shared/fixture-link`. The fixture server only implements the synthetic shared-trip endpoint. Other API requests intentionally return 404.

For Expo web, set `EXPO_PUBLIC_API_URL=http://127.0.0.1:5058/api` and run `npm --prefix mobile run start -- --web --localhost --port 8085`. Open `http://localhost:8085/shared/fixture-link`. Expect Trail weekend and one Trail day without a budget, roster or chat. Stop both previews after checking.

Rollback consists of removing the test registration, fixtures, preview script and baseline test. No production schema, routes or stored records changed.
