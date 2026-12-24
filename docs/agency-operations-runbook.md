# Agency Workspace and Platform Admin — Operations runbook and launch policies

Companion to `agency-a9-test-plan.md`; the public directory and enquiry flow are
covered by `docs/milestone-9-test-plan.md`. This is the operating manual for the
Agency Workspace (A1-A9) plus the platform admin console (PA0-PA5): onboarding,
support, backups/retention/deletion, rollback, directory moderation and the
feature-flag kill switches. Realm and migration details live in
`docs/roadmap-platform-admin.md`, `docs/agency-identity-migration.md` and
`docs/platform-admin-test-plan.md`.

---

## 1. Feature flag and kill switch

The whole workspace sits behind one flag: `AGENCY_WORKSPACE_ENABLED`. It defaults to `false`; the production blueprint sets it to `true` after A9 local verification (commit `158fbcf`).

- **false (environment default and kill switch)** — every route under `/api/agency` answers `404 Not
  Found`, exactly like an unknown path. The workspace is not advertised and
  cannot be probed. The frontend probes the public `/api/health` payload and
  hides every agency entry point automatically; no frontend deploy is needed
  to hide the product.
- **true** — the workspace is live: `/api/agency/status` reports
  `{ workspace: 'agency', milestone, writesEnabled }`.

**Kill-switch procedure (dark launch / emergency):**

1. Set `AGENCY_WORKSPACE_ENABLED=false` and restart the backend.
2. Verify `GET /api/agency/status` and any `/api/agency/...` route answer 404,
   and `GET /api/health` reports `agency.enabled: false`.
3. The frontend hides the agency surface on next load without a deploy.

**Turning it back on** restores the exact same data: no rows are deleted by
the gate. Re-enable, restart, then run the smoke pair
(`scripts/smoke-a9-security.mts` and `scripts/smoke-a8.mts`) before
announcing.

The platform admin console has its own flag, `PLATFORM_ADMIN_ENABLED`
(default `false`). When false, `/api/admin/*` answers `404` and the SPA renders
`/admin` as unavailable; `/api/health` reports `platform.enabled: false`.

**Platform kill switch:** set `PLATFORM_ADMIN_ENABLED=false` and restart. This
cuts off platform sign-in and every admin route without touching personal or
agency data. The last platform session is inert while the flag is off. Re-enable
and verify `GET /api/admin/overview` with a fresh platform sign-in before
announcing.

**Rollback plan (deploy-level):** redeploy the previous commit. A1-A9 shipped no
schema-destructive migration, so agency rollback alone needs no data repair. For
PA0-PA4, the realm split *does* change identity rows; roll back the flags first
and restore the pre-migration backup as described in
`docs/agency-identity-migration.md` §7. Never run a half-rolled-back deploy with
`AGENCY_WORKSPACE_ENABLED` on.

---

