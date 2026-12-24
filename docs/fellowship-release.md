# Internal fellowship release and rollback

This rehearsal uses synthetic travellers on loopback. It does not approve an external rollout. The switches apply to everyone who can reach a backend, so use an access-restricted environment for an internal cohort. Hiding navigation alone gives no access protection.

The engineer running the internal release owns rollback, checks each instance and records the outcome. Support owns communication with affected travellers. Before a shared deployment, record the named engineer, backup, build ID and previous switch values in the release log. No production operator or pilot cohort has been appointed by this rehearsal.

## Switches

All three default to true. Remove old false overrides or explicitly set them to true in the backend environment. Restart or redeploy **every** instance after changes. Check the uncached `GET /api/fellowships/config` response on each instance. Creation also requires a member limit of at least two. Reload the browser after a change. Active tabs refresh settings every 30 seconds and on focus.

| Backend variable | Response field | What it controls |
| --- | --- | --- |
| `ENABLE_FELLOWSHIP_CREATION` | `enabled` | Creating and editing private ideas |
| `ENABLE_FELLOWSHIP_RECRUITMENT` | `recruitment` | Discovery, publication, renewal, new introductions, approval and fellowship invite links |
| `ENABLE_FELLOWSHIP_NAVIGATION` | `navigation` | My Journeys and fellowship promotion in Explore |

The homepage is static. Its links always lead to discovery and creation. The destination pages check availability before displaying data or accepting drafts. The navigation switch controls My Journeys and Explore promotion. It does not revoke access. To pause discovery, set recruitment to false. To pause new ideas, set creation to false.

## Rehearse and roll back

1. For an isolated rollback rehearsal, explicitly set all three switches to false. Deploy compatible reads first. Verify a saved private itinerary from My trips and open the legacy gallery at `/explore`. Keep the planner at `/plan`.
2. In the restricted environment enable creation, then recruitment, then navigation. Use separate sessions for a host, a second traveller and an outsider. Publish a draft, accept the second traveller and exchange messages. Leave the outsider pending. Record the trip ID and request ID without copying messages or credentials.
3. If access leaks, approvals misbehave or earlier plans disappear, stop recruitment immediately and restore navigation. Disable creation too if drafts or edits are affected. Drain old workers and verify the settings on each replacement. Keep the compatible backend and private routes deployed. Do not drop data, republish invitations or bulk-close requests.
4. Verify signed-out search and public details return 404. Stale publish, renew, apply, approve and fellowship link requests must fail without changing seats or link uses. Creation and edits return 404 when creation is off. Existing hosts may still pause or close, decline and manage safety. Applicants can withdraw. Closing is a separate host decision that ends pending requests.
5. Verify both members can open `/dashboard` and `/fellowships/<id>/chat`. The outsider must be denied chat but can read their own receipt at `/fellowships/<id>` after signing in. The public invitation itself is unavailable. Check a legacy plan again with a client that omits `ideas=1`.
6. Restore only after the cause is resolved. Review existing open invitations first. Re-enabling recruitment makes eligible ones visible again without a new round. Enable navigation last.

## Interrupted approval

Keep recruitment off during investigation. Check the member list and the applicant’s receipt before retrying. Wait at least 30 seconds after the last claim update and refresh both the host queue and the applicant’s receipt. These reads reconcile abandoned claims. An existing member should show approved. A valid uncommitted claim returns to pending. A closed round or block can end it instead. Never add a duplicate member or manually clear a claim. If the views still disagree, escalate the trip ID, request ID, revision, time and response status to the rollback owner. Retry once only after recruitment is restored and the request is still pending with a free seat.

## Repeat locally

Run `npm run verify`, `npm run typecheck:mobile` and `npm run test:fellowship --workspace=backend` from the repository root. The last command needs a local `mongod` and starts a disposable database. It exercises both sides of an interrupted approval and changes flags only inside the test process.

For the optional browser rehearsal, build the frontend, then set `PREVIEW_ROLLBACK=1` for the journey command only. Use the printed host, applicant and outsider URLs. The outsider's receipt is at the printed URL without `/chat`. POST to `http://127.0.0.1:5071/__finish` to advance from internal mode to rollback, wait for the next set of URLs, then reload. POST again to finish and check the test result. Each phase times out after ten minutes.

## Production launch checklist

`render.yaml` carries the launch flags. These steps need an operator with access to the Render dashboard and the production database. Record who ran each step and when in the release log.

1. **Domain.** Confirm the production domain, point it at the Render service, and set `FRONTEND_URL` to its exact origin (no trailing slash). Add `ALLOWED_EXTRA_ORIGINS` only if a second domain serves the app.
2. **Secrets.** Set every `sync: false` value in the dashboard: `MONGODB_URI`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `CLOUDINARY_URL`, `RESEND_API_KEY` and `EMAIL_FROM`. `EMAIL_FROM` must use a domain verified in Resend.
3. **Plan.** Confirm the service runs on the paid `starter` plan, not `free`.
4. **Migrations.** Against the production database, run each script with `--dry-run` first where it supports it, read the output, then run it for real: `npm run migrate:members --workspace=backend`, `npm run migrate:trip-visibility --workspace=backend` and `npm run migrate:account-realms --workspace=backend`. If `migrate:account-realms` reports legacy agency memberships, stop and choose a flag with the product owner. `--purge-legacy-memberships` deletes data.
5. **Never seed production.** Do not run `seed:gallery` or `seed:directory` against the production database.
6. **Admin.** Run `npm run bootstrap:platform-admin --workspace=backend -- --email <ops address>` with the production `MONGODB_URI`. The temporary password is printed once. Sign in at `/admin`, set a new password and open the reports queue.
7. **Health.** After the deploy, check `GET /api/health` shows `platform.enabled: true`, `agency.enabled: false` and `receiptStorage.durable: true`. Health has no email field, so confirm email by requesting a password reset for a test account. Check `GET /api/fellowships/config` shows `enabled`, `recruitment` and `navigation` as true.
8. **Record.** Paste the checked `/api/health` and `/api/fellowships/config` responses, without secrets, into `docs/fellowship-pilot-report.md` with the date and build ID.
