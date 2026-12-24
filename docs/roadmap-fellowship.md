# waytowalk | From a travel idea to a fellowship

[Current product requirements](product-requirements.md) · [Design system](design-system.md) · [Implementation checklist](fellowship-pr-plan.md)

This original proposal records the reasoning behind the fellowship redesign. Use the PRD for current priorities and launch criteria.



Proposed product and engineering roadmap · 17 December 2026 · For review before implementation

## 1. The decision

Design around a solo traveller who would go if they found the right people. A fellowship is a small group forming around one possible journey. It can begin with one person and a rough idea. The group stays together as it makes decisions, travels and looks back. A future trip with the same people requires a fresh invitation.

The first meaningful outcome is a conversation between two previously unconnected travellers about a shared plan. The longer-term outcome is a journey they both confirm they took. A generated itinerary, a page view and an approved request alone do not establish either outcome.

Keep private planning for solo travellers and existing friends. Keep commercial workspaces separate. Pause new agency operations features during the pilot. Avoid adding an unrestricted people directory, unsolicited direct messages, follower counts, ratings, payments, algorithmic matching or a permanent social feed. Each introduces moderation or operational work before we know groups will form.

## 2. Walk through one journey

Meera wants a quiet weekend in the Western Ghats from Bengaluru next month. She has two possible weekends, ₹6,000 and no travel companions. Arjun is new to hiking. He wants to know if beginners will be welcome before committing.

| Moment | What the traveller sees and does | What the product must do |
|---|---|---|
| Arrive | Meera sees “Find people to travel with”, open groups and “Start a fellowship”. A smaller link offers private planning. | Let guests browse. Use real, recent invitations. Explain “A fellowship is a group planning a trip together” once. |
| Explore | She searches from Bengaluru for next month and filters for a relaxed pace. | Show overlapping windows, flexible ideas and groups with space. Explain matches in words. Let her clear filters individually. |
| Find no match | She sees “Start a group for this weekend” with her search retained. | Distinguish no matches, no local groups, disabled discovery and network failure. Only the first two suggest starting a group as the main action. Never imply a server error means nobody is there. |
| Start | She writes “Easy trails, local food, slow mornings. Happy to decide the trail together.” She chooses up to four people including herself. | Save a private draft. No itinerary, exact dates, AI call, payment or agency required. Show a preview and explicit Publish action. |
| Identify | At publish, she signs in and chooses a handle and short introduction. | Return to the saved draft. Explain what becomes public. Require the personal account realm. Do not publish on sign-in. |
| Discover | Arjun sees “Meera + 1 · 2 places open”, the rough window, pace, estimated cost per person and her invitation. | Lead with the host's own words. Show other members by count unless they explicitly opt in. Use a neutral fallback for missing photos. |
| Introduce | He opens the group, reads what is decided and what is open, then sends “First trek for me. Is an easy trail OK? Either weekend works.” | Sign-in returns to this group. Show the exact profile and note the host will see. Explain that acceptance gives access to the group. Allow withdrawal. |
| Decide | Meera reviews the note and profile, then accepts, declines or blocks. | Show pending requests only to the requester and host. Do not give applicants chat history, contact details or member access. Recheck availability on acceptance. |
| Connect | Arjun enters the group. He sees a welcome prompt and “Which weekend works?” | Open the conversation first. Give him commenter access. Show who can see messages, how to leave and how to report. Avoid automatic sharing of his application note. |
| Decide together | The group votes on dates and discusses budget. Meera records the agreed weekend and confirms the destination. | Use existing polls and decisions. A vote proposes a choice. A host or permitted editor confirms changes to the plan. Announce material changes and let members reconsider. |
| Plan | The group chooses a blank plan or an AI suggestion. | Preview changes before applying them to the same trip. Retain members, requests, polls, chat, revision history and links. AI failure leaves the group usable. |
| Prepare and travel | Members open the agreed itinerary, map, expenses and chat. | Close recruitment on departure. Keep exact logistics within the group. Never auto-create a debt for a new member. |
| Return | Members independently confirm whether they travelled, add memories and optionally invite one another again. | Keep memories private. Ask before publishing any recap. Retain access to unsettled expenses under existing permissions. A new journey starts private with no inherited roster or money. |

The first release uses one introduction and host acceptance as mutual opt-in. It does not provide private pre-join chat. If people need clarification before accepting, test one host question and one applicant reply inside the request. Keep those messages separate from group chat and subject to block and report controls.

## 3. Screen and navigation contract

