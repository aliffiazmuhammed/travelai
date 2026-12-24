import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import AccountDeletionRequest from '../../models/AccountDeletionRequest.js';
import PasswordResetToken from '../../models/PasswordResetToken.js';
import PlatformAudit from '../../models/PlatformAudit.js';
import Trip from '../../models/Trip.js';
import TripChatKeyBackup from '../../models/TripChatKeyBackup.js';
import TripJoinRequest from '../../models/TripJoinRequest.js';
import User from '../../models/User.js';
import UserBlock from '../../models/UserBlock.js';
import {
  ERASED_DISPLAY_NAME,
  eraseTravellerAccount,
  listDeletionRequests,
  resolveDeletionRequest,
} from './deletionRequests.js';

/**
 * #38: the operator queue for account deletion requests.
 *
 * Models are stubbed at the boundary, so these exercise the real decisions:
 * pending first, one decision per request, an audit row per decision, and
 * what "completed" does to the account and its trips.
 */

const USER_ID = new mongoose.Types.ObjectId().toString();
const FRIEND_ID = new mongoose.Types.ObjectId().toString();
const OTHER_ID = new mongoose.Types.ObjectId().toString();
const REQUEST_ID = new mongoose.Types.ObjectId().toString();
const ACTOR_ID = new mongoose.Types.ObjectId().toString();

const query = (value: any): any =>
  Object.assign(Promise.resolve(value), {
    select: () => query(value),
    lean: () => Promise.resolve(value),
    sort: () => query(value),
  });

const models: Array<[any, string]> = [
  [AccountDeletionRequest, 'aggregate'],
  [AccountDeletionRequest, 'findOne'],
  [AccountDeletionRequest, 'findOneAndUpdate'],
  [User, 'findOne'],
  [User, 'updateOne'],
  [Trip, 'find'],
  [Trip, 'updateOne'],
  [Trip, 'updateMany'],
  [PasswordResetToken, 'deleteMany'],
  [TripJoinRequest, 'deleteMany'],
  [UserBlock, 'deleteMany'],
  [TripChatKeyBackup, 'deleteMany'],
  [PlatformAudit, 'create'],
];
const originals = models.map(([model, key]) => [model, key, model[key]] as const);

let audits: any[];
let calls: Record<string, any[]>;
let pendingRow: any;

const record =
  (name: string, result: any = { deletedCount: 0, modifiedCount: 1 }) =>
  async (...args: any[]) => {
    (calls[name] ??= []).push(args);
    return result;
  };

const member = (userId: string, role: string, joinedAt: string) => ({
  userId: new mongoose.Types.ObjectId(userId),
  role,
  joinedAt: new Date(joinedAt),
});

test.beforeEach(() => {
  audits = [];
  calls = {};
  pendingRow = {
    _id: new mongoose.Types.ObjectId(REQUEST_ID),
    userId: new mongoose.Types.ObjectId(USER_ID),
    email: 'sam@example.com',
    name: 'Sam',
    reason: 'Moving on',
    status: 'pending',
    requestedAt: new Date('2026-12-01T10:00:00.000Z'),
  };
  (AccountDeletionRequest as any).findOne = () => query(pendingRow);
  (AccountDeletionRequest as any).findOneAndUpdate = (filter: any, update: any) => {
    (calls.claim ??= []).push([filter, update]);
    return query({ ...pendingRow, ...update.$set });
  };
  (User as any).findOne = () =>
    query({ _id: USER_ID, accountType: 'personal', avatarUrl: '/uploads/avatar-1.png' });
  (User as any).updateOne = record('userUpdate');
  (Trip as any).find = () => query([]);
  (Trip as any).updateOne = record('tripUpdate');
  (Trip as any).updateMany = record('ledgerRename');
  (PasswordResetToken as any).deleteMany = record('resetTokens');
  (TripJoinRequest as any).deleteMany = record('joinRequests');
  (UserBlock as any).deleteMany = record('blocks');
  (TripChatKeyBackup as any).deleteMany = record('keyBackups');
  (PlatformAudit as any).create = async (input: any) => {
    audits.push(input);
    return input;
  };
});

test.after(() => {
  for (const [model, key, original] of originals) model[key] = original;
});

const noFiles = {
  purgeTrip: async (trip: any) => {
    (calls.purged ??= []).push(String(trip._id));
  },
  deleteAvatar: async (url: unknown) => {
    (calls.avatar ??= []).push(url);
  },
  closeInvitations: async (userId: string) => {
    (calls.order ??= []).push('closeInvitations');
    (calls.closed ??= []).push(userId);
  },
};

// ---------------------------------------------------------------------------
// Listing

