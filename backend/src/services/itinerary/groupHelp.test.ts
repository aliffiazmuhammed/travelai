import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGroupHelpBrief,
  buildGroupHelpMessage,
  GROUP_HELP_EXCLUDED_FIELDS,
  GROUP_HELP_MAX_PROVIDERS,
  sendGroupHelpSchema,
} from './groupHelp.js';

/**
 * Phase 32 / Issue #19: group-to-agency help request privacy invariants.
 * - Minimal brief never leaks roster, emails, phones, chat, or exact logistics.
 * - No enquiry can pass schema validation without explicit `confirmShare: true`.
 * - Providers are capped at 3 per send and strictly validated.
 */

test('buildGroupHelpBrief excludes roster, contacts, chat, and day-by-day itinerary', () => {
  const brief = buildGroupHelpBrief({
    title: 'Munnar weekend contact alice@example.com +919876543210',
    startDate: new Date('2027-02-10T00:00:00.000Z'),
    endDate: new Date('2027-02-12T00:00:00.000Z'),
    members: [
      { userId: 'u1', role: 'owner', name: 'Alice Secret' },
      { userId: 'u2', role: 'editor', name: 'Bob Secret' },
      { userId: 'u3', role: 'viewer', name: 'Carol Secret' },
    ] as any,
    tripDetails: {
      destination: 'Munnar, Kerala',
      travel_style: 'Slow nature',
      day_by_day_itinerary: [
        { day: 1, activities: [{ name: 'Secret Hotel 42 Main St' }] },
        { day: 2, activities: [{ name: 'Private Cabin Gate #7' }] },
      ],
    } as any,
  });

  assert.equal(brief.destination, 'Munnar, Kerala');
  assert.equal(brief.durationDays, 2);
  assert.equal(brief.partySize, 3);
  assert.equal(brief.travelStyle, 'Slow nature');
  assert.deepEqual(brief.dateWindow, {
    start: '2027-02-10',
    end: '2027-02-12',
    flexible: false,
  });
  assert.deepEqual(brief.excluded, GROUP_HELP_EXCLUDED_FIELDS);

  const serialized = JSON.stringify(brief);
  for (const secret of [
    'Alice',
    'Bob',
    'Carol',
    'alice@example.com',
    '9876543210',
    'Secret Hotel',
    'Private Cabin',
    'u1',
  ]) {
    assert.equal(serialized.includes(secret), false, `brief must not leak ${secret}`);
  }
});

test('buildGroupHelpBrief sanitizes emails and phones out of titles', () => {
  const brief = buildGroupHelpBrief({
    title: 'Ladakh trek host@example.com +91 98765 43210',
  });
  assert.equal(brief.destination.includes('@'), false);
  assert.equal(brief.destination.includes('98765'), false);
  assert.match(brief.destination, /Ladakh trek/);
  assert.equal(brief.dateWindow.flexible, true);
  assert.equal(brief.partySize, 1);
});

test('buildGroupHelpMessage omits dates and party size when unchecked', () => {
  const brief = buildGroupHelpBrief({
    title: 'Coorg retreat',
    startDate: new Date('2027-03-01T00:00:00.000Z'),
    endDate: new Date('2027-03-04T00:00:00.000Z'),
    members: [{ userId: 'u1' }, { userId: 'u2' }] as any,
  });

  const msg = buildGroupHelpMessage(brief, {
    includeDates: false,
    includePartySize: false,
    note: 'Looking for homestay suggestions.',
  });
  assert.equal(msg.includes('2027-03-01'), false);
  assert.equal(msg.includes('Group size:'), false);
  assert.match(msg, /Dates are flexible right now/);
  assert.match(msg, /homestay suggestions/);
  assert.match(msg, /No roster, contact list, chat, or detailed itinerary/);
  assert.ok(msg.length >= 20 && msg.length <= 1500);
});

test('sendGroupHelpSchema requires explicit confirmShare: true and caps providers', () => {
  const valid = {
    confirmShare: true,
    agencySlugs: ['alpine-ridge', 'slow-trails'],
    contactName: 'Asha Rao',
    contactEmail: 'asha@example.com',
  };
  assert.equal(sendGroupHelpSchema.parse(valid).agencySlugs.length, 2);

  assert.throws(() =>
    sendGroupHelpSchema.parse({ ...valid, confirmShare: false })
  );
  assert.throws(() => {
    const { confirmShare: _omit, ...withoutConfirm } = valid;
    return sendGroupHelpSchema.parse(withoutConfirm);
  });
  assert.throws(() =>
    sendGroupHelpSchema.parse({ ...valid, agencySlugs: [] })
  );
  assert.throws(() =>
    sendGroupHelpSchema.parse({
      ...valid,
      agencySlugs: Array.from({ length: GROUP_HELP_MAX_PROVIDERS + 1 }, (_, i) => `agency-${i}`),
    })
  );
  assert.throws(() =>
    sendGroupHelpSchema.parse({ ...valid, shareRoster: true })
  );
});