| Surface | Primary content and action | Move out of the way |
|---|---|---|
| Home and Discover | Open groups, departure city, approximate destination or theme, time window, “Start a fellowship” | Agency promotion, AI prompt and completed trip copies |
| Group detail | Host introduction, what the group wants, dates and flexibility, budget basis, pace, availability, safety controls, “Introduce yourself” | Full itinerary as an entry requirement and public member list |
| My journeys | Needs attention, groups I belong to, my requests, private plans and past journeys | Business inboxes and proposals as default traveller tasks |
| Messages | Existing group conversations with unread state and deep links | Open stranger messaging and commercial enquiries |
| Group home | Conversation, next unresolved decision and members. Plan, map and costs become useful as details exist. | Empty charts, blank maps and mandatory planning wizard |
| Profile | Public preview, bio, optional languages, pace, travel interests and visibility settings | Private account fields and inferred trust scores |
| For partners | Separate footer entry, partner application or sign-in, existing workspace | Commercial listings mixed indistinguishably with peer invitations |

Use Discover, My journeys, Messages and Profile as destinations, plus a visible Start action. “My journeys” includes private trips so existing users still recognise their work. In the pilot, Messages may open a list of group threads inside My journeys. Avoid a second chat system. Keep “Browse past plans” available from Discover, separately from open groups.

### Creation in two short steps

1. **The idea.** A short title, a region or activity, an approximate month or “Flexible”, and a personal invitation. Optional departure city, estimated per-person range and currency, pace, interests and languages. Label unknown costs as undecided. Never treat missing cost as free.
2. **The people.** Total group size including the host, what is negotiable, public profile preview and a reminder to omit contact details. Choose Save privately or Publish. Offer similar open groups before publishing without blocking creation.

Proposed pilot defaults are 2–8 people including the host, constrained by the existing system limit, and a 30-day renewal reminder for flexible invitations. Treat both as hypotheses. Keep exact meeting points, tickets, detailed schedules, phone numbers and live location out of public fields. Show a warning when free text appears to contain contact details.

### Discovery rules

Filter ineligible listings first. Match destination or theme, then rank by overlapping windows, origin, compatible budget in the same currency, pace and recent host activity. Explain two matching facts. Keep unknowns distinct from conflicts. Do not infer private location or expose hidden dates through narrow filters. Use stable pagination. Allow wider dates or nearby origins only through an explicit action. A visibly labelled flexible group should have a fair chance alongside dated groups.

## 4. State, permissions and failure handling

Keep three independent questions in the model.

| Question | Source of truth | Rules |
|---|---|---|
| Who can participate? | Existing Trip.members and collab access checks | Owner manages requests. Accepted members start as commenters. Editor promotion stays explicit. A pending request grants no membership. |
| Are we recruiting? | Proposed Trip.fellowship.recruitment with draft, open, paused, closed or cancelled | Full is derived from capacity and membership. Only open, eligible groups accept requests. Pause hides discovery. Close ends recruitment while retaining the private group. Cancel ends the journey and informs members. |
| How far along is planning? | Existing Trip.status plus actual itinerary availability | Draft can have members and no itinerary. Planned, ongoing and completed retain their current meaning. Starting a plan does not automatically close recruitment. |

**Important edge cases**

- Two hosts' browser tabs approve the last place simultaneously. Exactly one succeeds. Return a conflict with a refreshed roster to the other tab. Apply the same cap to invite redemption and other membership writes. Count distinct active members including the owner. Do not allow lowering capacity below current membership.
- A request is withdrawn, the owner changes, a user is blocked, or recruitment closes while a decision is in flight. Recheck at write time. Make retries safe. A stale button grants no access. Close stale requests with an explicit receipt and no public reason. Do not silently revive them when reopening.
- A group fills. Leave pending applicants clearly informed that it is full. A departure creates space only if recruitment is still open and eligible. Avoid automatic waitlist admission.
- A member leaves or is removed. Revoke access to private routes, real-time rooms and future chat keys. Preserve accounting history without promising access to the old chat. Warn before departure about unresolved balances. Test what old and new members can decrypt before promising a history policy.
- A host wants to leave. Transfer ownership to a consenting member or close the group. During the pilot, keep the host in place until a supported transfer completes. Handle account deletion through the existing deletion process with an explicit orphan-group test.
- A report hides an invitation. Remove it from search, direct public reads, profile lists and request creation. Preserve evidence for authorised moderation. Blocking prevents fresh contact. Explain that blocking alone does not remove someone from a shared trip.
- A planned departure passes, a flexible invitation goes stale or a group is cancelled. Stop new introductions server-side even if a cleanup task fails. Offer renewal only when permitted. No invented countdowns or fake active users.