test('the queue lists pending requests first and pages the rest', async () => {
  const pipelines: any[] = [];
  (AccountDeletionRequest as any).aggregate = async (pipeline: any[]) => {
    pipelines.push(pipeline);
    if (pipeline.some((stage) => stage.$group)) {
      return [
        { _id: 'pending', count: 3 },
        { _id: 'completed', count: 2 },
        { _id: 'rejected', count: 1 },
      ];
    }
    return [pendingRow];
  };

  const result = await listDeletionRequests({ status: 'all', page: 2, limit: 2 });

  const listing = pipelines.find((pipeline) => pipeline.some((stage: any) => stage.$sort));
  const sort = listing.find((stage: any) => stage.$sort).$sort;
  assert.deepEqual(Object.keys(sort).slice(0, 1), ['pendingFirst']);
  assert.deepEqual(listing.find((stage: any) => stage.$skip), { $skip: 2 });
  assert.deepEqual(listing.find((stage: any) => stage.$limit), { $limit: 2 });
  assert.deepEqual(result.totals, { pending: 3, completed: 2, rejected: 1 });
  assert.equal(result.total, 6);
  assert.equal(result.totalPages, 3);
  assert.equal(result.requests[0]._id, REQUEST_ID);
  assert.equal(result.requests[0].userId, USER_ID);
  assert.equal(result.requests[0].email, 'sam@example.com');
  assert.equal(result.requests[0].requestedAt, '2026-12-01T10:00:00.000Z');
});

test('a status filter narrows the listing and its total', async () => {
  const pipelines: any[] = [];
  (AccountDeletionRequest as any).aggregate = async (pipeline: any[]) => {
    pipelines.push(pipeline);
    return pipeline.some((stage) => stage.$group)
      ? [{ _id: 'pending', count: 3 }, { _id: 'rejected', count: 1 }]
      : [];
  };

  const result = await listDeletionRequests({ status: 'rejected', page: 1, limit: 25 });

  const listing = pipelines.find((pipeline) => pipeline.some((stage: any) => stage.$sort));
  assert.deepEqual(listing[0], { $match: { status: 'rejected' } });
  assert.equal(result.total, 1);
  assert.equal(result.totalPages, 1);
});

// ---------------------------------------------------------------------------
// Decisions

test('rejecting closes the request with the note and audits it without touching the account', async () => {
  const result = await resolveDeletionRequest(
    { actorId: ACTOR_ID, requestId: REQUEST_ID, decision: 'rejected', note: ' Shared trips need a new owner first ' },
    noFiles
  );

  assert.equal(result.request.status, 'rejected');
  const [filter, update] = calls.claim[0];
  assert.equal(filter.status, 'pending');
  assert.equal(update.$set.status, 'rejected');
  assert.equal(update.$set.note, 'Shared trips need a new owner first');
  assert.equal(String(update.$set.reviewedBy), ACTOR_ID);
  assert.equal(calls.userUpdate, undefined);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'account.deletion_rejected');
  assert.equal(String(audits[0].targetId), USER_ID);
  assert.equal(audits[0].metadata.requestId, REQUEST_ID);
});

test('completing erases the account, closes the request and audits the summary', async () => {
  const result = await resolveDeletionRequest(
    { actorId: ACTOR_ID, requestId: REQUEST_ID, decision: 'completed' },
    noFiles
  );

  assert.equal(result.request.status, 'completed');
  assert.equal(calls.userUpdate.length, 1);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'account.deletion_completed');
  assert.equal(audits[0].metadata.requestId, REQUEST_ID);
  assert.equal(audits[0].metadata.tripsDeleted, 0);
});

test('a request that is already closed cannot be decided again', async () => {
  pendingRow.status = 'completed';
  await assert.rejects(
    resolveDeletionRequest(
      { actorId: ACTOR_ID, requestId: REQUEST_ID, decision: 'rejected', note: 'No' },
      noFiles
    ),
    (error: any) => error.statusCode === 409
  );
  assert.equal(calls.userUpdate, undefined);
  assert.equal(audits.length, 0);
});

test('a malformed or unknown request id is a 404', async () => {
  await assert.rejects(
    resolveDeletionRequest({ actorId: ACTOR_ID, requestId: 'nope', decision: 'completed' }, noFiles),
    (error: any) => error.statusCode === 404
  );
  (AccountDeletionRequest as any).findOne = () => query(null);
  await assert.rejects(
    resolveDeletionRequest({ actorId: ACTOR_ID, requestId: REQUEST_ID, decision: 'completed' }, noFiles),
    (error: any) => error.statusCode === 404
  );
});