## 2. Environment configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `AGENCY_WORKSPACE_ENABLED` | `false` | Master feature gate (§1). The production blueprint sets `true`; use `false` as the kill switch. |
| `PLATFORM_ADMIN_ENABLED` | `false` | Platform console gate (§1). Keep `false` until the first super-admin is bootstrapped; `false` is also the emergency kill switch. |
| `AGENCY_OPS_KEY` | *(unset)* | Break-glass secret for `PATCH /api/agency/:id/plan`. The admin console is now the normal path; keep the key unset unless an operator needs the legacy route during an incident. |
| `AGENCY_PLAN_TIERS` | starter {seats 3, monthlyExports 10, storageMb 100} | JSON map of plan tiers. Used by quota and seat checks. |
| `AGENCY_PLAN_DEFAULT` | `starter` | Tier applied to agencies without an override. |
| `AGENCY_PROPOSAL_TTL_DAYS` | `30` (max 90) | Default lifetime of a public proposal share link. |
| `AGENCY_CHROME_PATH` | auto-detect | Chrome/Edge binary for HTML→PDF. Without a browser, export jobs fail retryably (503) and the UI offers Retry. |
| `AGENCY_PDF_RENDERER_URL` | *(unset)* | Base URL of a Gotenberg renderer. When set, exports POST the document to `/forms/chromium/convert/html` and no local browser is needed. Development and CI keep using local Chrome. |
| `AGENCY_PDF_RENDERER_USERNAME` / `AGENCY_PDF_RENDERER_PASSWORD` | *(unset)* | HTTP basic auth for the renderer. Set both or neither; a publicly reachable renderer must set both. |
| `AGENCY_PDF_RENDERER_TIMEOUT_MS` | `120000` | Per-attempt render timeout. One automatic retry absorbs a 502/503 while a sleeping renderer starts. |
| `AGENCY_PDF_RENDERER_RETRY_DELAY_MS` | `25000` | How long to wait before the single 502/503 retry. A sleeping free-tier renderer boots in ~50–60s, so a short retry just burns the second attempt. `0` disables the wait (tests). |
| `AGENCY_STORAGE_PROVIDER` | auto (Cloudinary when Cloudinary credentials exist, else local) | Where agency tenant bytes (brand assets, template sources/snapshots, export PDFs) live. `local` forces the file roots below even when Cloudinary is configured; `cloudinary` forces Cloudinary even without credentials (writes then fail loudly). |
| `AGENCY_ASSET_DIR` | `backend/agency-assets` | Local fallback store for brand assets (A3). |
| `AGENCY_TEMPLATE_DIR` | `backend/agency-templates` | Local fallback store for uploaded template sources, PDF design backgrounds and asset snapshots (A6/A6f). |
| `AGENCY_EXPORT_DIR` | `backend/agency-exports` | Local fallback store for rendered proposal PDFs (A5). |
| `AGENCY_EXPORT_SIGNING_SECRET` | falls back to `JWT_SECRET` | HMAC secret for signed export download URLs. |

Tenant bytes are Cloudinary-first: private raw uploads (`type: private`) that
are read back only through short-lived signed download URLs on
api.cloudinary.com — never the public CDN, never Basic auth. When the provider
is `local`, the three private file roots must never be served from a public
path; they are authorised per-request by the tenant guard and signed URLs,
never by URL guessability. `/api/health` reports the active choice as
`agencyStorage.provider`.

### 2A. Remote PDF renderer (hosts without Chrome)

Render's free Node runtime has no browser binary, so `AGENCY_CHROME_PATH` cannot
be satisfied there. Run Gotenberg as a second web service and point the API at
it:

1. **New → Existing Image** → `docker.io/gotenberg/gotenberg:8-chromium`, plan
   Free, port 3000, health check `/health`. No repository or build is involved.
2. Renderer environment: `API_ENABLE_BASIC_AUTH=true`,
   `GOTENBERG_API_BASIC_AUTH_USERNAME`, `GOTENBERG_API_BASIC_AUTH_PASSWORD`,
   `API_TIMEOUT=120s`, `CHROMIUM_DISABLE_JAVASCRIPT=true` (export documents carry
   no scripts, so this only removes attack surface).
3. App environment: `AGENCY_PDF_RENDERER_URL=https://<renderer>.onrender.com`
   plus the same username/password.
4. `GET /api/health` reports `agencyPdf.renderer` as `remote`, `chrome` or
   `none`. `none` means every export will 503 until this is fixed; the job stays
   retryable.

Free-tier caveats: 512 MB / 0.1 CPU, the service sleeps after 15 idle minutes,
and multiple free services share 750 instance hours per month. The first render
of the day waits 25s, retries, then has a fresh 120s attempt — so a normal cold
start converts into one slow export instead of an error. If a photo-heavy
template still exceeds the budget, upgrade the renderer only to a paid Starter
instance — the URL and credentials stay the same.

