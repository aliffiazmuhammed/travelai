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
