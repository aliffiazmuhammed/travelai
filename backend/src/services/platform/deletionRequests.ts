import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import AccountDeletionRequest, {
  type AccountDeletionRequestStatus,
} from '../../models/AccountDeletionRequest.js';
import PasswordResetToken from '../../models/PasswordResetToken.js';
import Trip from '../../models/Trip.js';
import TripChatKeyBackup from '../../models/TripChatKeyBackup.js';
import TripJoinRequest from '../../models/TripJoinRequest.js';
import User, { closeHostedInvitations } from '../../models/User.js';
import UserBlock from '../../models/UserBlock.js';
import type { DeletionRequestQueryInput } from '../../schemas/platformDeletionRequests.schema.js';
import { AppError } from '../../utils/AppError.js';
import { ROLE_RANK, type TripRole } from '../collab/access.js';
import { emitTripUpdated } from '../collab/presence.js';
import { purgeTripCascade } from '../itinerary/trash.js';
import { deleteAvatarFile } from '../user/avatar.js';
import { recordPlatformAudit } from './audit.js';

/**
 * Operator queue for account deletion requests (#38).
 *
 * Travellers file a request from `/settings` (C-08 / D-F); nothing is removed
 * until an operator decides here. A decision is one-way and audited:
 *
 * - **rejected** closes the request with an internal note. The account is
 *   untouched and the traveller may file a new request.
 * - **completed** erases the account first (see `eraseTravellerAccount`), then
 *   closes the request. The procedure is documented in
 *   `docs/agency-operations-runbook.md`.
 */

export type DeletionDecision = 'completed' | 'rejected';

/** The name an erased traveller shows under in shared trips. */
export const ERASED_DISPLAY_NAME = 'Deleted traveller';

export interface DeletionRequestRow {
  _id: string;
  userId: string;
  email: string;
  name?: string;
  reason?: string;
  status: AccountDeletionRequestStatus;
  requestedAt: string;
  reviewedAt?: string;
  note?: string;
}

export interface DeletionRequestList {
  requests: DeletionRequestRow[];
  status: DeletionRequestQueryInput['status'];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  totals: { pending: number; completed: number; rejected: number };
}

export interface ErasureSummary {
  tripsDeleted: number;
  tripsTransferred: number;
  tripsKept: number;
}

export interface ErasureDeps {
  purgeTrip: (trip: any) => Promise<void>;
  deleteAvatar: (url: unknown) => Promise<void>;
  closeInvitations: (userId: string) => Promise<void>;
}

const defaultDeps: ErasureDeps = {
  purgeTrip: purgeTripCascade,
  deleteAvatar: deleteAvatarFile,
  closeInvitations: closeHostedInvitations,
};

