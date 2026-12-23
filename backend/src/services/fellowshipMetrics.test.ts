import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  hasReciprocalConversation,
  recordDiscoverySearch,
  sanitizeMetricPayload,
} from './fellowshipMetrics.js';

test('sanitizeMetricPayload strips sensitive fields and uses a coarse cohort', () => {
  const payload = sanitizeMetricPayload({
    event: 'introduction_submitted',
    dedupeKey: 'intro:req-1',
    tripId: '64b000000000000000000201',
    occurredAt: new Date('2026-12-23T09:15:00Z'),
    body: 'secret chat text',
    message: 'application note',
    email: 'person@example.com',
    phone: '+919876543210',
    coordinates: [12.97, 77.59],
    key: 'base64-secret-key',
  });

  assert.equal(payload.cohort, '2026-12');
  assert.deepEqual(
    Object.keys(payload).sort(),
    ['cohort', 'dedupeKey', 'event', 'occurredAt', 'tripId']
  );
  assert.doesNotMatch(JSON.stringify(payload), /secret|application note|example\.com|98765|12\.97|base64/);
});

test('recordDiscoverySearch excludes failed searches from supply metrics', async () => {
  const recorded = await recordDiscoverySearch({
    searchId: 'outage-1',
    resultCount: 0,
    failed: true,
  });
  assert.equal(recorded, false);
});

test('hasReciprocalConversation requires both host and newcomer real replies within 72 hours', () => {
  const approvedAt = new Date('2026-12-01T10:00:00Z');
  const h = (hours: number) => new Date(approvedAt.getTime() + hours * 3_600_000);

  // One-sided reply does not qualify.
  assert.equal(
    hasReciprocalConversation({
      approvedAt,
      hostId: 'host',
      newcomerId: 'joiner',
      messages: [{ userId: 'host', createdAt: h(2), e2ee: true, body: 'iv.ct' }],
    }),
    false
  );

  // System bot or cancellation notice does not count as a real reply.
  assert.equal(
    hasReciprocalConversation({
      approvedAt,
      hostId: 'host',
      newcomerId: 'joiner',
      messages: [
        { userId: 'host', createdAt: h(1), bot: true, body: 'bot' },
        { userId: 'host', createdAt: h(2), e2ee: false, body: 'This trip was cancelled by the host.' },
        { userId: 'joiner', createdAt: h(3), e2ee: true, body: 'iv.ct' },
      ],
    }),
    false
  );

  // Reply after 72-hour window does not qualify.
  assert.equal(
    hasReciprocalConversation({
      approvedAt,
      hostId: 'host',
      newcomerId: 'joiner',
      messages: [
        { userId: 'host', createdAt: h(2), e2ee: true, body: 'iv.ct' },
        { userId: 'joiner', createdAt: h(73), e2ee: true, body: 'iv.ct' },
      ],
    }),
    false
  );

  // Both host and newcomer reply with real messages inside 72h -> qualifies.
  assert.equal(
    hasReciprocalConversation({
      approvedAt,
      hostId: 'host',
      newcomerId: 'joiner',
      messages: [
        { userId: 'host', createdAt: h(2), e2ee: true, body: 'iv.ct' },
        { userId: 'joiner', createdAt: h(12), e2ee: true, body: 'iv.ct' },
      ],
    }),
    true
  );
});