Render jobs run inside the API process. Interrupted jobs (redeploy, spin-down)
are recovered on boot and on the next export-history read: they become `failed`
with "The render was interrupted. Please retry the export." instead of hanging
in `rendering`.

### 2B. Pilot operations on the free tier

Free instance hours are shared per workspace and only count while a service is
running: **750/month against ~744 hours in a 31-day month**. Keeping both
services awake around the clock (~1,490 h) exceeds the quota and Render suspends
them, so keep only the app awake, and only during pilot hours.

**Keep the app awake.** Create a free HTTP monitor at cron-job.org pointing at
`https://<app>.onrender.com/api/health`, every 10 minutes, restricted to the
pilot window — e.g. `*/10 8-19 * * 1-6` in the job's configured timezone.
Twelve hours a day is ~372 h/month, which leaves room for the renderer and
redeploys. UptimeRobot's free plan also polls every 5 minutes but cannot limit
the window, so use it for alert contacts rather than for wake-ups. Never
self-ping: the app cannot keep itself up.

**Warm the renderer by hand before a demo or a first export.** Do not add the
renderer to the monitor — it is Chromium on 0.1 CPU / 512 MB and should stay
asleep between exports. Two to three minutes ahead, from any shell:

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://<app>.onrender.com/api/health
curl -u "$AGENCY_PDF_RENDERER_USERNAME:$AGENCY_PDF_RENDERER_PASSWORD" \
  -fsS -o /dev/null -w '%{http_code}\n' https://<renderer>.onrender.com/health
```

Both should print `200`. A warmed app also means the first visitor never sees
Render's "SERVICE WAKING UP" interstitial.

**Confirm the renderer is locked down.** Without credentials the health route
must answer `401`; a `200` means `API_ENABLE_BASIC_AUTH` was not actually
applied:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://<renderer>.onrender.com/health
```

---

## 3. Agency onboarding runbook

Prereqs: `AGENCY_WORKSPACE_ENABLED=true`, `PLATFORM_ADMIN_ENABLED=true`, a
renderer binary is installed, a plan tier is decided, and at least one platform
super-admin exists (§3A.1). Provisioning creates three separate rows in one
transaction-like flow: the `Agency`, the owner's **agency** account, and the
owner membership. It never converts or attaches a personal account.

1. **Provision the tenant.** Sign in at `/admin/login`, open **Agencies**, and
   use **Provision agency**. Enter the tenant name, slug (or leave it to
   generate), plan tier, optional billing contacts, owner email and owner name.
   The wizard warns if a personal or platform account already uses that email;
   the warning is informational - the new agency account is separate.
2. **Hand off credentials.** The success dialog shows the workspace URL,
   `ownerEmail` and a one-time `Tv!` temporary password. Copy them into the
   handoff channel and close the dialog; the password is not retrievable later.
   The owner signs in at `/agency/login?workspace=<slug>`, is forced to choose a
   new password, and lands in the tenant. The old temporary session is
   invalidated.
3. **Seats.** The owner/admin invites staff from Members/Settings. Seat
   capacity is enforced on invite; the platform admin can raise it from the
   tenant drawer (plan/override) or the owner can request an upgrade.
4. **Branding (A3).** Settings → Brand & Assets: agency name, contact,
   colours, logo/mascot uploads, fonts. Assets are private and tenant-scoped;
   a wrong file type/size is rejected at upload.
5. **Templates (A6).** Either keep the built-in brochure/internal templates,
   upload an HTML template (Settings → Templates), or upload the agency's
   finished **PDF design** and map its data slots. Choose brand assets and
   **preview against a real trip before activating a version** — the activation
   guard refuses unpinned versions. Admins can also open a version and use
   **Edit HTML** or **Edit layout** to save a correction as a new version; the
   base version's brand assets carry over and the old version stays pinned to
   its exports. For a PDF design: upload at its final page size, mark exactly
   one page to repeat for each itinerary day, and keep mapped images PNG/JPEG
   (WebP cannot be embedded by the PDF engine).
