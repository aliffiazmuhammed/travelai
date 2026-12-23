import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canApplicationHoldWorkspace,
  canApproveApplication,
  generateApplicationStatusToken,
  isEmailVerificationTokenUsable,
  mintEmailVerificationToken,
  normalizeEmailVerificationToken,
  projectApplicantStatus,
} from './platform/applicationTracking.js';
import {
  isActivationTokenUsable,
  mintActivationToken,
  projectActivationPreview,
} from './agency/activation.js';
import {
  assertTripCanCancel,
  assertTripMutableForDates,
  assertTripStatusTransition,
  reconcileDateSpanWithItinerary,
} from './itinerary/tripLifecycle.js';
import {
  buildGroupHelpBrief,
  sendGroupHelpSchema,
} from './itinerary/groupHelp.js';
import {
  buildEmptyResultAlternatives,
  rankEligibleFellowships,
} from './fellowshipRanking.js';

/**
 * Phase 39 / Issue #32: combined M8 multi-user & cross-phase regression checks.
 * Runs dependency-free in CI alongside `npm run test:backend` (which has no
 * MongoDB service). Full stateful host/applicant/outsider session checks run in
 * `backend/scripts/fellowshipJourney.test.ts` against an isolated loopback DB.
 */

test('M8 regression: agency onboarding enforces separate verification, no self-verify, and single-use activation', () => {
  const statusToken = generateApplicationStatusToken();
  const proofToken = mintEmailVerificationToken();
  const activationToken = mintActivationToken();

  assert.notEqual(statusToken, proofToken);
  assert.notEqual(proofToken, activationToken);
  // Tracking hex token is not accepted as a mailbox proof format.
  assert.equal(normalizeEmailVerificationToken(proofToken), proofToken);

  const now = new Date('2027-01-10T00:00:00.000Z');
  const expires = new Date(now.getTime() + 3600_000);
  // Unverified pending cannot be approved.
  assert.equal(canApproveApplication({ status: 'pending', emailVerifiedAt: null }), false);
  // Verified pending can be approved.
  assert.equal(canApproveApplication({ status: 'pending', emailVerifiedAt: now }), true);
  // Changing email invalidates the old proof token.
  assert.equal(
    isEmailVerificationTokenUsable({ email: 'a@agency.in', expiresAt: expires }, 'b@agency.in', now),
    false
  );
  // Pending/rejected rows never hold workspaces.
  assert.equal(canApplicationHoldWorkspace({ status: 'pending', agencyId: 'x' }), false);
  assert.equal(canApplicationHoldWorkspace({ status: 'rejected', agencyId: 'x' }), false);
  // Internal reviewer fields are stripped from applicant status.
  const status = projectApplicantStatus({
    name: 'Trail Co',
    email: 'a@agency.in',
    phone: '+919876543210',
    status: 'rejected',
    decisionNote: 'INTERNAL SECRET',
    agencyId: 'secret-agency',
    createdAt: now,
  });
  assert.equal('decisionNote' in status, false);
  assert.equal('agencyId' in status, false);

  // Replayed activation links fail.
  assert.equal(isActivationTokenUsable({ expiresAt: expires, usedAt: now }, now), false);
  assert.equal(
    'temporaryPassword' in
      projectActivationPreview({
        agency: { name: 'Trail Co', slug: 'trail-co' },
        user: { email: 'a@agency.in' },
        expiresAt: expires,
      }),
    false
  );
});

test('M8 regression: cancelled and completed groups lock state, dates, and duration reconciliation', () => {
  assert.throws(() => assertTripStatusTransition('ongoing', 'draft'));
  assert.throws(() => assertTripStatusTransition('completed', 'planned'));
  assert.throws(() => assertTripStatusTransition('planned', 'ongoing', new Date()));
  assert.throws(() => assertTripMutableForDates({ status: 'planned', cancelledAt: new Date() }));
  assert.throws(() => assertTripMutableForDates({ status: 'completed' }));
  assert.throws(() => assertTripCanCancel({ status: 'completed' }));
  assert.equal(reconcileDateSpanWithItinerary('2027-05-01', '2027-05-03', 3).status, 'matched');
  assert.equal(reconcileDateSpanWithItinerary('2027-05-01', '2027-05-02', 4).status, 'shorter_dates');
});

test('M8 regression: ranking, empty alternatives, and group help privacy stay consistent', () => {
  const ranked = rankEligibleFellowships(
    [
      { id: 'new-weak', month: '2027-11', origin: 'Delhi', pace: 'fast', createdAt: '2027-02-01' },
      { id: 'old-strong', month: '2027-04', origin: 'Pune', pace: 'moderate', createdAt: '2026-12-01' },
    ],
    { from: '2027-04', to: '2027-05', origin: 'Pune', pace: 'moderate' },
    1,
    2
  );
  assert.deepEqual(
    ranked.items.map((item) => item.id),
    ['old-strong', 'new-weak']
  );
  assert.ok(buildEmptyResultAlternatives({ from: '2027-04', currency: 'INR' }).length >= 2);

  const brief = buildGroupHelpBrief({
    title: 'Spiti trip alice@example.com',
    members: [{ userId: 'u1', name: 'Alice Secret' }] as any,
    tripDetails: {
      destination: 'Spiti Valley',
      day_by_day_itinerary: [{ day: 1, activities: [{ name: 'Private Camp 9' }] }],
    } as any,
  });
  const json = JSON.stringify(brief);
  assert.equal(json.includes('Alice'), false);
  assert.equal(json.includes('alice@example.com'), false);
  assert.equal(json.includes('Private Camp'), false);
  assert.throws(() =>
    sendGroupHelpSchema.parse({
      confirmShare: false,
      agencySlugs: ['trail-co'],
      contactName: 'Host',
      contactEmail: 'host@example.com',
    })
  );
});