## 5. Architecture and migration

**Recommendation.** Keep one personal Trip as the durable group and planning workspace. Add optional structured fellowship metadata. Give the public invitation its own allowlisted response and eligibility checks. Publishing an invitation must never publish the underlying itinerary. Use a separate collection later only if a fellowship needs to own multiple trips or maintain a permanent membership independent of travel.

### Existing constraints verified in the repository

- `backend/src/models/Trip.ts` already has optional dates, draft status, members, revision control, gallery visibility and moderation. It requires `tripDetails`. Before enabling creation, test a minimal non-empty draft against all consumers. If an itinerary is assumed, add an explicit draft variant and guards. Do not invent days, dates, prices or coordinates to satisfy renderers.
- `backend/src/services/gallery/explore.ts` already handles undated live trips, sorting them after dated ones. `publish.ts` requires a profile handle and changes trip visibility. Its unpublish path can retain an unlisted link. A fellowship invitation needs independent publication and revocation.
- `backend/src/models/TripJoinRequest.ts` supports a 280-character note, four statuses and one pending request per person per trip. `services/gallery/joinRequests.ts` already guards duplicate membership and the global cap. Extend those safeguards. Do not fork approval logic.
- `backend/src/models/User.ts` has a public profile handle and bio. Extend the profile with optional, controlled fields and public preview. Keep personal, agency and platform accounts isolated.

### Proposed data changes

| Location | Add or change |
|---|---|
| Trip.fellowship | Invitation text, region or theme, optional origin, approximate window, flexibility, budget range and currency, pace, tags, capacity, recruitment, publishedAt, renewedAt and expiresAt. Validate ranges and enums on the server. |
| Trip.members | Keep existing roles. Derive occupancy. Default public roster disclosure to off. Do not equate membership with confirmed travel or an expense participant. |
| TripJoinRequest | Add an optional source for fellowship versus legacy gallery and a terminal closed state if needed. Preserve old rows and evaluate every client enum before rollout. Distinguish closed from host decline. |
| User.profile | Optional languages, interests, pace and coarse home city with explicit visibility. Keep account email and phone outside public projections. |
| Discovery indexes | Start with recruitment, expiry and stable sort keys for personal records. Measure query plans against realistic pilot data before adding compound indexes for each filter. |
| Outcome records | After the pilot begins, store voluntary per-member trip confirmation separately from ratings. Deduplicate by trip and member. Keep raw responses private. |

### Proposed API contract

Register new routes using the existing Express conventions. Paths below are relative to the API base. Keep the old gallery endpoints and response shapes available.

| Operation | Proposed contract | Guard |
|---|---|---|
| Create | POST /fellowships → private personal draft and trip ID | Personal session, idempotency key, validated input |
| Edit | PATCH /fellowships/:id → revised draft or invitation | Owner, baseRev, conflict response on stale writes |
| Publish or change recruitment | POST /fellowships/:id/recruitment with requested action | Owner, valid transition, handle, moderation, expiry and capacity |
| Browse | GET /fellowships and GET /fellowships/:id | Public summary only, block-aware for signed-in users, no raw Trip response |
| Introduce and decide | Reuse itinerary router /:id/join-request and /:id/join-requests/:requestId/approve, decline and block | Resolve eligibility from the stored trip and request source. Retain personal guard, owner guard, withdrawal, per-account limits and pending uniqueness. |
| My activity | Authenticated account-scoped list of outgoing requests and host actions, using current reads where sufficient | Return receipts for closed or hidden groups without returning private content |
| Apply a plan | Extend the existing itinerary workflow to apply a reviewed proposal to an existing trip ID | Permitted role, baseRev, idempotent write, no membership or visibility replacement |

For the first pilot, a fellowship and a legacy public gallery listing are mutually exclusive on a trip. Keep old public trips on their existing routes. Do not silently turn hosts into recruiters. For an existing private plan, offer an explicit invitation preview after the owner checks who already has access, what members can see and how many places remain. Defer conversion of already-published trips until independent sharing and revocation are tested. A copied route never inherits recruitment, members, requests, money, messages or private details.

## 6. Codebase work by area

All paths below are relative to the repository. New modules are proposals. Reuse existing patterns and avoid a parallel auth, chat or planning stack.