6. **First trip (A2).** Create a trip in the workspace; every member sees it,
   planners and above can edit, admins archive/restore.
7. **Client + quote (A4).** Add the client to the trip, save the quote
   (drafts are internal; publishing to the client needs an approval flow the
   owner defines).
8. **Export (A5).** Generate the client proposal from the trip; the job
   queues, renders (2 at a time), and appears in Export history. Download
   uses a signed, short-lived URL.
9. **Share (A7).** On a ready client export with a quote, create a share
   link; the client sees a public proposal page with only client-safe data.
10. **Hand-over.** Confirm the owner can complete steps 4-9 alone; log the
    agency in the support sheet (§4).

### 3.1 Plan/seat changes

- The normal path is the platform console: **Agencies → tenant → Plan**. It
  reuses the same tier table as the tenant service; blank override fields
  inherit the tier. Changes are audited as `agency.plan_changed` plus the
  tenant `plan.changed`.
- The secret-gated `PATCH /api/agency/:id/plan` (`x-travelai-ops`) remains a
  break-glass route only. Keep `AGENCY_OPS_KEY` unset unless an incident needs
  it.
- Seat exhaustion → invite fails with the current plan; raise `seats`.
- Monthly export exhaustion → new exports answer 409 until the 1st of the
  month; raise `monthlyExports` if the agency is healthy.

---

## 3A. Platform admin console operations

The console is a third realm at `/admin/login`. It never shares a cookie with the
personal or agency product, and it never reads tenant content (no trips, quotes,
clients or chat).

### 3A.1 Bootstrap the first super-admin

Run once from the backend host with database access:

```bash
cd backend
npm run bootstrap:platform-admin -- --email ops@example.com --name "Ops"
```

The command prints a `Tv!...` temporary password once. Store it in the
password manager, sign in at `/admin/login`, and replace it immediately. The
temporary session can only reach `/api/admin/auth/me`, `/password`, `/logout`
and `/csrf` until the change. Treat terminal output as a secret.

The command refuses to overwrite an existing platform account for that email.
Create additional super-admins from **Platform admins** in the console.

### 3A.2 Account recovery

- A platform admin who forgot a password uses another super-admin: **Platform
  admins → Reset password**. The reset returns a one-time password and forces a
  change.
- If every super-admin is locked out, bootstrap a new email with the CLI
  (existing rows are never overwritten), sign in, and disable the locked rows.
- If the last active super-admin would be disabled, the API returns `409`.
  Self-disable returns `400`. Create/promote another admin first.

### 3A.3 Tenant lifecycle

- **Suspend:** **Agencies → tenant → Suspend**. It immediately invalidates every
  agency session in that tenant, blocks login/context/tenant routes, and makes
  public proposal links fail closed (`404`). Personal accounts and other
  tenants are unaffected. The action is audited (`agency.suspended` plus the
  tenant `agency.suspended`).
- **Reactivate:** **Agencies → tenant → Reactivate**. Staff must sign in again;
  old tokens stay invalid by design.
- **Reset an agency password:** **Agencies → tenant → member → Reset password**.
  It returns a one-time `Tv!` password and forces a change. A personal account
  with the same email is untouched.
- **Plan/override:** **Agencies → tenant → Plan**. Blank fields inherit the
  tier; unknown tiers/fields and out-of-range overrides are `400`. Usage reads
  the effective plan immediately.
- **Members:** invite, change role, transfer owner, remove. The last owner
  cannot be removed or demoted (`409`). Owner transfer promotes the heir and
  demotes the previous owner to admin.
- **Tenant content is support-visible only to the tenant.** The console shows
  metadata, usage and platform audit; it cannot open a quote, trip or client.
  Escalate a content question to the tenant owner.

### 3A.4 Audit

