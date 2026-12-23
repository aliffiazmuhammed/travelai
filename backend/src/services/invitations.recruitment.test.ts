import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertPlanCanRecruit, enablePlanRecruitmentSchema } from './invitations.js';
import { buildClonedTripDraft } from './gallery/clone.js';

test('assertPlanCanRecruit accepts eligible private draft and planned trips', () => {
  const base = {
    workspace: 'personal',
    visibility: 'private',
    isPublic: false,
    shareId: null,
    publishedAt: null,
    members: [{ userId: 'u1', role: 'owner' }, { userId: 'u2', role: 'commenter' }],
  };
  assert.doesNotThrow(() => assertPlanCanRecruit({ ...base, status: 'draft' }, 4));
  assert.doesNotThrow(() => assertPlanCanRecruit({ ...base, status: 'planned' }, 2));
});

test('assertPlanCanRecruit rejects gallery-published, shared, agency, active, and undersized trips', () => {
  const base = {
    workspace: 'personal',
    visibility: 'private',
    isPublic: false,
    shareId: null,
    publishedAt: null,
    status: 'planned',
    members: [{ userId: 'u1', role: 'owner' }, { userId: 'u2', role: 'commenter' }],
  };
  const rejected = [
    { ...base, visibility: 'public' },
    { ...base, publishedAt: new Date() },
    { ...base, isPublic: true },
    { ...base, shareId: 'abc123' },
    { ...base, visibility: 'unlisted' },
    { ...base, workspace: 'agency', agencyId: 'a1' },
    { ...base, status: 'ongoing' },
    { ...base, status: 'completed' },
    { ...base, fellowship: { destination: 'Coorg' } },
    { ...base, moderation: { hiddenAt: new Date() } },
  ];
  for (const trip of rejected) {
    assert.throws(() => assertPlanCanRecruit(trip, 4));
  }
  // Capacity below current membership count
  assert.throws(() => assertPlanCanRecruit(base, 1));
});

test('enablePlanRecruitmentSchema defaults open to false (no accidental publication)', () => {
  const parsed = enablePlanRecruitmentSchema.parse({
    baseRev: 2,
    idea: {
      title: 'Coorg weekend',
      destination: 'Coorg',
      introduction: 'Two open spots for an easy weekend trip.',
      capacity: 4,
    },
  });
  assert.equal(parsed.open, false);
});

test('gallery clones never inherit recruitment or fellowship metadata', () => {
  const draft = buildClonedTripDraft(
    {
      _id: '64b000000000000000000201',
      title: 'Coorg',
      destination: 'Coorg',
      season: 'Winter',
      durationDays: 2,
      groupType: 'Group',
      summary: 'Summary',
      tags: ['hills'],
      publishedAt: '2026-10-01T00:00:00.000Z',
      publisher: { handle: 'host', name: 'Host' },
      dates: { exact: false },
      itinerary: { trip_title: 'Coorg', day_by_day_itinerary: [] } as any,
      customRoutes: [],
    },
    '64b0000000000000000000c3'
  ) as Record<string, unknown>;
  assert.equal(draft.visibility, 'private');
  assert.equal(draft.isPublic, false);
  assert.equal('fellowship' in draft, false);
  assert.equal('recruitment' in draft, false);
  assert.equal('members' in draft, false);
});