| Area | Existing files or directories | Work |
|---|---|---|
| Backend domain | backend/src/models/Trip.ts, User.ts, TripJoinRequest.ts | Add optional fields, validation, transition tests and legacy fixtures. Protect all readers of incomplete drafts. |
| Public reads | backend/src/services/gallery/{explore,projection,publish,traveler,clone,reports}.ts | Extract shared moderation and block predicates. Add services/fellowships for recruitment, discovery and public projection. Keep invitation data out of old clones, public shares, exports and agency results. |
| Requests | backend/src/routes/itinerary.routes.ts, controllers/joinRequests.controller.ts, services/gallery/joinRequests.ts, schemas/gallery.schema.ts | Share request lifecycle with a server-selected eligibility policy. Persist request source, recheck capacity atomically, handle approval failure and reconcile interrupted claims. |
| Membership and conversation | backend/src/services/collab/{access,members,invites,chatKeys,presence,polls,decisions}.ts | Enforce capacity and revocation across entry paths. Verify commenter capabilities. Use existing decisions and polls. Keep initial join access least-privileged. |
| Web entry | frontend/src/App.tsx, components/Hero.tsx, components/Navbar.tsx, pages/Landing.tsx, pages/Auth.tsx | Add /fellowships/new and /fellowships/:id. Preserve /plan, /explore/:tripId and /dashboard. Validate same-site return destinations and restore unfinished actions after authentication. |
| Web discovery | frontend/src/pages/Explore.tsx, GalleryTrip.tsx, TravelerProfile.tsx, Profile.tsx, components/gallery/JoinRequestDialog.tsx, types/gallery.ts | Create a dedicated fellowship card, detail and form with typed responses. Reuse reporting and introductions. Keep legacy trip views. Replace relationship-type filters on the fellowship surface with availability and compatibility. |
| Web group | frontend/src/pages/Dashboard.tsx, TripPlanner.tsx, components/dashboard, components/wizard | Add requests and a conversation-first group view. Read planning defaults from agreed fields. Trace generation and save calls before wiring “Apply to this journey”. Keep private creation working. |
| Mobile | mobile/src/app/(app)/index.tsx, create.tsx, trips.tsx, my-trip/, trip/, mobile/src/navigation/tabs.ts, components/JoinSheet.tsx, api/explore.ts, api/joinRequests.ts | Add matching discovery, creation, request status, group links and empty states. Keep old clients on legacy payloads. Route unsupported actions to authenticated web equivalents without putting tokens in URLs. |
| Agencies | frontend/src/pages/AgencyApply.tsx, Agencies.tsx, Explore.tsx, Landing.tsx, pages/agency/, mobile/src/app/(app)/agency/ | Move commercial discovery to a labelled partner area. Preserve existing accounts, links, proposals and ongoing enquiries. Keep partner data outside personal group APIs. |
| Documentation | README.md, docs/feature-list.md and existing milestone roadmaps | Update current product purpose when rollout is approved. Retain previous milestone documents as history. Document new state rules, flags and rollback ownership. |

## 7. Partner workflow

Fix the contradictory entry states early. Defer the full onboarding rebuild until groups demonstrate a need for paid help.

| Actual state | Show one coherent next step |
|---|---|
| Status unavailable | “We couldn't check partner access” and Retry. Avoid claiming applications are paused. |
| Workspace disabled | Explain availability and hide dead sign-in and application actions. |
| Invite only, workspace enabled | Invitation instructions and existing partner sign-in. Hide open-application promises. |
| Applications open | Agency name, work email and contact number only if needed. Verify email, save draft, display pending status and review expectations. |
| Approved | Time-limited activation link, account setup, profile preview and first published service. Keep commercial tools within the partner workspace. |
| More information needed or declined | Private status and a specific correction or support path. No directory publication before approval. |

Later, a group can choose “Get help with transport or a guide”. Preview exactly what will be shared. An authorised traveller selects providers and explicitly sends a brief. Use the existing enquiry and proposal workflow. Never hand over the member list, group chat, exact locations or contacts by default. An agency never becomes a group member through an enquiry.

## 8. Delivery order and acceptance gates