`/admin/audit` filters platform events by action, target type/id, date and
literal search, with pagination and facets. Rows never contain passwords,
tokens, hashes or raw headers. Tenant-visible platform changes also appear in
the tenant's own audit (`plan.changed`, `member.*`, owner transfer, password
reset with `issuedByPlatform: true`). The admin viewer deliberately does not
expose tenant audit rows.

### 3A.5 Cutover and rollback

Use `docs/agency-identity-migration.md` for the full checklist. In short:

1. Back up; disable both flags; rehearse on a copy.
2. Run the migration (`--indexes-only` repairs indexes).
3. Bootstrap the first platform admin; enable `PLATFORM_ADMIN_ENABLED`.
4. Provision the pilot tenant; enable `AGENCY_WORKSPACE_ENABLED`.
5. Roll back by disabling both flags, redeploying the previous build and
   restoring the pre-migration backup. Do not attempt an in-place down-migration.

### 3A.6 Directory verification, delisting and the launch gate

These operations live in **Agencies → tenant → Public directory**. They act on
the public listing only; they never read or change trips, quotes or clients, and
`PLATFORM_ADMIN_ENABLED` must be on (otherwise every path under `/api/admin` is
`404`).

**Verification (badge only).**

- **Verify badge** stamps `verifiedAt` and shows the trust badge on the listing
  card and profile. **Remove badge** clears it.
- Verification never publishes and unverification never unpublishes. A verified
  agency can unpublish itself the same minute; the badge is not a substitute for
  the readiness checks.
- Only verify after a human has checked the identity, the about text and at
  least one package. The badge is a promise to travellers.

**Delisting a profile.**

- **Hide profile** requires a short reason. It disappears immediately from
  `/agencies`, every facet count, `/agencies/:slug`, the logo and cover routes
  and the enquiry form. The publish date is kept.
- **Restore profile** clears the moderation marker and returns the row to
  `published` when it had been published before, or to `draft` when it had not.
  The agency's own intent is never overwritten.
- Tell the agency what happened. The reason appears in their audit log
  (`profile.hidden` / `profile.restored`) and the platform trail
  (`directory.profile.hidden` / `.restored`).

**Delisting a package.**

- Use the package row in the same section. A hidden package leaves the public
  profile and the listing "from" price without changing its `draft`/`published`
  state, so **Restore** puts it back exactly where it was.
- A hidden package cannot be republished by the agency (`409`); support must
  restore it first. This is deliberate: an agency must not undo an ops decision
  by toggling publish.

**Reply time.** The "Usually replies in ~X h" line is computed automatically
from the median of the last 20 replies and stays hidden below 5 replied
enquiries. Nothing in the console sets it by hand; if it looks wrong, check the
inbox for very old unanswered-then-answered leads.

**Audit and rate limits.** Every verify/unverify/hide/restore writes one
platform audit row and one tenant audit row, and is behind
`platformWriteLimiter`. A repeated action is idempotent (`changed: false`) and
does not write a second row.

**Launch gate.** Read-only; run against the target database before announcing
the directory:

```bash
cd backend
npx tsx scripts/launch-gate-m9.mts
```

It checks three things and exits `1` while any fails:

1. at least five published, verified profiles on active agencies;
2. every one of those profiles has at least one published, non-hidden package
   with a price (so "from ₹…" is never a bluff);
3. at least one lead has been replied/quoted/won — the end-to-end test enquiry.

Re-run it after the last delisting or verification change. It writes nothing, so
it is safe against production.

### 3A.7 Traveller account deletion requests

Travellers ask for deletion from **Settings → Delete account**. The settings
page promises an email reply within **two business days**, so check the queue
every working day. Nothing is deleted when the traveller clicks; an operator
decides on **Deletion requests** (`/admin/deletion-requests`,
`GET /api/admin/deletion-requests`). Pending requests are listed first, oldest
first. Each request shows the email captured when it was filed: reply to that
address.

**Before you decide**

1. Open the account from the request (it links to **Accounts**) and confirm it
   is the traveller's personal account.
