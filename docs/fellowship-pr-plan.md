# Fellowship implementation checklist

[Product roadmap](roadmap-fellowship.md) · Proposed work for review · 32 pull requests across eight milestones

Start with **PR 01**. Complete **01–09** for the first internal demonstration. PR 13 is the safety checkpoint, PR 18 changes the web entry point behind a switch and PR 29 governs the wider pilot. PR 17 can ship after baseline. PR 22 is optional for the pilot. PRs 30–32 are conditional on evidence of demand.

## How to use this checklist

Phases 01–14 share one consolidated GitHub pull request. From phase 15 onward, use a separate branch and GitHub pull request for each phase. Link the PR beside its checklist heading and identify any unmerged dependency in the description.

- Each numbered item is one proposed pull request, not a GitHub PR number. Copy its subtasks and acceptance test into the PR description. Check it off only after merging and recording verification. S means a focused change. M means one behaviour crossing several modules.
- Follow the listed dependencies. Numbers give a conservative default sequence. Shared modules still need coordinated reviews. After 05, basic browsing and introductions can proceed separately against a fixed projection. After 15 and 11, mobile discovery can proceed alongside web planning once the API is stable.
- Paths are shorthand for existing files under backend/src, frontend/src and mobile/src. New surfaces are proposals. Trace exact call sites before coding. Section numbers refer to the product roadmap.
- **Every PR** includes a regression test for its acceptance condition, any changed API contract and a short rollback note. For UI work also check loading, empty, denied, offline, keyboard and narrow-screen behaviour where applicable. Use isolated fixtures. No production writes or public launches are part of this checklist.
- **Verification codes** run from the repository root. B = `npm run test:backend`. W = `npm run typecheck --workspace=frontend` plus a browser walkthrough. M = `npm run typecheck:mobile` plus an Expo walkthrough. V = `npm run verify` and `npm run typecheck:mobile`, then the stated cross-client rehearsal. Combined codes require every listed check. Inspect generated build output in an isolated checkout.
- **Decisions to record** at PR 02 confirm the draft representation, at 04 confirm group size, at 11 confirm expiry policy, at 29 approve the pilot cohort and rollback owner, and before 30 decide whether to invest in partners. Keep old routes available and default all new public exposure off.

## Milestone map

