import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRepeatIdeaPayload, evaluateJourneyOutcome } from './journeyOutcome.js';

test('evaluateJourneyOutcome requires two independent confirmations including a discovery joiner', () => {
  // Host alone does not qualify.
  assert.deepEqual(
    evaluateJourneyOutcome([{ userId: 'host', confirmed: true, joinedViaDiscovery: false }]),
    { confirmedCount: 1, qualified: false }
  );

  // Two non-discovery friends do not qualify for discovery-journey outcome.
  assert.deepEqual(
    evaluateJourneyOutcome([
      { userId: 'host', confirmed: true, joinedViaDiscovery: false },
      { userId: 'friend', confirmed: true, joinedViaDiscovery: false },
    ]),
    { confirmedCount: 2, qualified: false }
  );

  // Duplicate rows for the same user count once.
  assert.deepEqual(
    evaluateJourneyOutcome([
      { userId: 'joiner', confirmed: true, joinedViaDiscovery: true },
      { userId: 'joiner', confirmed: true, joinedViaDiscovery: true },
    ]),
    { confirmedCount: 1, qualified: false }
  );

  // Host + discovery joiner qualifies once even with more confirmations.
  assert.deepEqual(
    evaluateJourneyOutcome([
      { userId: 'host', confirmed: true, joinedViaDiscovery: false },
      { userId: 'joiner', confirmed: true, joinedViaDiscovery: true },
      { userId: 'third', confirmed: true, joinedViaDiscovery: false },
    ]),
    { confirmedCount: 3, qualified: true }
  );

  // Declined confirmation does not count.
  assert.deepEqual(
    evaluateJourneyOutcome([
      { userId: 'host', confirmed: true, joinedViaDiscovery: false },
      { userId: 'joiner', confirmed: false, joinedViaDiscovery: true },
    ]),
    { confirmedCount: 1, qualified: false }
  );
});

test('buildRepeatIdeaPayload creates a private owner-only draft with no inherited state', () => {
  const payload = buildRepeatIdeaPayload(
    {
      title: 'Coorg Autumn Walk',
      fellowship: {
        destination: 'Coorg',
        introduction: 'Old intro',
        capacity: 5,
      },
      tripDetails: { trip_title: 'Coorg Autumn Walk', day_by_day_itinerary: [{ day: 1 }] },
    },
    'owner-1',
    '000000000000000000000123'
  ) as Record<string, unknown>;

  assert.equal(payload.isIdeaDraft, true);
  assert.equal(payload.visibility, 'private');
  assert.equal(payload.isPublic, false);
  assert.equal(payload.status, 'draft');
  assert.equal('expenses' in payload, false);
  assert.equal('participants' in payload, false);
  assert.equal('recruitment' in payload, false);
  assert.equal('confirmedDatePolls' in payload, false);
  assert.equal((payload.members as Array<unknown>).length, 1);
});