2. Reply from the support mailbox if anything needs confirming. Reject rather
   than complete if the person cannot be confirmed as the account owner.

**Reject** (`POST /api/admin/deletion-requests/:id/reject`, note required).
The account is not changed. The request closes as `rejected` with your note,
which is internal and never shown to the traveller. Their settings page says the
request was declined and lets them send a new one. Email them the reason.

**Complete** (`POST /api/admin/deletion-requests/:id/complete`, note
optional). The console asks you to type the email first. This cannot be undone.
In order:

1. **Trips only they are on** are deleted permanently with their comments,
   polls, decisions, invites, chat keys, receipts and photos (the same cascade
   as a purge from Recently deleted). Trips already in their trash are included.
2. **Shared trips they own** pass to the next member: the highest role first,
   then whoever joined earliest. The trip leaves the gallery and its share link
   stops working (`visibility: private`); the new owner can publish it again.
3. **Shared trips they joined** stay as they are. On every shared trip they stay
   on the roster as a viewer, so expenses, settlements, comments and decisions
   still add up. They show as "Deleted traveller".
4. **The account** keeps its id but is disabled and signed out on every device.
   Its name becomes "Deleted traveller", its email becomes
   `deleted-<id>@deleted.invalid` (so the real address can sign up again) and
   its password is replaced with an unknown one. The avatar file, handle, bio,
   travel style, Google link, chat keys, key backup and marketing permission are
   removed.
5. Their password reset links, pending join requests, block list entries (both
   directions) and per-trip chat key backups are deleted.
6. The request closes as `completed`.

Agency workspace trips are agency records and are never touched. Completion is
safe to retry: if it fails part way, run it again on the same pending request.

Every decision writes `account.deletion_completed` or
`account.deletion_rejected` to the platform audit trail with the request id and
note; a completion also records how many trips were deleted, transferred and
kept. After completing, email the traveller to confirm.

**What is kept**: the request row (the email captured when it was filed, the
reason and the decision) and the audit rows, as the record that the request was
handled. Database backups age out on the normal backup schedule (§5).

---

## 4. Support checklist

Run this when an agency reports trouble, in order.

1. **Scope.** `GET /api/agency/:id/usage` (agency owner/admin token) — seats,
   exports this month, storage. The platform console shows the same usage on
   **Agencies → tenant**. Compare against the plan; most "it stopped working"
   cases are a limit (409 monthly export quota, 409 seat limit, 409 storage
   quota, 429 hourly rate limits).
2. **Exports failing.** `GET /api/agency/:id/audit?action=export` — every job
   leaves `export.requested` / `export.completed` / `export.failed` with a
   stored error. Common causes:
   - 503 renderer not configured → set `AGENCY_PDF_RENDERER_URL` (preferred on
     hosts without a browser) or install Chrome and set `AGENCY_CHROME_PATH`;
     confirm with `/api/health` → `agencyPdf.renderer`. **PDF-design templates
     do not use the renderer** (pdf-lib merges in process), so they export even
     when `agencyPdf.renderer` is `none`.
   - 409 template/version no longer available → regenerate the export.
   - 409 snapshot unreadable → upload a new template version.
   - 409 PDF design/layout no longer matches its checksum → the stored
     background or slot map was altered; upload or re-map the design.
3. **Template upload rejected.** The validator output names the problem:
   disallowed tag/attribute, remote image source, `url()`/`@import`/`expression`
   in CSS, unknown Mustache token, >512KB source, >32MB asset snapshot. For a
   PDF design: >10 MiB, >20 pages, password-protected, rotated or cropped pages,
   a slot outside the page, a day token off the repeat page, an internal-only
   token in a client layout, or a WebP image mapped to a slot. Point the agency
   at the template contract in `agency-template-contract.md`.
4. **Share link dead.** Links expire (`AGENCY_PROPOSAL_TTL_DAYS`); the share
   panel revokes instantly. A revoked/expired link is 404/410 by design.