| Order | Deliverable | Acceptance gate |
|---|---|---|
| 0. Baseline | Run web, mobile and backend with isolated fixtures for empty, populated, hidden, blocked, full and offline states. Trace every draft reader, approval write, invite path and plan save. Record existing guest and legacy flows. | Demonstrate an itinerary-free draft can load safely or document exactly which consumers need guards. Verify old client response shapes. |
| 1. One complete journey | Behind a flag, let one host publish a flexible idea, a second account find it and introduce themselves, and the host approve them. Open the existing group conversation. Add withdrawal, decline, block, report and capacity handling in this slice. | Two accounts can exchange messages without creating an itinerary. A third account cannot read private data. No dead end after authentication. |
| 2. Make it the front door | Home, Discover, profile preview, My journeys, attention states, empty and error states. Isolate partner entry points. Add mobile discovery and request parity. | A guest can explain what a fellowship is, find an appropriate group or start one, and locate a pending request without guidance. |
| 3. Decide and plan | Connect polls, decisions, manual planning and optional AI to the same trip. Complete mobile group and creation flow. | Applying or rejecting a plan preserves the original trip ID, roster, access, chat and votes. Concurrent edits prompt review. |
| 4. Travel and return | Close recruitment, support cancellation and departure, retain accounting, add private confirmations and fresh invitations. | No stale recruitment, unintended public recap or inherited membership. Test removal and ownership transitions on web and mobile. |
| 5. Pilot and expand | Recruit real hosts in one reachable region and date range. Observe group formation before widening geography or adding partner services. | Review reciprocal conversations, confirmed journeys, unmet searches, host response times and safety incidents before expansion. |

### First implementation ticket

Prove the riskiest assumption with a failing integration test. Create a private personal Trip with an invitation and no generated days. Publish just the invitation. Read it as a guest. Request and approve as two different personal accounts. Verify the original trip is still private, the accepted member can participate in discussion and a stranger cannot read it. Verify legacy gallery, clone and share endpoints disclose nothing. Then build only the UI needed to repeat that sequence. This test decides whether the proposed single-Trip design is safe before a broad redesign.

### Test and release checklist

- Extend gallery join, projection, explore, publish and clone tests. Add fellowship eligibility, expiry, privacy and transition tests. Cover missing dates, invalid ranges, time zones, hidden records, agency tenants, duplicate submissions and two approvals for the last place.
- Extend collaboration access, invite, membership, chat key and router coverage tests. Include owner transfer, blocked users, revoked sessions, history access and stale revision handling. Verify the personal owner can see requests but applicants cannot enumerate each other.
- Run two-account browser and mobile journeys with a third unauthorised observer. Test keyboard navigation, screen-reader labels, mobile widths, reconnect, refresh, authentication return, deep links, AI failure, expense history and empty versus failed discovery.
- Run `npm run test:backend`, `npm run typecheck --workspace=frontend`, `npm run typecheck:mobile` and `npm run verify` in an isolated checkout. The verify script includes builds. Inspect generated assets before committing. Record results separately at implementation time.
- Deploy additive backend reads first. Use separate server-controlled switches for creation, public recruitment and the new default navigation. Start with an internal cohort. No bulk conversion or destructive migration. Keep the existing gallery and private planner reachable.
- Rollback drill: disable new publications and discovery, reject new applications consistently, preserve existing member access and pending receipts, restore old navigation and keep a direct link to existing groups. Never roll back to a client that crashes on draft records. Monitor errors and reconcile orphaned approvals before reopening.

## 9. Validate the idea before scaling

Start with a single region where the team can personally recruit hosts. Bengaluru weekends are an illustrative example. Invite 10–15 prospective travellers for observed sessions, including beginners and experienced hosts. Ask “You have a free weekend and nobody to go with. What would you do here?” Avoid explaining the interface. Then ask what strangers can see, what happens after sending a note and how they would leave.

| Signal | Definition | Decision it informs |
|---|---|---|
| Useful discovery | Searches returning at least one eligible invitation divided by searches, excluding outages | Concentrate recruitment or broaden search flexibility |
| Introductions | Unique visitors submitting a request divided by unique eligible detail viewers | Improve clarity, compatibility or trust cues |
| Host responsiveness | Median time to a decision and fraction still pending after 48 hours | Improve reminders or expire inactive listings |
| Reciprocal conversation | Approved introductions where the host and newcomer each send a group message within 72 hours | Test the welcome prompt and first shared decision |
| Confirmed journey | Distinct journeys with independent confirmation by at least two participants, including a member who joined through discovery | Evaluate whether strangers actually travelled together |
| Safety and quality | Reports, blocks, rapid departures, cancellations and unresolved cases per active group, with human review | Decide whether to pause expansion or strengthen controls |

Use event IDs, timestamps and coarse cohorts. Never capture message bodies, application notes, precise locations or chat keys in analytics. Separate insufficient supply from poor conversion. If people cannot find groups, recruit hosts before tuning ranking. If they find groups but hesitate, interview them before adding features. If they connect but never settle dates, improve decisions and commitments before expanding agency tooling.