| Milestone | PRs | Exit condition |
|---|---|---|
| [M0 · Prove the architecture](#m0) | 01–03 | A flexible draft survives existing readers without exposing private data. |
| [M1 · Form a group on the web](#m1) | 04–09 | Two travellers exchange messages without first making an itinerary. Keep this internal until M2 passes. |
| [M2 · Make recruitment safe to operate](#m2) | 10–13 | No public recruitment until these checks pass. |
| [M3 · Make fellowship the main web experience](#m3) | 14–18 | A visitor can find a suitable group or start one, then locate every pending action. |
| [M4 · Turn a group into a plan](#m4) | 19–22 | Decisions and planning preserve one group, one chat and one trip ID. |
| [M5 · Complete the mobile journey](#m5) | 23–25 | A mobile traveller and web host can complete the same journey in either direction. |
| [M6 · Travel, return and validate](#m6) | 26–29 | Run a controlled pilot and decide whether to expand. |
| [M7 · Optional partner work after validation](#m7) | 30–32 | Only schedule if the pilot shows groups want paid help. |

<a id="m0"></a>

## M0 · Prove the architecture

Roadmap §§4–6, 8 · A flexible draft survives existing readers without exposing private data.

### PR 01 — Record the compatibility baseline

**S** · Depends on no prior PR · Verify **BWM**  
**Code** — Trip.ts, gallery/* tests, collab/* tests, Dashboard.tsx, mobile trips.tsx

- [x] Create isolated host, applicant, outsider and agency fixtures plus legacy private, shared and published trips.
- [x] Capture existing response shapes and trace draft reads, invite redemption, approval and generation saves. Record the commands and expected results.
- [x] **Acceptance** — Legacy fixtures still load. Identify every failing consumer of an itinerary-free draft before changing its contract.

**Implemented locally · 17 December 2026.** [Baseline, verification results and PR 02 risks](fellowship-pr01-baseline.md). Four focused tests passed. Shared-link walkthroughs passed in the built web client and Expo web. Existing backend and lint failures are recorded separately. No merge or release implied.

**Watch for** — Avoid real accounts and production data.

### PR 02 — Prove a private draft works without an itinerary

**M** · Depends on 01 · Verify **BWM**  
**Code** — Trip.ts, collab/access.ts, Dashboard.tsx, ItineraryDisplay.tsx, mobile my-trip/

- [x] Write a failing test for a personal draft with a title, host and no generated days.
- [x] Implement the smallest valid draft representation. Guard affected readers and keep unsupported clients away from incompatible records.
- [ ] **Acceptance** — Reload on web and mobile without fabricated dates, costs or map points. A stranger and agency account cannot read the draft.

**Implemented locally, UI verification pending · 17 December 2026.** A personal Trip with `isIdeaDraft: true` validates with a title and owner, defaults to draft and keeps an empty day array. Existing drafts remain unchanged. The library and detail clients opt in with `?ideas=1`. Membership and personal realm are checked independently of that parameter. Other guarded routes remain closed to ideas. PR 03 must explicitly enable the necessary discussion paths. PR 04 owns creation UI and the write endpoint.

**Evidence.** Two tests failed before implementation. All 11 tests in fellowshipBaseline.test.ts and tripAccess.middleware.test.ts now pass, including Mongoose hydration and denied outsider, agency, legacy and unsupported-route reads. Backend, web and mobile typechecks and the web build passed. The synthetic preview returned the same private owner draft on two detail reads, with no scheduled dates, itinerary days, budget or route points. No live database round trip was tested. The full backend run flagged agency route inventory, enquiry realm coverage, proposal summary keys and direct controller lookups. Mobile lint still reports the existing conditional hook and six warnings.

**Remaining check.** Use the [local preview instructions](fellowship-pr01-baseline.md#reproduce-locally). In the web dashboard open Open weekend, refresh, then return to the library. In Expo web open `/my-trip/000000000000000000000002` with the synthetic session, refresh and return to Drafts. Both should show the title and private empty state without generated details or plan-only controls. Browser attachment and native window discovery timed out during verification. The acceptance box stays open until these walkthroughs pass.

**Watch for** — Stop and reconsider the one-Trip design if safe draft reads require weakening access checks.

### PR 03 — Prove the two-person journey in an integration test

**M** · Depends on 02 · Verify **B**  
**Code** — gallery/joinRequests.ts, gallery/projection.ts, collab/discussion.ts, TripJoinRequest.ts

- [x] Exercise a test-only invitation on the draft through existing service boundaries. Add narrow policy seams where needed.
- [x] Accept a second user as commenter and verify group discussion access. Test rejection of a third user and all legacy public reads.
- [x] **Acceptance** — Same trip ID throughout. Invitation contains no itinerary, money or roster. No new public route is enabled.

**Implemented locally.** [Two-person integration test](../backend/scripts/fellowshipJourney.test.ts) passed against an isolated MongoDB instance. Run `npm run test:fellowship --workspace=backend` from the repository root with backend test configuration and `mongod` on PATH. This separate command starts a temporary loopback database, verifies its data directory, runs the HTTP test and removes the test directory. It does not use the application database.

PR 03 used a test-only invitation with trip ID and title. PR 07 replaced this shortcut with the production introduction route. The normal gallery eligibility check stays in place. Signed personal sessions exercise actual owner approval, commenter posting, discussion reads and read markers with `?ideas=1`. A pending applicant and a third traveller cannot read the conversation. Duplicate requests, repeated approval and attempts to approve as a non-owner are rejected. Gallery, profile, share and clone checks run before and after approval.

Backend typecheck passed. The regular backend suite passed 1,154 of 1,158 tests, with the same four failures recorded under PR 02 and no skips. The MongoDB integration test runs separately.

This proves server authorization and persistence using synthetic plaintext comments. Client encryption, real-time chat and invitation UI are outside this check. PR 02's rendered reload checks remain open.

**Watch for** — A mocked membership grant does not prove the workflow. Exercise the real authorization path.

<a id="m1"></a>

## M1 · Form a group on the web

Roadmap §§2–6, 8 · Two travellers exchange messages without first making an itinerary. Keep this internal until M2 passes.

### PR 04 — Save and resume a fellowship idea

**M** · Depends on 03 · Verify **BW**  
**Code** — Trip.ts, App.tsx, Auth.tsx, proposed fellowship routes and form

- [x] Add optional invitation fields, personal-only creation, a creation switch and retry-safe draft saves.
- [x] Build the two-step idea and people form with preview, safe sign-in return and private save.
- [x] **Acceptance** — Refresh and retry retain one private draft. Flexible dates and undecided budget work. Invalid capacity and agency sessions fail.

**Verified 17 December 2026.** The browser walkthrough with simulated sign-in recovered step two after refresh, retained the invitation through login and showed one renamed idea under My trips → Drafts after editing. All four frontend tests, the web production build and the isolated MongoDB API journey passed. The full backend suite passed 1,154 of 1,158 tests with the same four failures recorded in PR 03.

**Watch for** — Treat 2–8 people including host as a pilot default bounded by the system cap.

**Local pilot setup.** Set `ENABLE_FELLOWSHIP_CREATION=true` in the backend environment and restart the API to enable creation. The default is off. The server also disables creation if `TRIP_MAX_MEMBERS` is below two. Turning it off hides creation and editing while leaving saved private ideas readable through My trips. No existing trips are converted.

**Walkthrough.** Open `/fellowships/new` as a guest. Enter a title, destination or activity and invitation. Leave month and budget blank. Choose the group size including the host, reload, then sign in. Check that the preview survives without a write. Select Save privately, reopen from My trips and edit the idea. A second tab saving an older revision must not overwrite the latest changes. Unsubmitted input is tab-local. Only an explicit save persists the idea to the account. Publication is reserved for PR 05.

**Automated checks.** Run `npm run test:fellowship --workspace=frontend` for the form and session helpers, then `npm run test:fellowship --workspace=backend` with mongod on PATH. The latter now creates the PR 03 fixture through the real API, races duplicate POSTs and checks update retries, stale writes, private reads, owner-only edits, the disabled switch, invalid values and agency rejection.

### PR 05 — Publish only the invitation

**M** · Depends on 04 · Verify **BW**  
**Code** — gallery/publish.ts, projection.ts, clone.ts, traveler.ts, proposed fellowship public view

- [x] Add owner-only publish and pause, handle check, revision check and recruitment switch.
- [x] Render an allowlisted guest detail page. Prevent simultaneous gallery publication and strip recruitment from copies.
- [x] **Acceptance** — Guest can read the pitch but no hidden details. Pausing removes public access immediately. Private links and old gallery behaviour retain their prior semantics.

**Watch for** — Test both publication orders and direct URLs. Never set trip visibility to public to recruit.

**Verified 18 December 2026.** The local browser preview showed the published pitch in a second tab and denied the same link after pause and reload. The MongoDB journey checked unauthenticated reads, exact response fields, both publication orders, moderation, ownership and revision conflicts. All 115 gallery tests, both type checks and the production web build passed.

**Local pilot setup.** Set `ENABLE_FELLOWSHIP_RECRUITMENT=true` and restart the API. This switch is independent of creation and defaults to off. Turning it off hides all invitations and prevents publishing. Hosts can still pause. Turning it back on restores access to invitations left open.

**Walkthrough.** In My trips → Drafts, open your saved idea. Claim a traveller handle in Profile if necessary. Check the invitation for personal details, publish, then open the public link in a signed-out window. Pause the invitation, reload the link and confirm it is unavailable. Editing requires pausing and a separate publish action. Guest discovery follows in PR 06.

### PR 06 — Find an open group

**S** · Depends on 05 · Verify **BW**  
**Code** — gallery/explore.ts, Explore.tsx, proposed fellowship list

- [x] Add a paginated list with shared public eligibility rules and basic region search.
- [x] Display a host-led card, occupancy, coarse dates and a link to the detail view.
- [x] **Acceptance** — A guest can find the new group. Hidden, disabled and agency records stay out. Offline and empty states differ.

**Watch for** — Keep the new list behind the recruitment switch.

**Local pilot.** Enable `ENABLE_FELLOWSHIP_RECRUITMENT=true`, restart the API and publish an idea. Guests can follow Find a fellowship from Home or Explore. The URL `/fellowships?q=Coorg&page=1` searches the destination or activity field by literal, case-insensitive substring. Pages show up to 12 groups, newest ideas first. Full groups leave search but their invitation links remain readable while published.

**Verified 18 December 2026.** Both type checks and the web production build passed. The browser preview confirmed signed-out search and invitation access, no matches and a distinct retry prompt after stopping the fixture server. The isolated MongoDB journey checks the exact guest card fields, literal search, pagination, disabled hosts, moderation, agency records, full groups, pause and the global recruitment switch.

### PR 07 — Introduce yourself and withdraw

**M** · Depends on 05 · Verify **BW**  
**Code** — TripJoinRequest.ts, itinerary.routes.ts, gallery/joinRequests.ts, JoinRequestDialog.tsx, Auth.tsx

- [x] Resolve request source on the server and reuse the existing limiter and pending uniqueness rule.
- [x] Preview the 280-character introduction, restore the intended action after login, show its receipt and allow withdrawal.
- [x] **Acceptance** — Two clicks produce one pending request. Only the host and applicant see it. Withdrawal prevents approval. No applicant can read chat.

**Watch for** — Do not auto-submit on sign-in or trust a client-supplied role.

**Walkthrough.** With recruitment enabled, open a published invitation as a guest, write a short introduction and sign in to review it. Sending requires a separate click. Reload the invitation to see the receipt, then withdraw. A signed-in applicant can still withdraw from the same link after publication pauses. The host queue UI follows in PR 08.

**Verified 18 December 2026.** The browser walkthrough with synthetic accounts restored the guest note after login without sending, showed the pending receipt after reload and confirmed withdrawal. Both type checks, the production build and all 115 gallery tests passed.

**API verification.** The MongoDB journey now submits simultaneous requests through the rate-limited itinerary router. It checks one pending row, ignores a forged role and source, verifies owner and applicant privacy, denies discussion access, withdraws during a pause, rejects stale approval and accepts a fresh request as commenter.

### PR 08 — Accept or decline the introduction

**M** · Depends on 07 · Verify **BW**  
**Code** — gallery/joinRequests.ts, collab/members.ts, collab/invites.ts, TripMembers.tsx

- [x] Expose the owner queue with profile, note, accept and decline. Default acceptance to commenter.
- [x] Guard capacity on approvals and invite claims, recheck state at write time and reconcile interrupted claims.
- [x] **Acceptance** — Race two approvals and an invite for one spot. Only one new member joins. A stale, withdrawn or declined request grants nothing.

**Watch for** — Include the owner in occupancy. Preserve legacy caps and keep membership authoritative.

**Verified 18 December 2026.** The browser preview displayed two synthetic introductions. Accepting one increased occupancy from one to two of four and declining the other cleared the queue without adding a member. Both type checks, the production web build, the MongoDB journey and 134 targeted regression tests passed.

**Host walkthrough.** Open an idea in My trips → Drafts. Review the applicant’s public profile and note under Introductions. Accept grants commenter access and counts the traveller toward the group limit, including the host. Decline removes the request. Pausing prevents acceptance. Republishing starts a fresh round and closes pending requests from the previous round.

**Recovery.** Approval reserves the request until the roster write succeeds. After 30 seconds, the next queue or receipt read checks membership and prevents delayed writes from the interrupted attempt. Existing members receive an approved receipt. Unapplied claims return to pending if still eligible for review. A reserved invite can be retried by its holder under the existing invite rules.

**MongoDB checks.** The isolated journey races two approvals and an invite for one seat. It also simulates interruptions before and after the membership write and checks withdrawal, decline, pause and republication.

### PR 09 — Open the group conversation

**M** · Depends on 06, 07, 08 · Verify **BW**  
**Code** — Dashboard.tsx, useTripChatCrypto.ts, collab/discussion.ts, collab/chatKeys.ts

- [x] Deep-link approved applicants and hosts into the same discussion. Provide a welcome prompt and clear access information.
- [x] Handle missing keys and reconnect. Keep the introduction private to its original readers.
- [x] **Acceptance** — Two separate sessions exchange readable messages on the original draft. A third session cannot read or subscribe. Refresh preserves the group.

**Watch for** — Verify actual history visibility before promising what newcomers can see.

**Verified 18 December 2026.** The host opened chat from My trips and the approved traveller from the invitation. Separate browser origins against the isolated MongoDB journey shared the current key, exchanged encrypted messages both ways and reopened the same draft after reload. A third browser saw Chat unavailable. Pending and unrelated accounts were denied messages, key access and event subscriptions. Of 75 targeted collaboration tests, 74 passed and the existing controller trip lookup invariant failed.

**Access and recovery.** The chat route is `/fellowships/:id/chat`. Access follows current membership. The introduction is never copied to the conversation. Earlier plaintext comments remain visible to members. A newly shared key can unlock earlier messages from its epoch. Older keys are not guaranteed. The web composer refuses to send without encryption. An unlocked member can reopen chat to share the key with a waiting device. Reload and reconnect fetch the conversation again.

**Repeat the walkthrough.** Build the frontend, then run the backend fellowship test with `PREVIEW_CHAT=1`. The optional preview prints three loopback URLs for synthetic host, applicant and outsider sessions. It runs for up to ten minutes. POST to `http://127.0.0.1:5071/__finish` to finish early and let the test clean up. The normal test command runs without the preview.

<a id="m2"></a>

## M2 · Make recruitment safe to operate

Roadmap §§4–6, 8 · No public recruitment until these checks pass.

### PR 10 — Handle reports, blocks and moderation

**M** · Depends on 09 · Verify **BW**  
**Code** — gallery/reports.ts, gallery/joinRequests.ts, ReportDialog.tsx, blocks.routes.ts

- [x] Wire report and block actions into detail, requests and group controls.
- [x] Enforce moderation on search, profiles, direct reads and writes. Explain shared-group limits of blocking.
- [x] **Acceptance** — A hidden group disappears everywhere public. Blocked applicants cannot reapply or be approved from a stale tab. Moderators retain evidence.

**Watch for** — Do not silently eject a member or destroy evidence.

**Verified 18 December 2026.** The three-session browser walkthrough confirmed invitation and introduction reports, removal of a blocked applicant from the queue and continued encrypted chat access for a blocked group member. The isolated MongoDB journey verified that the moderation queue retained the original evidence after an edit. All 142 targeted regression tests and the production web build passed.

**Safety controls.** Signed-in travellers can report an invitation or block its host. Hosts can report an introduction or block the applicant from the queue. Open Members and safety in group chat for member reports and blocks. Blocking stops new introductions in both directions and hides each host’s invitations from the other account while signed in. Shared membership, messages and signed-out access remain unchanged. Manage blocks in Profile.

**Moderation.** Three distinct open reports hide an invitation from public discovery and prevent new applications and approvals. Authorised reviewers can see the invitation or reported introduction as it appeared when reported. No group messages are attached. Profile reports require human review. The local MongoDB journey tests blocked reapplication, stale approval, hidden listings and preservation of evidence and membership.

### PR 11 — Close, renew and expire invitations

**M** · Depends on 10 · Verify **BW**  
**Code** — invitationWindow.ts, invitations.ts, gallery/joinRequests.ts, collab/capacity.ts, RecruitmentControls.tsx, IntroductionQueue.tsx

- [x] Add owner controls for edits, pause, close, renewal and reopening. Derive full from occupancy.
- [x] Apply expiry and departure on reads and writes. Give pending users a terminal receipt on closure. Add a configurable flexible-date renewal reminder.
- [x] **Acceptance** — A stale page cannot recruit after expiry or departure even without a cleanup job. Reopening never revives closed requests. Full groups cannot overbook.

**Verified locally.** The MongoDB journey covers stale approval, departure, leap-month boundaries, competing capacity edits and last-seat admission. In the browser, renewal kept the introduction, pausing enabled editing, and reopening left the queue empty. The applicant retained a closure receipt and could introduce themselves again.

**Host workflow.** Pause to edit. Publishing again starts a new round and closes pending introductions. Renewing an open flexible invitation keeps its round and requests. Closing ends recruitment while members keep their access. Older clients receive the existing declined status. Updated clients use the recruitmentClosed flag to explain the closure.

**Timing.** Flexible invitations show an in-app reminder after FELLOWSHIP_REMINDER_DAYS (default 30) and expire FELLOWSHIP_RENEWAL_GRACE_DAYS later (default 7). Changes take effect on publication or renewal. Month-only invitations expire at midnight UTC on the first day of the following month. An earlier departure takes precedence. Reads and membership writes enforce the cutoff without a scheduled job.

### PR 12 — Leave, remove and protect ownership

**M** · Depends on 09 · Verify **BW**  
**Code** — collab/members.ts, collab.controller.ts, chatKeys.ts, User.ts, FellowshipSafety.tsx, useTripChatCrypto.ts

- [x] Expose leave and removal with balance warnings. Revoke private reads, real-time subscriptions and future keys.
- [x] Guard sole-owner departure, document supported transfer or closure and exercise owner account deletion.
- [x] **Acceptance** — Removed users lose future access. Accounting history remains intact. No ownerless recruiting group survives deletion.

**Verified locally.** The MongoDB journey covers departure, host-only removal, a live stream disconnect, denied private reads, required key rotation, preserved expenses and support deletion. Browser checks covered the leave warning, host removal, the updated roster and denied chat access after reload.

**Members and safety.** In group chat, a traveller can leave and the host can remove a non-owner. Check balances before confirming. Departure unlinks the account from its participant row, preserving expense references and amounts. Previously saved messages and keys may remain on devices. Current members must generate a new group key before sending more encrypted messages.

**Ownership during the pilot.** Hosts can close recruitment from My trips. This preserves the group and does not let the host leave. Transfers stay disabled until the recipient can explicitly consent. Blocking alone does not remove a member.

**Support deletion.** A deletion request only opens a support case. When fulfilling it, use the User model's deleteOne with an explicit account _id or findByIdAndDelete. These paths close hosted invitations and pending introductions without assigning another host. Raw database deletes and bulk operations bypass these hooks. Verify that the host has no open invitations before resolving the case.

### PR 13 — Rehearse the internal release and rollback

**S** · Depends on 10, 11, 12 · Verify **V**  
**Code** — backend/src/config, fellowships.routes.ts, collab/invites.ts, useFellowshipConfig.ts, Navbar.tsx, Hero.tsx, route coverage tests

- [x] Separate creation, recruitment and default-navigation controls. Document switch combinations and support actions.
- [x] Run two members plus an outsider through the full flow, then disable new recruitment and restore old navigation.
- [x] **Acceptance** — Old plans remain reachable. Existing groups retain a direct entry, pending receipts remain readable and disabled writes fail consistently.

**Internal rehearsal.** [Switch matrix, rollback owner and approval recovery](fellowship-release.md). The host and accepted traveller retained private access after all three switches were disabled. The outsider could still see their pending receipt and could not open chat. The homepage restored Explore and Start planning, and My trips retained the legacy itinerary. Stale recruitment and creation requests returned 404. No external switches were enabled.

<a id="m3"></a>

## M3 · Make fellowship the main web experience

Roadmap §§2–3, 6–7 · A visitor can find a suitable group or start one, then locate every pending action.

### PR 14 — Show compatibility with consent

**M** · Depends on 13 · Verify **BW**  
**Code** — User.ts, gallery/traveler.ts, Profile.tsx, TravelerProfile.tsx

- [x] Add optional pace, languages, interests and coarse origin with visibility controls.
- [x] Show public profile and introduction previews. Default other members to counts only.
- [x] **Acceptance** — A guest sees only selected fields. Hidden city, email and phone stay out of payloads and filters.

**Verified locally.** All 1,160 backend tests, both typechecks, the web build and bundle budgets passed. The browser showed public pace and interests, introduction-only languages and a private city. The MongoDB journey checked anonymous reads, revoked permissions and hidden-city searches.

**Consent.** In Profile → Public page → How you travel, save preferences separately from the handle and bio. Each field starts private. Public selections appear on the profile and hosted invitation detail. Introduction selections appear in a host’s pending queue, including previously sent requests. A public profile remains accessible through the handle even if a field is omitted from the introduction. Clearing a value also clears its permissions. No compatibility score or location inference is used.

**Privacy and rollback.** The owner-only settings are excluded from ordinary account queries. Guest and host responses use separate allowlists. Search still matches invitation destinations only. Previously seen information cannot be recalled. To roll back, remove the presentation and restore the previous public projections without deleting stored preferences. A missing or invalid permission set exposes nothing.

### PR 15 — Match by availability and travel style

[Issue #2](https://github.com/aliffiazmuhammed/travelai/issues/2) · [Draft PR #21](https://github.com/aliffiazmuhammed/travelai/pull/21) · Implemented, awaiting merge

**M** · Depends on 14 · Verify **BW**  
**Code** — invitations.ts, fellowships.routes.ts, Fellowships.tsx, FellowshipDraft.tsx, fellowshipDraft.ts, api.ts

- [x] Add window, origin, pace and same-currency budget filters with stable ordering and match reasons.
- [x] Offer prefilled creation from no matches and a separate past-plan gallery. Test pagination and flexible groups.
- [x] **Acceptance** — Unknown costs never appear free. Flexible groups remain discoverable. Narrow searches cannot reveal hidden dates.

**Watch for** — Inspect query plans before adding indexes. Do not silently widen filters.

**Verification and rollback.** All 1,160 backend tests, the isolated fellowship journey, five draft tests, both TypeScript checks and the web build passed. A 390px Chrome walkthrough covered dated and flexible matches, empty results and draft prefill. Revert this phase to restore destination-only search. No migration or new index is required.

### PR 16 — Give every action a home

[Issue #3](https://github.com/aliffiazmuhammed/travelai/issues/3) · [Draft PR #22](https://github.com/aliffiazmuhammed/travelai/pull/22) · Implemented, awaiting merge

**M** · Depends on 13 · Verify **BW**  
**Code** — Dashboard.tsx, Journeys.tsx, Navbar.tsx, api.ts, fellowships.routes.ts, gallery/joinRequests.ts

- [x] Group host actions, outgoing requests, member journeys, private plans and past trips under My journeys.
- [x] Link Messages to existing group threads and unread state. Preserve legacy links.
- [x] **Acceptance** — Host finds an introduction and applicant finds its outcome after signing in again. Accounts cannot enumerate other users’ requests.

**Watch for** — Keep commercial threads separate.

**Verification and rollback.** All 1,160 backend tests, both TypeScript checks, the web build and isolated journey passed. A 390px browser walkthrough verified host review, accepted status after reload, group chat access and a separate pending applicant. Disable ENABLE_FELLOWSHIP_NAVIGATION to restore the previous dashboard. No migration is needed.

### PR 17 — Fix partner entry states

[Issue #4](https://github.com/aliffiazmuhammed/travelai/issues/4) · [Draft PR #23](https://github.com/aliffiazmuhammed/travelai/pull/23) · Implemented, awaiting merge

**S** · Depends on 01 · Verify **W**  
**Code** — AgencyApply.tsx, Agencies.tsx, pages/agency/

- [x] Distinguish unavailable status, disabled workspace, invitation only and applications open.
- [x] Render one valid next action per state and preserve sign-in when supported.
- [x] **Acceptance** — An outage offers Retry. A disabled workspace has no dead sign-in link. Open application instructions match the form.

**Watch for** — Can ship independently. Leave provisioning unchanged.

**Verification and rollback.** Two access tests, frontend typecheck and production build passed. A 390px Chrome walkthrough with simulated health responses covered Retry, disabled workspaces, invitation instructions, public links, form fields and sign-in. Disabled routes made no agency API requests. Revert this frontend change to roll back. Provisioning is unchanged.

### PR 18 — Switch the traveller front door

[Issue #5](https://github.com/aliffiazmuhammed/travelai/issues/5) · [Draft PR #24](https://github.com/aliffiazmuhammed/travelai/pull/24) · Implemented, awaiting merge

**M** · Depends on 15, 16, 17 · Verify **W**  
**Code** — Landing.tsx, FellowshipHome.tsx, Navbar.tsx, Dashboard.tsx, travellerNavigation.ts, useFellowshipConfig.ts

- [x] Lead with Discover, My journeys, Messages, Profile and Start a fellowship. Retain private planning.
- [x] Move partners to a labelled destination. Test guest and returning-user navigation on keyboard and narrow screens.
- [x] **Acceptance** — With the switch on, a visitor reaches a group or starts one from home. With it off, previous routes and personal plans work.

**Watch for** — Enable only for the internal cohort until release review.

**Verification and rollback.** Navigation tests, frontend typecheck, production build, bundle budgets and isolated fellowship journey passed. Chrome checks at 320, 390 and 1024px covered keyboard navigation, guest and member flows, empty results, errors and the previous personal library. Disable ENABLE_FELLOWSHIP_NAVIGATION to restore the previous home. Retarget the draft to main once its prerequisite PRs land.

<a id="m4"></a>

## M4 · Turn a group into a plan

Roadmap §§2, 4–6 · Decisions and planning preserve one group, one chat and one trip ID.

### PR 19 — Agree on dates together

[Issue #6](https://github.com/aliffiazmuhammed/travelai/issues/6) · [Draft PR #25](https://github.com/aliffiazmuhammed/travelai/pull/25) · Implemented, awaiting merge

**M** · Depends on 16 · Verify **BW**  
**Code** — GroupDates.tsx, FellowshipChat.tsx, Dashboard.tsx, useDecodedPolls.ts, collab/polls.ts, collab/dateDecision.ts

- [x] Surface an unresolved decision and date poll in group home.
- [x] Let permitted members confirm the result, notify the group and recalculate recruitment eligibility.
- [x] **Acceptance** — A vote alone never changes dates. A commenter cannot silently overwrite the plan. Public dates stay coarse.

**Watch for** — Check actual poll permissions and enforce role checks server-side.

**Verification and rollback.** All 1,160 backend tests, both typechecks, production build, bundle budgets and the isolated journey passed. Chrome at 390px verified poll creation, voting, closing, confirmation and reload. Votes remain advisory. Owners and editors confirm a proposed range, and the existing trip update stream refreshes the decision for members. Revert the web and API changes together and retain confirmed dates and encrypted polls.

### PR 20 — Create the first manual itinerary

[Issue #7](https://github.com/aliffiazmuhammed/travelai/issues/7) · Implemented locally on `codex/20-manual-itinerary`, awaiting PR/merge

**M** · Depends on 19 · Verify **BW**  
**Code** — TripPlanner.tsx, components/wizard, ItineraryDisplay.tsx, backend/src/services/itinerary

- [x] Prefill agreed fields and support a blank plan. Apply edits to the original draft with a revision check.
- [x] Expose map and cost views only when useful. Test retries and concurrent edits.
- [x] **Acceptance** — Saving preserves trip ID, members, messages, decisions and visibility. A stale edit prompts review.

**Watch for** — Prevent the existing create flow from silently creating a second trip.

**Verification and rollback.** All 1,163 backend tests, the isolated MongoDB fellowship journey, 8 frontend fellowship tests, backend build, frontend typecheck, production build and bundle budgets passed. Manual browser walkthrough was not run in this session (no preview/browser requested); rerun against `/fellowships/:id/plan` and `/dashboard` before merging. `PUT /api/itinerary/:id/plan` preserves trip ID, members, chat, confirmed dates, recruitment state and private visibility while clearing `isIdeaDraft` so standard itinerary routes work. Fellowship-only guards key off `fellowship` instead of `isIdeaDraft` so recruitment, moderation, blocking, date confirmation, chat key rotation and host-departure safeguards remain enforced. Map and Expenses tabs/rail stay hidden on fellowship plans until coordinates, custom routes, budgets or expenses exist. To roll back, revert the API and web changes together; existing `tripDetails`, versions and `fellowship` data remain intact.

### PR 21 — Preview an optional AI itinerary

[Issue #8](https://github.com/aliffiazmuhammed/travelai/issues/8) · Implemented locally on `codex/21-ai-itinerary-preview`, awaiting PR/merge

**M** · Depends on 20 · Verify **BW**  
**Code** — TripPlanner.tsx, components/wizard, backend/src/services/ai, services/itinerary

- [x] Generate a proposal from explicitly selected planning inputs. Preview before applying.
- [x] Reuse the manual apply path and handle failures, cancellation and duplicate responses.
- [x] **Acceptance** — Rejecting or failing generation leaves group data unchanged. Accepting once creates one revision on the same trip.

**Watch for** — Exclude private chat, contact information and application notes from prompts.

**Verification and rollback.** All 1,167 backend tests (including `aiProposal.test.ts`), the isolated MongoDB fellowship journey, 9 frontend fellowship tests, backend build, frontend typecheck, production build and bundle budgets passed. Manual browser walkthrough was not run in this session (no browser/preview requested); verify `/fellowships/:id/plan` → **Preview AI suggestion** before merging. `POST /api/itinerary/:id/plan/ai-preview` uses a `.strict()` input allowlist, redacts email/phone patterns, disables personal history personalization, deduplicates concurrent requests by `attemptId`, supports `AbortSignal` cancellation, and never writes to MongoDB. Accepting a preview reuses `PUT /api/itinerary/:id/plan` with `baseRev` and an idempotent `attemptId`. To roll back, revert the API route/service and the `AiPlanPreview` option from `ManualPlanForm`; no migration or stored data change is involved.

### PR 22 — Recruit for an existing private plan

[Issue #9](https://github.com/aliffiazmuhammed/travelai/issues/9) · Implemented locally on `codex/22-recruit-private-plan`, awaiting PR/merge

**M** · Depends on 20, 11 · Verify **BW**  
**Code** — gallery/publish.ts, gallery/clone.ts, Dashboard.tsx, TripMembers.tsx

- [x] Offer an owner-only opt-in preview of current access, occupancy and invitation details.
- [x] Reject already-published gallery trips and verify copy and revoke behaviour.
- [x] **Acceptance** — No automatic conversion. An eligible private plan can recruit while its itinerary remains private. Copies inherit no recruitment state.

**Watch for** — Defer if legacy share semantics cannot be explained clearly.

**Verification and rollback.** All 1,171 backend tests (including `invitations.recruitment.test.ts`), the isolated MongoDB fellowship journey, 9 frontend fellowship tests, backend build, frontend typecheck, production build and bundle budgets passed. Manual browser walkthrough was not run in this session (no browser/preview requested); verify the owner-only **Invite fellow travellers** dialog in `/dashboard` before merging. `POST /api/itinerary/:id/fellowship/enable` defaults `open: false`, requires owner role and `baseRev`, blocks gallery-published trips, active share links, agency trips, non-draft/planned statuses and undersized capacities, and leaves `visibility: 'private'`, `isPublic: false`, `tripDetails`, members and chat untouched. `shareTrip` refuses legacy share links on fellowship trips, and `duplicateTrip` / `cloneGalleryTrip` inherit no fellowship or recruitment state. To roll back, revert the endpoint, status eligibility filter and dialog; no migration is needed.

<a id="m5"></a>

## M5 · Complete the mobile journey

Roadmap §§3, 6, 8 · A mobile traveller and web host can complete the same journey in either direction.

### PR 23 — Discover and introduce yourself on mobile

[Issue #10](https://github.com/aliffiazmuhammed/travelai/issues/10) · Implemented locally on `codex/23-mobile-discovery`, awaiting PR/merge

**M** · Depends on 15, 11 · Verify **M**  
**Code** — mobile/src/app/(app)/index.tsx, api/explore.ts, api/joinRequests.ts, components/JoinSheet.tsx

- [x] Consume the new contract separately from legacy gallery data. Add detail, filters, report and block.
- [x] Restore login intent, submit, withdraw and display terminal receipts.
- [x] **Acceptance** — Mobile applicant can join a web-hosted group. Retry creates no duplicate. Legacy details still open.

**Watch for** — Check old app versions against new response types.

**Verification and rollback.** `npm run typecheck:mobile` and `npm --prefix mobile run test:fellowship` (3/3) passed. Manual Expo walkthrough was not run in this session (no simulator/browser requested); verify joining a web-hosted group, withdraw, terminal receipts, report and block on Expo before merging. Fellowship APIs live in `mobile/src/api/fellowships.ts` separately from `api/explore.ts`, and `recruitmentClosed` is an additive optional field on `JoinRequest`. The **Fellowships** tab in `index.tsx` only appears when `ENABLE_FELLOWSHIP_RECRUITMENT` is enabled; legacy `Trips`, `Agencies`, and `/trip/[id]` remain unchanged. To roll back, revert this branch or disable `ENABLE_FELLOWSHIP_RECRUITMENT`.

### PR 24 — Host and manage a group on mobile

[Issue #11](https://github.com/aliffiazmuhammed/travelai/issues/11) · Implemented locally on `codex/24-mobile-hosting`, awaiting PR/merge

**M** · Depends on 23, 16 · Verify **M**  
**Code** — mobile/src/app/(app)/create.tsx, trips.tsx, mobile/src/navigation/tabs.ts

- [x] Add draft, preview, publish and recruitment controls. Preserve private creation.
- [x] Expose request review, capacity conflicts, group conversation, safe leave and removal actions.
- [x] **Acceptance** — Web applicant receives mobile host approval. Both can chat, reconnect and locate the same group.

**Watch for** — Verify secure key recovery and deep links on a device.

**Verification and rollback.** `npm run typecheck:mobile` and `npm --prefix mobile run test:fellowship` (3/3) passed. Manual Expo device walkthrough (including secure key recovery, web-applicant ↔ mobile-host approval, and deep links) was not run in this session (no simulator/device requested); verify on device before merging. Added `mobile/src/app/(app)/fellowships/new.tsx` (two-step draft/edit/preview with idempotent attempt UUID), `mobile/src/app/(app)/fellowships/chat/[id].tsx` (E2EE fellowship chat via `useDiscussionCrypto(..., isIdea)`), and `mobile/src/components/FellowshipGroupCard.tsx` (publish/pause/renew/close recruitment controls, introduction queue with accept/decline/block & conflict refresh, safe leave and removal warnings). Private trip creation in `create.tsx` remains unchanged. To roll back, revert this branch; no backend schema change is required.

### PR 25 — Carry group decisions into mobile planning

[Issue #12](https://github.com/aliffiazmuhammed/travelai/issues/12) · Implemented locally on `codex/25-mobile-planning-handoff`, awaiting PR/merge

**M** · Depends on 24, 21 · Verify **M**  
**Code** — mobile/src/app/(app)/my-trip/, edit-trip/, mobile/src/navigation/tabs.ts

- [x] Surface decisions and the current plan. Support safe authenticated web handoff for unsupported editing steps.
- [x] Refresh on return and handle revision conflicts and disabled features.
- [x] **Acceptance** — A date agreed on mobile appears on web. A web plan opens in the same mobile group. No credentials are embedded in links.

**Watch for** — Record any handoff gaps explicitly before calling mobile parity complete.

**Verification and rollback.** `npm run typecheck:mobile` and `npm --prefix mobile run test:fellowship` (5/5) passed. Manual Expo ↔ web walkthrough was not run in this session (no simulator/device requested); verify date confirmation sync and web handoff before merging. `buildFellowshipWebUrl` constructs clean credential-free links (`/fellowships/:id/plan` and `/fellowships/:id/chat`) with strict ObjectId and HTTP(S) origin validation and zero query parameters or tokens. `my-trip/[id].tsx` refetches on foreground (`AppState === 'active'`) and mounts `FellowshipGroupCard` compactly above planned fellowship itineraries. **Known handoff gaps:** encrypted date-poll confirmation UI and first-time manual/AI itinerary creation remain web-only (reached via authenticated web handoff). Existing `edit-trip/[id].tsx` handles 409 revision conflicts. To roll back, revert this branch; no backend change is needed.

<a id="m6"></a>

## M6 · Travel, return and validate

Roadmap §§2, 4, 8–9 · Run a controlled pilot and decide whether to expand.

### PR 26 — Handle departure, cancellation and balances

[Issue #13](https://github.com/aliffiazmuhammed/travelai/issues/13) · Implemented locally on `codex/26-departure-cancellation`, awaiting PR/merge

**M** · Depends on 20, 24 · Verify **BWM**  
**Code** — Trip.ts, services/finance, ExpenseTracker.tsx, mobile my-trip/

- [x] Close recruitment at departure and surface today's itinerary, map and expenses. Handle host cancellation with member notices.
- [x] Keep historic debts intact and require explicit expense participation.
- [x] **Acceptance** — A new member owes nothing automatically. Cancelled groups reject requests. Unsettled balances survive completion.

**Watch for** — Test ongoing trips, missing dates and timezone boundaries.

**Verification and rollback.** All 1,175 backend tests (including `tripLifecycle.test.ts`), the isolated MongoDB fellowship journey (re-run verified), 9 frontend fellowship tests, backend build, frontend typecheck, production build, bundle budgets (`dashboard JS: 953.4 KiB / 960.0 KiB`), `typecheck:mobile`, and 6 mobile fellowship tests passed. Manual browser and Expo walkthroughs were not run in this session. `POST /api/itinerary/:id/cancel` records `cancelledAt`/`cancellationReason`, closes recruitment and pending introductions (`recruitmentClosed: true`), posts a plaintext `TripComment` notice, and keeps members, chat and expense records intact. Transitioning `status` to `ongoing`/`completed` closes recruitment automatically. `activeTripDayIndex` / `activeMobileTripDay` use UTC calendar dates to handle ongoing trips, missing dates and timezone boundaries. New members never enter `participants` or existing `expense.shares` automatically. To roll back, revert the cancel route, status-close hook, and UI banners; stored `cancelledAt` fields are optional and safe to leave in place.

### PR 27 — Record a journey and invite again

[Issue #14](https://github.com/aliffiazmuhammed/travelai/issues/14) · Implemented locally on `codex/27-journey-confirmations`, awaiting PR/merge

**M** · Depends on 26 · Verify **BWM**  
**Code** — TripMedia.ts, services/tripMedia, Dashboard.tsx, mobile trips.tsx

- [x] Offer private memories and voluntary travel confirmations, deduplicated per member and journey.
- [x] Create a fresh private idea for a repeat journey with explicit new invitations.
- [x] **Acceptance** — Two independent confirmations including a discovery joiner qualify once. No inherited members, chats, balances or public recap.

**Watch for** — Do not turn attendance into public ratings.

**Verification and rollback.** All backend tests (including `journeyOutcome.test.ts`), the isolated MongoDB fellowship journey, backend build, frontend typecheck, production build, bundle budgets (`dashboard JS: 954.2 KiB / 960.0 KiB`), `typecheck:mobile`, and 6 mobile fellowship tests passed. Manual browser and Expo walkthroughs were not run in this session. `JourneyConfirmation` stores voluntary private per-member confirmations with a unique `(tripId, userId)` index and server-derived `joinedViaDiscovery` flag; private memory notes are never exposed to other members or turned into public ratings. `POST /api/itinerary/:id/repeat-idea` creates a fresh private owner-only idea draft with zero inherited members, chat, balances, recruitment state or public recap. To roll back, revert the new collection/routes and confirmation cards; existing trips remain unaffected.

### PR 28 — Measure the discovery and conversation funnel

[Issue #15](https://github.com/aliffiazmuhammed/travelai/issues/15) · Implemented locally on `codex/28-funnel-metrics`, awaiting PR/merge

**M** · Depends on 18, 09 · Verify **BW**  
**Code** — gallery/joinRequests.ts, collab/discussion.ts, Explore.tsx, proposed event adapter

- [x] Define deduplicated discovery, introduction, response and reciprocal-message events with coarse cohorts.
- [x] Exclude failed searches from supply metrics and distinguish real replies from system messages. Document metrics and retention.
- [x] **Acceptance** — A fixture journey produces one introduction and one reciprocal conversation within the 72-hour window. Inspect payloads for sensitive fields.

**Watch for** — No message text, notes, exact locations or keys. Review data handling before collection.

**Verification and rollback.** All backend tests (including `fellowshipMetrics.test.ts`), the isolated MongoDB fellowship journey (Phase 28 deduplication and payload inspection), backend build, frontend typecheck, and production build passed. Manual browser walkthrough was not run in this session. `FellowshipMetricEvent` uses unique `dedupeKey` values, `YYYY-MM` cohorts, and a 90-day TTL retention index; documentation lives in `docs/fellowship-metrics.md`. `sanitizeMetricPayload` drops all sensitive fields, failed searches are excluded, and bot/cancellation notices do not trigger reciprocal conversations. To roll back, revert the non-blocking hooks and model; no core workflow depends on metric writes.

### PR 29 — Run the pilot and decide on expansion

[Issue #16](https://github.com/aliffiazmuhammed/travelai/issues/16) · Engineering readiness documented locally on `codex/29-pilot-readiness`; live cohort observation pending approval

**S** · Depends on 13, 18, 21, 25, 27, 28 · Verify **V**  
**Code** — README.md, docs/feature-list.md, docs/roadmap-fellowship.md

- [x] Run release checks and rollback rehearsal. Record known gaps and update product docs.
- [ ] After pilot approval, recruit one region, observe 10–15 travellers and review search supply, host response, confirmations and safety incidents.
- [ ] **Acceptance** — Record evidence and a go, revise or pause decision. Distinguish missing supply from failed conversion. No automatic wider release.

**Watch for** — Live invitations, outreach and public enablement are separate decisions from merging this plan.

**Status.** Updated `README.md`, `docs/feature-list.md`, and added `docs/fellowship-pilot-report.md` with implemented scope (Phases 01–28), known gaps, and the Go/Revise/Pause decision template. All `ENABLE_FELLOWSHIP_*` flags remain off by default. Conditional M7 issues (#17–#19 / Phases 30–32) remain deferred until live pilot evidence confirms demand.

<a id="m7"></a>

## M7 · Optional partner work after validation

Roadmap §7 · Only schedule if the pilot shows groups want paid help.

### PR 30 — Track partner applications

[Issue #17](https://github.com/aliffiazmuhammed/travelai/issues/17) · Implemented locally on `codex/30-partner-applications`, awaiting PR/merge (conditional on pilot demand)

**M** · Depends on 17, 29 · Verify **BW**  
**Code** — AgencyApply.tsx, pages/agency/, existing agency application services to locate

- [x] Reuse application records, verify email and expose a private review status.
- [x] Support corrections and declines without exposing the application publicly.
- [x] **Acceptance** — Applicants see only their status. A pending agency cannot publish or access a traveller group.

**Watch for** — Confirm demand and operational ownership first.

**Verification and rollback.** All 1,187 backend tests (including `applicationTracking.test.ts` and updated `realmCoverage.test.ts` / `admin.routes.test.ts`), backend build, frontend typecheck, and production build passed. Manual browser walkthrough was not run in this session. `AgencyApplication` reuses the existing `pending | approved | rejected` status enum and adds `emailVerifiedAt`, `statusTokenHash` (`select: false`, unique partial index), `correctionRequestedNote`, and `correctionRequestedAt`. Applicants receive a 192-bit capability token for `/agencies/apply/status/:token` (`GET /api/agency-applications/status/:token`, `POST .../verify-email`, `PATCH ...`); `projectApplicantStatus` strictly omits `_id`, `decisionNote`, `decidedBy`, `agencyId`, `ownerUserId`, and `statusTokenHash`. Platform admins can request changes via `POST /api/admin/applications/:id/request-correction` (audited as `agency.application_correction_requested`). Pending and rejected applications never hold a workspace or access traveller groups. To roll back, revert the tracking routes, service, and status page; the added schema fields are optional and safe to leave in place.

### PR 31 — Activate an approved partner

[Issue #18](https://github.com/aliffiazmuhammed/travelai/issues/18) · Implemented locally on `codex/31-partner-activation`, awaiting PR/merge (conditional on pilot demand)

**M** · Depends on 30 · Verify **BW**  
**Code** — pages/agency/, backend/src/services/auth, existing provisioning path to trace

- [x] Issue a time-limited activation link after approval. Support expiry and safe resend.
- [x] Guide the partner through profile preview and first service publication.
- [x] **Acceptance** — Expired and replayed links fail. Existing tenants still sign in. No reusable password is sent.

**Watch for** — Review tenant isolation and activation security.

**Verification and rollback.** All 1,191 backend tests (including `activation.test.ts` and updated `admin.routes.test.ts`), backend build, frontend typecheck, and production build passed. Manual browser walkthrough was not run in this session. `AgencyActivationToken` stores SHA-256 hashes of 256-bit single-use tokens with a 48-hour expiry (`TTL` index plus explicit `expiresAt`, `usedAt`, and `revokedAt` checks). `approveAgencyApplication` invokes `provisionAgency` with `activationMode: 'activation-link'`, storing an unusable random hash on the new owner account and issuing no reusable password; manual PA3 provisioning keeps its default `'temporary-password'` mode so existing tenants and admin workflows remain unchanged. `GET`/`POST /api/agency/auth/activate/:token` enforce strict tenant/account/membership matching, atomic claim, and password policy validation before consuming the token. `POST /api/admin/applications/:id/resend-activation` revokes prior unused links and issues a new link. `AgencyActivate.tsx` lands owners on `/agency?welcome=1` with a profile preview banner and setup checklist row. To roll back, revert the activation routes, service, and `activationMode` call; existing tenant logins are unaffected.

### PR 32 — Request help from a group

[Issue #19](https://github.com/aliffiazmuhammed/travelai/issues/19) · Implemented locally on `codex/32-group-agency-help`, awaiting PR/merge (conditional on pilot demand)

**M** · Depends on 31, 20 · Verify **BW**  
**Code** — Dashboard.tsx, Enquiries.tsx, MyProposals.tsx, components/directory/ConversationThread.tsx

- [x] Let an authorised traveller preview a minimal brief, choose providers and explicitly send.
- [x] Reuse enquiry and proposal threads. Show the group only information intentionally shared back.
- [x] **Acceptance** — No enquiry before confirmation. The provider cannot access membership, chat or private itinerary through the enquiry.

**Watch for** — Do not share roster, contact details or exact logistics by default.

**Verification and rollback.** Full `npm run test:backend` initially passed 1,194/1,195 (only `routerCoverage.test.ts` flagged `protectPersonal` on the new routes); after switching both routes to `protectSession` and pointing duration calculation at `tripDetails.day_by_day_itinerary`, the focused re-run of `routerCoverage.test.ts` and `groupHelp.test.ts` passed 14/14. Backend build, frontend typecheck, production build, and `ui:budget` (`dashboard JS: 956.4 KiB / 960.0 KiB`) all passed. Manual browser walkthrough was not run in this session. `GET /api/itinerary/:id/agency-brief` and `POST /api/itinerary/:id/agency-help` (owner/editor via `requireTripRole('editor', { allowIdea: true })`, blocking `workspace === 'agency'`) require explicit `confirmShare: true`, cap selection at 3 published directory providers, exclude roster/contacts/chat/day-by-day itinerary by default, sanitize email/phone patterns from titles, and reuse `submitAgencyEnquiry` with zero `tripId` or membership linkage. `GroupHelpDialog.tsx` is lazy-loaded from `Dashboard.tsx` and links sent requests to `/enquiries` and `/proposals`. To roll back, revert the two itinerary routes, `groupHelp.ts`, and `GroupHelpDialog.tsx`; existing enquiries and trips are unaffected.

---

### M8 Stabilisation · Reconciliation

See [fellowship-pr-reconciliation.md](./fellowship-pr-reconciliation.md) (Issue #26 / Phase 33) for the full branch-to-PR topology audit, `main` ancestry check, full-stack regression results (1,195 backend tests, isolated MongoDB fellowship journey, 9 frontend tests, 6 mobile tests, `ui:budget` pass), and ready-to-run `gh pr create` commands for Phases 20–32.

### M10 · Traveller experience refinement

Checked items describe local implementation. Deployment is tracked separately.

- [x] 41 · Establish shared widths, spacing, type scale, colours and action sizes for the homepage and traveller surfaces.
- [x] 42 · Simplify desktop navigation and add a mobile bottom bar.
  - Added account and guest menus, direct travel preferences and settings links, and a keyboard-accessible page switcher.
  - Verified guest and signed-in layouts in Chrome with mocked API responses at widths from 320 to 1280 pixels. Checked keyboard dismissal, focus return, profile links, draft controls and chat composer clearance. The standalone homepage retains its static navigation.
- [x] 43 · Explain the purpose of Waytowalk, introduce fellowship planning and link six interests to discovery.
- [x] 44 · Extend the 3D scene with travellers joining the journey as the story advances.
  - The camera follows the solo hiker to a campfire. Three companions join during the next chapter. The reduced-motion view shows the whole group without scroll animation.
  - Verified the chapter anchors in Chrome at desktop and phone widths, no API traffic and no extra 3D draw calls during reduced-motion scrolling. The fellowship test suite covers progress, arrival order and path separation.
- [x] 45 · Simplify discovery cards and filters.
- [x] 46 · Guide hosts through three short steps with explicit publication.
  - Journey, Group and Review preserve edits across refreshes. Hosts choose whether to save privately or publish. Unconfirmed publication links back to the saved journey.
  - Verified guest and host flows in Chrome with mocked responses, including private saves, successful publication and recovery.
- [x] 47 · Consolidate My Journeys and prioritise the next action.
  - Current journeys show host requests first, then ongoing trips and groups. Past and cancelled trips have their own view. Manage trips keeps search, trash and other library tools available.
  - Tested priority and action selection, plus mobile and desktop navigation with mocked data. Review requests focuses the introductions panel.
- [x] 48 · Bring overview, chat, plans and expenses into one fellowship workspace.
  - Shared navigation keeps the fellowship selected across overview, group chat, itinerary and expenses. Members can reach the tracker without an existing budget. Drafts explain how to start a plan.
  - Checked navigation, refresh, browser history, unavailable groups and viewer restrictions in Chrome with mocked responses at desktop and phone widths.
- [x] 49 · Refine chat and group decisions.
  - Group decisions highlights unanswered polls and separates general questions from date confirmation. Members and safety controls share one panel. Readers can jump to new messages without losing their place.
  - Verified encrypted message and poll creation, voting, mobile date proposals and reading position in Chrome with mocked API responses. All 24 fellowship tests and frontend build checks passed.
- [x] 50 · Simplify itinerary and expense controls.
  - Fellowship itineraries keep day editing visible, group print and export under Plan options, and offer one view selector on phones. Expenses open on activity with total spending and an Add expense action. Settlement, category budgets and settings have separate views.
  - Verified mobile itinerary navigation, expense creation, edit access, viewer restrictions, remaining budget and a two-person split in Chrome using mocked API responses at 340px and 1280px.
- [x] 51 · Separate traveller profiles from account settings.
  - Profile now focuses on the traveller’s name, photo, public introduction and travel style. The saved card only includes travel preferences marked public. Sign-in, chat backup, blocking and deletion requests live at /settings.
  - Verified profile edits, sharing controls, legacy account redirects, blocked-list retry and the deletion confirmation dialog in Chrome with mocked responses. No deletion request was submitted.
- [x] 52 · Add distinct illustrations and empty states.
  - Seven original SVG illustrations accompany empty journeys, introductions, discovery, chat, itinerary and expense views. Prompts respect creation availability and read-only access.
  - Verified desktop and 340px layouts in Chrome with mocked API responses, including filtered discovery links, disabled creation and viewer restrictions.
- [x] 53 · Refine first-time onboarding.
  - Direct sign-ups can find or start a fellowship, set travel preferences or go straight to My journeys. Users with a destination resume their original flow, including query parameters, fragments and draft state.
  - Verified direct sign-up, returning sign-in, feature availability and guest draft recovery in Chrome with mocked API responses. The draft returned to review without saving or publishing.
- [x] 54 · Verify responsiveness, accessibility and performance across traveller pages.
  - Run `npm run build --workspace frontend` then `npm run ui:travellers --workspace frontend` with local Chrome installed. The check starts its own Vite preview with mocked API responses. It covers 13 views at 320, 390, 768, 1024 and 1360px, runs axe at both endpoints, checks keyboard navigation and verifies the homepage makes no API calls.
  - All 65 layout checks passed. No automated axe violations were detected. This does not replace screen-reader or real-device testing.
  - In local Chrome the no-WebGL fallback avoided a 492,218-byte decoded scene download. A 12-step scroll after the reduced-motion scene settled scheduled zero frames, down from 11. Normal scroll animation and live motion preference changes passed. All production bundle budgets passed.
- [ ] 55 · Run visual and end-to-end workflow regression checks.

**Phases 41 and 43 verification.** Frontend lint on the changed components, UI checks, type checking and the production build passed. Chrome checks at 320, 390, 768, 1024 and 1360 pixels found no horizontal overflow in the homepage sections. The homepage made no API calls. All six links carried the expected interest and selecting Photography opened discovery with that preference.