5. **Storage.** `GET /api/agency/:id/usage` `storageBytes` covers brand
   assets, template snapshots and unexpired exports. Deleting assets/templates
   frees space immediately (files are removed with the row).
6. **Escalation.** If a cross-tenant symptom is ever reported, treat as
   incident: kill-switch (§1) and run `scripts/smoke-a9-security.mts`.

---

## 5. Backups, retention and deletion policy

**Where data lives**

- MongoDB collections (all `agencyId`-scoped): `agencies`, `agencymembers`,
  `agencyassets`, `agencytemplates` (+versions), `agencyexports`,
  `agencyquotes`, `agencyclients`, `agencyinvites`, `agencyproposallinks`,
  `agencyaudits`, plus agency-workspace `trips`.
- Tenant bytes (brand assets, template sources, PDF design backgrounds and
  snapshots, export PDFs): with the Cloudinary provider these are private raw
  assets under `<CLOUDINARY_FOLDER>/agency/`; with the local provider they are
  the three private file roots (§2). Files are redundant copies of what the rows
  reference; the rows are the source of truth.

**Backups**

- Take `mongodump` of the database. With the local provider, also take a file
  backup of the three private roots **together** (rows reference files by
  server-generated key; a restore needs both). With the Cloudinary provider,
  enable the Cloudinary backup add-on for off-site retention — otherwise
  tenant bytes can only be regenerated (assets re-uploaded, exports
  re-rendered) since the rows alone cannot rebuild them.
- Suggested cadence: daily database dump with 30-day retention; local file
  roots follow the same schedule.

**Retention**

- Export PDFs expire **30 days** after creation (`EXPORT_RETENTION_DAYS`);
  expired rows stop counting toward storage and their signed URLs stop
  working. Physical deletion for expired exports (Cloudinary destroy or local
  file removal, per provider) is a maintenance job.
- Public proposal share links live up to **90 days** (default 30,
  `AGENCY_PROPOSAL_TTL_DAYS`); expired links are gone from client view.
- Audit rows currently have no automatic expiry — retain them; they are the
  compliance trail for plan changes, shares and exports.

**Deletion**

- Owner/admin "Recently deleted" (A2) soft-deletes trips; purge is permanent
  and owner-only.
- Traveller account deletion goes through the operator queue; §3A.7 lists
  exactly what completing a request removes and what it keeps.
- Asset/template deletion removes the row **and** its private file. Export
  deletion removes the row and file; a deleted export's signed URL 404s.
- Agency deletion (product roadmap): deletes members, scoped rows and the
  three private file subtrees keyed by the agency id.

---

## 6. Pilot acceptance checklist

Used by the simulated pilot script (`scripts/smoke-a9-pilot.mts`); run it
verbatim for the real pilot with 2-3 pilot agencies. For the platform-admin
path, §9.4 of `docs/platform-admin-test-plan.md` is the authoritative pilot
gate.

- [ ] Agency provisioned from `/admin/agencies` and owner onboarded without
      developer help or database edits.
- [ ] Plan set from the tenant drawer (or inherited from the tier); usage reads
      back correctly.
- [ ] Second member invited/joined within the seat limit; a third invite
      beyond seats is refused with an actionable message.
- [ ] Branding configured; logo/mascot/font assets uploaded and shown in
      preview.
- [ ] A trip is planned, edited and assigned; archive/restore works.
- [ ] Client added; quote saved as draft, then finalised.
- [ ] Client export renders a PDF with the agency brand and no internal
      cost/markup/prepared-by fields.
- [ ] Share link opens the public proposal; the page shows client-safe data
      only; revocation kills the link.
- [ ] Export quota, seat limit, storage quota and hourly rate limits all
      answer their documented 4xx with actionable messages.
- [ ] Audit trail contains the lifecycle (plan, export, share) entries.
- [ ] A cross-tenant probe (foreign trip/asset/export/share ids) answers 404.
