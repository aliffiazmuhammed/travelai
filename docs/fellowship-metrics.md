# Fellowship funnel metrics (Phase 28)

## Purpose
Measure the core fellowship formation funnel with coarse, privacy-safe server events stored in `FellowshipMetricEvent`.

## Events & deduplication
| Event | Dedupe key | Key fields |
|---|---|---|
| `discovery_search` | `search:<uuid>` | `cohort`, `resultCount`, `outcome` (`matched` / `empty`). Failed searches are never recorded. |
| `introduction_submitted` | `intro:<requestId>` | `cohort`, `tripId` |
| `host_response` | `resp:<requestId>` | `cohort`, `tripId`, `outcome` (`approved` / `declined`), rounded `responseHours` |
| `reciprocal_conversation` | `recip:<requestId>` | `cohort`, `tripId` (fires once when both host and newcomer send a non-system message within 72 hours of approval) |

## Data handling & forbidden fields
- `sanitizeMetricPayload` strictly allowlists fields.
- **Never collected:** message bodies, application notes, traveller handles, emails, phone numbers, exact coordinates, search text, or encryption keys.
- **Cohort granularity:** `YYYY-MM` only.
- **Bot/system exclusion:** `@TravelAI` bot replies and cancellation host notices are excluded from reciprocal-conversation detection.
- **Retention:** TTL index automatically removes metric events after **90 days** (`expireAfterSeconds: 7776000`).

## Pilot funnel report (#41)

One read-only report turns the recorded events into the four pilot numbers from [product-requirements.md](product-requirements.md#p1--decide-whether-to-open-one-region). It reports aggregate counts only. No user, trip or request identifiers appear in the output.

### How to run

**CLI** (needs `MONGODB_URI` in `backend/.env`; defaults to the last 30 days):

```bash
npm run metrics:fellowship --workspace=backend
npm run metrics:fellowship --workspace=backend -- --from=2026-12-01 --to=2026-12-31
npm run metrics:fellowship --workspace=backend -- --from=2026-12-01 --json
```

**Admin API** (platform-admin session only, behind `requirePlatformAdmin` and `protectPlatform`, same as the other `/api/admin` routes):

```
GET /api/admin/fellowship-metrics?from=2026-12-01&to=2026-12-31
```

`from` and `to` accept ISO dates. A bare `YYYY-MM-DD` end date covers that whole UTC day. Future or reversed ranges are rejected with `400`. `asOf` is the moment the report runs, and the 48h and 72h windows are measured against it.

### What each number means

Each ratio is placed in the range by the time of its denominator event.

| Target | Numerator / denominator | Events used |
|---|---|---|
| Matched searches ≥70% | `matched` searches / all recorded searches in range. Empty results count. Failed searches are never recorded. | `discovery_search` |
| Introductions answered within 48h ≥80% | Introductions with a host decision (approve or decline) within 48h / introductions submitted in range at least 48h before `asOf` | `introduction_submitted` joined to `host_response` by request id |
| Two-way conversations within 72h ≥60% | Approvals with a `reciprocal_conversation` / approvals in range at least 72h before `asOf` | `host_response` (`approved`) joined to `reciprocal_conversation` by request id |
| Groups confirming a next step ≥2 | **Not computable.** No funnel event records a host and newcomer confirming an agreed date or next step. The PRD measures this through independent follow-up, so record it manually in the [pilot report](fellowship-pilot-report.md). The report returns `status: "not_computable"`. | none |

Rows still inside their window are left out and counted in `awaitingWindow`. A ratio with an empty denominator reports `insufficient_data` (rate `null`), not 0%.

### Caveats (also printed with every report)
- `responseHours` is stored rounded to the nearest hour, so a reply up to 48h29m counts as within 48 hours.
- Withdrawn introductions have no metric event and count as unanswered. Review withdrawals separately.
- Repeated searches by the same traveller are not de-duplicated. Review them separately.
- Events are deleted after 90 days. A range that starts earlier than that gets an extra caveat because its start is incomplete.