test('losing a race to another operator is a 409, not a second audit row', async () => {
  (AccountDeletionRequest as any).findOneAndUpdate = () => query(null);
  await assert.rejects(
    resolveDeletionRequest(
      { actorId: ACTOR_ID, requestId: REQUEST_ID, decision: 'rejected', note: 'Dup' },
      noFiles
    ),
    (error: any) => error.statusCode === 409
  );
  assert.equal(audits.length, 0);
});

// ---------------------------------------------------------------------------
// What "completed" does to the account

test('erasure anonymises the account, signs it out and frees the email', async () => {
  await eraseTravellerAccount(USER_ID, noFiles);

  const [filter, update] = calls.userUpdate[0];
  assert.equal(String(filter._id), USER_ID);
  assert.equal(filter.accountType, 'personal');
  assert.equal(update.$set.email, `deleted-${USER_ID}@deleted.invalid`);
  assert.equal(update.$set.name, ERASED_DISPLAY_NAME);
  assert.equal(update.$set.status, 'disabled');
  assert.equal(update.$set.marketingOptIn, false);
  assert.match(update.$set.password, /^\$2[aby]\$/);
  assert.deepEqual(update.$inc, { tokenVersion: 1 });
  for (const field of ['avatarUrl', 'profile', 'googleId', 'travelStyle', 'chatPubKey', 'chatPubKeys', 'keyBackup']) {
    assert.ok(field in update.$unset, `${field} must be cleared`);
  }
  assert.deepEqual(calls.avatar, ['/uploads/avatar-1.png']);
  assert.equal(calls.resetTokens.length, 1);
  assert.equal(calls.joinRequests.length, 1);
  assert.equal(calls.blocks.length, 1);
  assert.equal(calls.keyBackups.length, 1);
});

test('erasure renames the traveller in every shared expense ledger', async () => {
  await eraseTravellerAccount(USER_ID, noFiles);

  const [filter, update, options] = calls.ledgerRename[0];
  assert.equal(String(filter['participants.userId']), USER_ID);
  assert.deepEqual(filter.workspace, { $ne: 'agency' });
  assert.equal(update.$set['participants.$[erased].name'], ERASED_DISPLAY_NAME);
  assert.equal(String(options.arrayFilters[0]['erased.userId']), USER_ID);
});

test('erasure deletes solo trips and hands shared trips to the next member', async () => {
  const solo = { _id: 'solo', members: [member(USER_ID, 'owner', '2026-01-01')] };
  const shared = {
    _id: 'shared',
    visibility: 'public',
    isPublic: true,
    shareId: 'abc',
    members: [
      member(USER_ID, 'owner', '2026-01-01'),
      member(OTHER_ID, 'viewer', '2026-01-02'),
      member(FRIEND_ID, 'editor', '2026-01-03'),
    ],
  };
  const joined = {
    _id: 'joined',
    visibility: 'public',
    members: [member(FRIEND_ID, 'owner', '2026-01-01'), member(USER_ID, 'editor', '2026-01-02')],
  };
  let filter: any;
  (Trip as any).find = (input: any) => {
    (calls.order ??= []).push('findTrips');
    filter = input;
    return query([solo, shared, joined]);
  };

  const summary = await eraseTravellerAccount(USER_ID, noFiles);

  assert.deepEqual(filter.workspace, { $ne: 'agency' });
  // Hosted fellowship invitations close while they still own the trips.
  assert.deepEqual(calls.closed, [USER_ID]);
  assert.deepEqual(calls.order, ['closeInvitations', 'findTrips']);
  assert.deepEqual(calls.purged, ['solo']);
  assert.equal(summary.tripsDeleted, 1);
  assert.equal(summary.tripsTransferred, 1);
  assert.equal(summary.tripsKept, 1);

  // Only the trip the traveller owned changes; the one they joined is left alone.
  assert.equal(calls.tripUpdate.length, 1);
  const [tripFilter, update] = calls.tripUpdate[0];
  assert.equal(tripFilter._id, 'shared');
  const roles = Object.fromEntries(
    update.$set.members.map((row: any) => [String(row.userId), row.role])
  );
  // The editor outranks the earlier viewer, so the editor becomes owner.
  assert.equal(roles[FRIEND_ID], 'owner');
  assert.equal(roles[OTHER_ID], 'viewer');
  // The erased traveller stays on the roster so expenses and comments resolve.
  assert.equal(roles[USER_ID], 'viewer');
  assert.equal(update.$set.visibility, 'private');
  assert.equal(update.$set.isPublic, false);
  assert.ok('publishedAt' in update.$unset);
  assert.ok('shareId' in update.$unset);
});

test('erasing an account that is not a personal account is a 404', async () => {
  (User as any).findOne = () => query(null);
  await assert.rejects(
    eraseTravellerAccount(USER_ID, noFiles),
    (error: any) => error.statusCode === 404
  );
  assert.equal(calls.userUpdate, undefined);
});