function iso(value: unknown): string | undefined {
  if (!value) return undefined;
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function toRow(request: any): DeletionRequestRow {
  const row: DeletionRequestRow = {
    _id: String(request._id),
    userId: String(request.userId),
    email: String(request.email ?? ''),
    status: request.status,
    requestedAt: iso(request.requestedAt) ?? new Date(0).toISOString(),
  };
  if (request.name) row.name = String(request.name);
  if (request.reason) row.reason = String(request.reason);
  const reviewedAt = iso(request.reviewedAt);
  if (reviewedAt) row.reviewedAt = reviewedAt;
  if (request.note) row.note = String(request.note);
  return row;
}

async function statusTotals(): Promise<DeletionRequestList['totals']> {
  const rows = await AccountDeletionRequest.aggregate<{ _id: string; count: number }>([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const totals = { pending: 0, completed: 0, rejected: 0 };
  for (const row of rows) {
    if (row._id in totals) totals[row._id as keyof typeof totals] = row.count;
  }
  return totals;
}

/**
 * Pending requests first, oldest first (the reply promise runs from the
 * request date); closed requests after them, most recently reviewed first.
 */
export async function listDeletionRequests(
  query: DeletionRequestQueryInput
): Promise<DeletionRequestList> {
  const status = query.status;
  const page = Math.max(1, Math.floor(Number(query.page) || 1));
  const limit = Math.min(Math.max(Math.floor(Number(query.limit) || 25), 1), 100);

  const [rows, totals] = await Promise.all([
    AccountDeletionRequest.aggregate([
      { $match: status === 'all' ? {} : { status } },
      {
        $addFields: {
          pendingFirst: { $cond: [{ $eq: ['$status', 'pending'] }, 0, 1] },
          queueOrder: {
            $cond: [
              { $eq: ['$status', 'pending'] },
              { $toLong: '$requestedAt' },
              { $multiply: [-1, { $toLong: { $ifNull: ['$reviewedAt', '$requestedAt'] } }] },
            ],
          },
        },
      },
      { $sort: { pendingFirst: 1, queueOrder: 1, _id: 1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ]),
    statusTotals(),
  ]);

  const total =
    status === 'all' ? totals.pending + totals.completed + totals.rejected : totals[status];

  return {
    requests: rows.map(toRow),
    status,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    totals,
  };
}

/**
 * The remaining member who takes over a shared trip: highest role first, then
 * whoever joined earliest.
 */
function successorOf(members: any[], userId: string): any | undefined {
  return members
    .filter((row) => String(row.userId) !== userId)
    .sort(
      (a, b) =>
        (ROLE_RANK[b.role as TripRole] ?? 0) - (ROLE_RANK[a.role as TripRole] ?? 0) ||
        new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime()
    )[0];
}

/**
 * What "completed" does to a personal account. Idempotent, so a retry after a
 * partial failure finishes the job.
 *
 * - Trips only this traveller belongs to are deleted with their comments,
 *   polls, keys, receipts and photos.
 * - Shared trips they owned pass to the next member (highest role, then
 *   earliest joined) and leave the gallery and share links. The traveller stays
 *   on the roster as a viewer, so expenses, comments and decisions still
 *   resolve, and they show as "Deleted traveller".
 * - Shared trips they joined are left as they are.
 * - The account keeps its id but loses every personal field, is disabled, is
 *   signed out everywhere, and frees its email for a new sign-up.
 *
 * Agency workspace trips are agency records and are never touched here.
 */
export async function eraseTravellerAccount(
  userId: string,
  deps: ErasureDeps = defaultDeps
): Promise<ErasureSummary> {
  if (!mongoose.isValidObjectId(userId)) throw new AppError('Account not found.', 404);

  const user: any = await User.findOne({ _id: userId, accountType: 'personal' })
    .select('avatarUrl')
    .lean();
  if (!user) throw new AppError('Account not found.', 404);

  // Same rule as a hard delete: fellowship invitations they host close first,
  // while they are still the owner the lookup matches on.
  await deps.closeInvitations(userId);

  const trips: any[] = await Trip.find({
    'members.userId': new mongoose.Types.ObjectId(userId),
    workspace: { $ne: 'agency' },
  }).lean();

  const summary: ErasureSummary = { tripsDeleted: 0, tripsTransferred: 0, tripsKept: 0 };
  for (const trip of trips) {
    const members: any[] = Array.isArray(trip.members) ? trip.members : [];
    const successor = successorOf(members, userId);
    if (!successor) {
      await deps.purgeTrip(trip);
      summary.tripsDeleted += 1;
      continue;
    }

    const own = members.find((row) => String(row.userId) === userId);
    if (own?.role !== 'owner') {
      summary.tripsKept += 1;
      continue;
    }

    const nextMembers = members.map((row) => {
      if (row === successor) return { ...row, role: 'owner' };
      if (String(row.userId) === userId) return { ...row, role: 'viewer' };
      return row;
    });
    await Trip.updateOne(
      { _id: trip._id },
      {
        $set: { members: nextMembers, visibility: 'private', isPublic: false },
        $unset: { publishedAt: '', shareId: '' },
      }
    );
    // Query updates do not fan out on their own (see models/Trip.ts).
    emitTripUpdated(String(trip._id));
    summary.tripsTransferred += 1;
  }

  // Expense ledgers on the shared trips they stay on (#43) carry their real
  // name. Keep the row and its link so balances still add up; drop the name.
  const erasedId = new mongoose.Types.ObjectId(userId);
  await Trip.updateMany(
    { 'participants.userId': erasedId, workspace: { $ne: 'agency' } },
    { $set: { 'participants.$[erased].name': ERASED_DISPLAY_NAME } },
    { arrayFilters: [{ 'erased.userId': erasedId }] }
  );

  // A random bcrypt hash nobody knows: the field stays well-formed, and a
  // password sign-in can never match it.
  const password = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
  await User.updateOne(
    { _id: userId, accountType: 'personal' },
    {
      $set: {
        email: `deleted-${userId}@deleted.invalid`,
        name: ERASED_DISPLAY_NAME,
        status: 'disabled',
        password,
        marketingOptIn: false,
      },
      $inc: { tokenVersion: 1 },
      $unset: {
        avatarUrl: '',
        profile: '',
        googleId: '',
        travelStyle: '',
        chatPubKey: '',
        chatPubKeys: '',
        keyBackup: '',
        lastLoginAt: '',
      },
    }
  );

  await Promise.all([
    PasswordResetToken.deleteMany({ userId }),
    TripJoinRequest.deleteMany({ requesterId: userId, status: 'pending' }),
    UserBlock.deleteMany({ $or: [{ blockerId: userId }, { blockedId: userId }] }),
    TripChatKeyBackup.deleteMany({ userId }),
  ]);

  // Best effort, after the account no longer points at it.
  if (user.avatarUrl) await deps.deleteAvatar(user.avatarUrl);

  return summary;
}

export interface ResolveDeletionInput {
  actorId: string;
  requestId: string;
  decision: DeletionDecision;
  note?: string;
  client?: { ip?: string; userAgent?: string };
}

export interface ResolveDeletionResult {
  request: DeletionRequestRow;
  erasure?: ErasureSummary;
}

const notFound = () => new AppError('Deletion request not found.', 404);

export async function resolveDeletionRequest(
  input: ResolveDeletionInput,
  deps: ErasureDeps = defaultDeps
): Promise<ResolveDeletionResult> {
  if (!mongoose.isValidObjectId(input.requestId)) throw notFound();

  const existing: any = await AccountDeletionRequest.findOne({ _id: input.requestId }).lean();
  if (!existing) throw notFound();
  if (existing.status !== 'pending') {
    throw new AppError(`This request is already ${existing.status}.`, 409);
  }

  const userId = String(existing.userId);
  const erasure =
    input.decision === 'completed' ? await eraseTravellerAccount(userId, deps) : undefined;

  const note = typeof input.note === 'string' ? input.note.trim() : '';
  const updated: any = await AccountDeletionRequest.findOneAndUpdate(
    { _id: input.requestId, status: 'pending' },
    {
      $set: {
        status: input.decision,
        reviewedAt: new Date(),
        reviewedBy: new mongoose.Types.ObjectId(input.actorId),
        ...(note ? { note: note.slice(0, 1000) } : {}),
      },
    },
    { new: true }
  ).lean();
  if (!updated) throw new AppError('Another operator has already decided this request.', 409);

  await recordPlatformAudit({
    actorId: input.actorId,
    action:
      input.decision === 'completed' ? 'account.deletion_completed' : 'account.deletion_rejected',
    targetType: 'account',
    targetId: userId,
    metadata: {
      requestId: String(existing._id),
      ...(note ? { note } : {}),
      ...(erasure ?? {}),
    },
    ...input.client,
  });

  return { request: toRow(updated), ...(erasure ? { erasure } : {}) };
}
