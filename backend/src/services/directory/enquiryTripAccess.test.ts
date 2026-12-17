import assert from 'node:assert/strict';
import { test } from 'node:test';
import AgencyEnquiry from '../../models/AgencyEnquiry.js';
import Trip from '../../models/Trip.js';
import TripInvite from '../../models/TripInvite.js';
import { revokeTripInvite } from '../collab/invites.js';
import {
  acceptEnquiryTripAccess,
  getEnquiryTripAccess,
  grantEnquiryTripAccess,
} from './enquiryTripAccess.js';

const lead = {
  _id: '000000000000000000000001',
  userId: '000000000000000000000002',
  agencyId: '000000000000000000000003',
  tripId: '000000000000000000000004',
  status: 'won',
};

test('a planner cannot grant access and another traveller cannot accept it', async (t) => {
  const stranger = '000000000000000000000005';
  const findLead = t.mock.method(AgencyEnquiry, 'findOne', (filter: object) => {
    assert.deepEqual(filter, { _id: lead._id, userId: stranger, status: 'won' });
    return { lean: async () => null };
  });

  await assert.rejects(grantEnquiryTripAccess({
    enquiryId: lead._id, agencyId: lead.agencyId, actorId: stranger, actorRole: 'planner', role: 'viewer',
  }), { statusCode: 403 });
  assert.equal(findLead.mock.callCount(), 0);
  await assert.rejects(acceptEnquiryTripAccess({ enquiryId: lead._id, userId: stranger }), { statusCode: 404 });
});

test('a Won lead shows waiting, pending, expired and joined from actual access', async (t) => {
  const members: { userId: string }[] = [];
  const expiresAt = new Date(Date.now() + 60_000);
  let invite: { expiresAt: Date; role: string } | null = null;
  t.mock.method(Trip, 'findOne', () => ({
    select: () => ({ lean: async () => ({ _id: lead.tripId, members }) }),
  }));
  t.mock.method(TripInvite, 'findOne', () => ({ select: () => ({ lean: async () => invite }) }));

  assert.equal(await getEnquiryTripAccess({ ...lead, status: 'quoted' }), undefined);
  assert.deepEqual(await getEnquiryTripAccess(lead), { status: 'waiting' });
  invite = { expiresAt, role: 'commenter' };
  assert.deepEqual(await getEnquiryTripAccess(lead), { status: 'pending', expiresAt, role: 'commenter' });
  invite = null;
  assert.deepEqual(await getEnquiryTripAccess({ ...lead, tripAccessInviteExpiresAt: expiresAt }), { status: 'expired' });
  members.push({ userId: lead.userId });
  assert.deepEqual(await getEnquiryTripAccess(lead), { status: 'joined', tripId: lead.tripId });
});

function mockRedemption(t: import('node:test').TestContext) {
  const trip = {
    _id: lead.tripId,
    members: [] as Array<{ userId: string; role: string }>,
    appliedEnquiryInviteHashes: [] as string[],
  };
  const invite = {
    _id: '000000000000000000000006',
    enquiryId: lead._id,
    recipientId: lead.userId,
    tripId: lead.tripId,
    role: 'commenter',
    tokenHash: 'invite-hash',
    expiresAt: new Date(Date.now() + 60_000),
    acceptedBy: [] as string[],
  };
  const state = { revoked: false, failWrite: false, beforeClaim: () => {} };
  const active = () => !state.revoked && invite.expiresAt > new Date();
  t.mock.method(AgencyEnquiry, 'findOne', () => ({
    lean: async () => ({ ...lead, tripAccessInviteExpiresAt: invite.expiresAt }),
  }));
  t.mock.method(Trip, 'findOne', () => ({ select: () => ({ lean: async () => trip }) }));
  t.mock.method(TripInvite, 'findOne', () => ({ select: () => ({ lean: async () => active() ? invite : null }) }));
  t.mock.method(TripInvite, 'findOneAndUpdate', async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
    if (!('$addToSet' in update)) {
      if (invite.acceptedBy.length) return null;
      state.revoked = true;
      return invite;
    }
    state.beforeClaim();
    assert.equal(filter.revokedAt, null);
    assert.equal(filter.recipientId, lead.userId);
    assert.ok(filter.expiresAt);
    if (!active()) return null;
    invite.acceptedBy = [lead.userId];
    return invite;
  });
  const addMember = t.mock.method(Trip, 'updateOne', async (filter: Record<string, unknown>, update: {
    $push: { members: { userId: string; role: string } };
    $addToSet: { appliedEnquiryInviteHashes: string };
  }) => {
    assert.deepEqual(filter.appliedEnquiryInviteHashes, { $ne: invite.tokenHash });
    assert.ok(invite.acceptedBy.includes(lead.userId));
    if (state.failWrite) throw new Error('temporary trip write failure');
    if (trip.appliedEnquiryInviteHashes.includes(invite.tokenHash)) return { modifiedCount: 0 };
    trip.members.push(update.$push.members);
    trip.appliedEnquiryInviteHashes.push(update.$addToSet.appliedEnquiryInviteHashes);
    return { modifiedCount: 1 };
  });
  return { invite, trip, state, addMember };
}

const request = { enquiryId: lead._id, userId: lead.userId };

test('concurrent acceptance joins once and removal does not revive the invitation', async (t) => {
  const { trip } = mockRedemption(t);
  const joined = { status: 'joined', tripId: lead.tripId };
  assert.deepEqual(await Promise.all([
    acceptEnquiryTripAccess(request),
    acceptEnquiryTripAccess(request),
  ]), [joined, joined]);
  assert.deepEqual(trip.members.map(({ userId, role }) => ({ userId, role })), [
    { userId: lead.userId, role: 'commenter' },
  ]);
  trip.members.length = 0;
  await assert.rejects(acceptEnquiryTripAccess(request), { statusCode: 409 });
  assert.equal(trip.members.length, 0);
});

test('the intended traveller can retry after a failed trip write', async (t) => {
  const { state, trip } = mockRedemption(t);
  state.failWrite = true;
  await assert.rejects(acceptEnquiryTripAccess(request), /temporary trip write failure/);
  assert.equal(trip.members.length, 0);
  state.failWrite = false;
  assert.deepEqual(await acceptEnquiryTripAccess(request), { status: 'joined', tripId: lead.tripId });
});

for (const reason of ['expired', 'revoked'] as const) {
  test(`an invitation ${reason} before the claim grants no membership`, async (t) => {
    const { state, invite, addMember } = mockRedemption(t);
    state.beforeClaim = () => {
      if (reason === 'expired') invite.expiresAt = new Date(0);
      else state.revoked = true;
    };
    await assert.rejects(acceptEnquiryTripAccess(request), { statusCode: 410 });
    assert.equal(addMember.mock.callCount(), 0);
  });
}

test('revocation and acceptance contend on the same account-bound invite', async (t) => {
  const { invite, state } = mockRedemption(t);
  await acceptEnquiryTripAccess(request);
  await assert.rejects(revokeTripInvite(lead.tripId, invite._id), { statusCode: 404 });
  assert.equal(state.revoked, false);
});
