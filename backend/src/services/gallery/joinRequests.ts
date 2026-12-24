import { visibleStyle, type VisibleStyle } from '../../schemas/travelStyle.js';
import { expired, closeIntroductions } from '../invitationWindow.js';
import { recordHostResponse, recordIntroductionSubmitted } from '../fellowshipMetrics.js';
import { seatAvailable } from '../collab/capacity.js';
import mongoose, { Types } from 'mongoose';
import TripJoinRequest, {
  type ITripJoinRequest,
  type JoinRequestStatus,
} from '../../models/TripJoinRequest.js';
import UserBlock from '../../models/UserBlock.js';
import Trip from '../../models/Trip.js';
import User from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import { env } from '../../config/env.js';
import { isTripLive, publicTripClauses } from './explore.js';
import { eligibleInvitation, invitationForRequest } from '../invitations.js';
import { emitTripUpdated } from '../collab/presence.js';
import { notifyIntroductionDecided, notifyIntroductionReceived } from '../mail/notify.js';
import { planMemberTraveller } from '../finance/travellers.js';

/**
 * Join requests and blocks (Milestone 8 G5).
 *
 * Two rules shape everything here:
 * - **Approval is commenter and nothing else.** There is deliberately no role
 *   parameter in this module: the only membership write it can perform is the
 *   literal `'commenter'` below, so a request can never become editor.
 * - Gallery trips must pass the live gallery filter. Private ideas must
 *   have an open, eligible invitation and space. A previous applicant may
 *   still read and withdraw their own pending request after a pause.
 *
 * Only the blocker manages the block. Fellowship introductions are closed in
 * both directions. Gallery trips retain the original owner-to-applicant rule.
 */

export const JOIN_REQUEST_MESSAGE_MAX = 280;

export interface JoinRequesterView {
  travelStyle?: VisibleStyle;
  id: string;
  label: string;
  handle?: string;
  avatarUrl?: string;
}

export interface JoinRequestView {
  recruitmentClosed?: boolean;
  _id: string;
  status: JoinRequestStatus;
  message?: string;
  createdAt: Date;
  decidedAt?: Date | null;
  /** Present on owner-facing rows only. */
  requester?: JoinRequesterView;
}

export interface JoinRequestState {
  request: JoinRequestView | null;
  isMember: boolean;
  isOwner: boolean;
  /** False once the start date has passed; the page stays viewable and copyable. */
  joinable: boolean;
}

export interface BlockView {
  userId: string;
  label: string;
  handle?: string;
  avatarUrl?: string;
  createdAt: Date;
}

const isObjectId = (value: string): boolean => mongoose.isValidObjectId(value);

function ownerIdOf(trip: any): string | undefined {
  const owner = (Array.isArray(trip?.members) ? trip.members : []).find(
    (member: any) => String(member?.role) === 'owner'
  );
  return owner?.userId ? String(owner.userId) : undefined;
}

function isMemberOf(trip: any, userId: string): boolean {
  return (Array.isArray(trip?.members) ? trip.members : []).some(
    (member: any) => String(member?.userId) === String(userId)
  );
}

/**
 * Loads a trip that is still joinable, or throws the gallery's generic 404.
 * The public clauses are imported from `explore.ts` on purpose: "visible in
 * the gallery" and "joinable" must never drift into two definitions.
 */
async function loadJoinableTrip(tripId: string) {
  if (!isObjectId(tripId)) throw new AppError('Trip not found.', 404);

  const trip = await Trip.findOne({ _id: tripId, $and: publicTripClauses() })
    .select('members')
    .lean();
  if (trip) return trip;
  const invitation = await invitationForRequest(tripId);
  if (!invitation) throw new AppError('Trip not found.', 404);
  if (!invitation.available) throw new AppError('This fellowship is full.', 409);
  return invitation;
}

/**
 * Loads any public trip, including one that has already started. State reads
 * use this so the page can still show ownership/membership after the window
 * closes; the write path above keeps the stricter live-only loader.
 */
async function loadPublicTripForState(tripId: string): Promise<any> {
  if (!isObjectId(tripId)) throw new AppError('Trip not found.', 404);

  const trip = await Trip.findOne({
    _id: tripId,
    $and: publicTripClauses({ includePast: true }),
  })
    .select('members startDate')
    .lean();
  return trip ?? invitationForRequest(tripId);
}

/** Projects one row; `requester` is filled only for owner-facing responses. */
function projectRequest(request: ITripJoinRequest): JoinRequestView {
  return {
    _id: String(request._id),
    status: request.status,
    ...(request.recruitmentClosed && { recruitmentClosed: true }),
    ...(request.message ? { message: request.message } : {}),
    createdAt: request.createdAt,
    decidedAt: request.decidedAt ?? null,
  };
}

/** Display identity for request cards and the block list — never an email. */
async function requesterMap(
  userIds: string[], introductions = false
): Promise<Map<string, JoinRequesterView>> {
  const ids = [...new Set(userIds)].filter(isObjectId);
  const map = new Map<string, JoinRequesterView>();
  if (ids.length === 0) return map;

  const users = (await User.find({ _id: { $in: ids } })
    .select(introductions ? '_id name avatarUrl profile travelStyle' : '_id name avatarUrl profile')
    .lean()) as any[];

  for (const user of users) {
    const handle = String(user?.profile?.handle ?? '').trim();
    const label = String(user?.name ?? '').trim() || handle || 'A traveller';
    map.set(String(user._id), {
      id: String(user._id),
      label,
      ...(introductions && visibleStyle(user.travelStyle, 'introductionFields')),
      ...(handle ? { handle } : {}),
      ...(user.avatarUrl ? { avatarUrl: String(user.avatarUrl) } : {}),
    });
  }
  return map;
}

function normalizeMessage(message: unknown): string | undefined {
  const text = String(message ?? '').trim();
  if (!text) return undefined;
  if (text.length > JOIN_REQUEST_MESSAGE_MAX) {
    throw new AppError(
      `Keep your message to ${JOIN_REQUEST_MESSAGE_MAX} characters or fewer.`,
      400
    );
  }
  return text;
}

export async function isBlocked(
  blockerId: string,
  blockedId: string,
  mutual = false
): Promise<boolean> {
  if (!isObjectId(blockerId) || !isObjectId(blockedId) || blockerId === blockedId) {
    return false;
  }
  const pair = { blockerId, blockedId };
  return Boolean(await UserBlock.exists(mutual
    ? { $or: [pair, { blockerId: blockedId, blockedId: blockerId }] }
    : pair));
}

/* -------------------------------------------------------------------------- */
/*  Requester side                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Creates one pending request. Duplicate-pending protection is the unique
 * partial index, not a read-then-write race: a second concurrent request
 * surfaces as `11000` and becomes the same friendly 409.
 */
export async function requestToJoin(
  tripId: string,
  requesterId: string,
  message?: unknown
): Promise<JoinRequestView> {
  const trip = await loadJoinableTrip(tripId);
  const source = 'available' in trip ? 'fellowship' : 'gallery';
  if (source === 'fellowship' && (typeof message !== 'string' || !message.trim())) {
    throw new AppError('Introduce yourself to the host first.', 400);
  }
  return submitEligibleRequest(trip, requesterId, message, source);
}

/** Internal write after the calling service verifies eligibility. Never pass request JSON here. */
async function submitEligibleRequest(
  trip: { _id: unknown; members?: unknown[]; recruitmentRound?: number },
  requesterId: string,
  message: unknown,
  source: 'gallery' | 'fellowship'
): Promise<JoinRequestView> {
  const tripId = String(trip._id);
  const ownerId = ownerIdOf(trip);
  if (!ownerId) throw new AppError('Trip not found.', 404);

  if (ownerId === requesterId || isMemberOf(trip, requesterId)) {
    throw new AppError('You are already a member of this trip.', 409);
  }

  if (await isBlocked(ownerId, requesterId, source === 'fellowship')) {
    // Deliberately generic: the blocked account is not told about the block.
    throw new AppError('You cannot request to join this trip.', 403);
  }

  try {
    const request = await TripJoinRequest.create({
      tripId: new Types.ObjectId(tripId),
      requesterId: new Types.ObjectId(requesterId),
      source, recruitmentRound: trip.recruitmentRound,
      message: normalizeMessage(message),
      status: 'pending',
    });

    // Close the race where the owner blocks this account between the check
    // above and the insert: the block sweep only sees rows that already exist,
    // so a row created in that window would otherwise survive. Write first,
    // then re-check, then withdraw the row before answering 403.
    if (await isBlocked(ownerId, requesterId, source === 'fellowship')) {
      await TripJoinRequest.updateOne(
        { _id: request._id, status: 'pending' },
        { $set: { status: 'declined', decidedAt: new Date() } }
      );
      throw new AppError('You cannot request to join this trip.', 403);
    }

    if (source === 'fellowship') {
      const current = await invitationForRequest(tripId);
      if (!current?.available || current.recruitmentRound !== trip.recruitmentRound || ownerIdOf(current) !== ownerId || isMemberOf(current, requesterId)) {
        await TripJoinRequest.updateOne(
          { _id: request._id, status: 'pending' },
          { $set: { status: 'withdrawn', decidedAt: new Date() } }
        );
        throw new AppError('This invitation is no longer available.', 409);
      }
      void recordIntroductionSubmitted({ tripId, requestId: String(request._id) }).catch(() => undefined);
      void notifyIntroductionReceived({ tripId, requestId: String(request._id), hostId: ownerId, requesterId });
    }
    return projectRequest(request);
  } catch (error: any) {
    if (error?.code === 11000) {
      throw new AppError('You already have a pending request for this trip.', 409);
    }
    throw error;
  }
}

// A process may stop on either side of the roster write. Fence the original
// revision before releasing a stale claim so a delayed writer cannot add a
// traveller after a subsequent withdrawal. No transaction support required.
async function reconcileClaim(row: ITripJoinRequest) {
  if (row.approvalRev == null || row.status !== 'pending' ||
      Date.now() - row.updatedAt.getTime() < 30_000) return row;
  const filter = { _id: row.tripId };
  // Use the raw collection for exactly one explicit increment (the model adds its own).
  await Trip.collection.updateOne({ ...filter, rev: row.approvalRev }, { $inc: { rev: 1 } });
  const trip = await Trip.findOne(filter).select('members recruitmentRound recruitment startDate createdAt fellowship.month invitationExpiresAt').lean();
  const closed = row.source === 'fellowship' && trip && (trip.recruitment === 'closed' ||
    trip.recruitmentRound !== row.recruitmentRound || expired(trip));
  const status = isMemberOf(trip, String(row.requesterId)) ? 'approved'
    : closed || !trip || trip.recruitmentRound !== row.recruitmentRound ||
      ownerIdOf(trip) !== String(row.decidedBy) || await isBlocked(String(row.decidedBy), String(row.requesterId), true)
      ? 'declined' : 'pending';
  return await TripJoinRequest.findOneAndUpdate(
    { _id: row._id, status: 'pending', approvalRev: row.approvalRev },
    { $set: { status, ...(closed && status === 'declined' && { recruitmentClosed: true }) }, $unset: { approvalRev: '', ...(status === 'pending' && { decidedBy: '', decidedAt: '' }) } },
    { new: true }
  ) ?? await TripJoinRequest.findById(row._id).orFail();
}

// One receipt per group. Reuse the single-request authorization and closure
// rules, including recovery of interrupted approvals. Never populate a private trip.
export async function sentIntroductions(requesterId: string, page: number) {
  const limit = 10;
  const groups = await TripJoinRequest.aggregate<{ _id: Types.ObjectId }>([
    { $match: { requesterId: new Types.ObjectId(requesterId), source: 'fellowship' } },
    { $group: { _id: '$tripId', latest: { $max: '$createdAt' } } },
    { $sort: { latest: -1, _id: -1 } },
    { $skip: (page - 1) * limit }, { $limit: limit + 1 },
  ]);
  const items = await Promise.all(groups.slice(0, limit).map(async group => {
    const tripId = String(group._id);
    const { request, isMember } = await getJoinRequestState(tripId, requesterId, true);
    return { tripId, title: await receiptTitle(tripId, requesterId, isMember), request, isMember };
  }));
  return { items, hasMore: groups.length > limit };
}

// The title is shown only where the applicant could read it anyway: on the
// trip they now belong to, or on an invitation that is public right now.
// A paused, closed or hidden invitation keeps its title private.
async function receiptTitle(tripId: string, requesterId: string, isMember: boolean): Promise<string | null> {
  if (isMember) {
    const trip = await Trip.findOne({ _id: tripId, isDeleted: { $ne: true }, 'members.userId': requesterId })
      .select('title').lean<{ title?: string }>();
    return trip?.title || null;
  }
  const invitation = await invitationForRequest(tripId);
  if (invitation) return invitation.pitch.title || null;
  const shared = await Trip.findOne({ _id: tripId, $and: publicTripClauses({ includePast: true }) })
    .select('title').lean<{ title?: string }>();
  return shared?.title || null;
}

/** The caller's latest request plus enough state to render the join button. */
export async function getJoinRequestState(
  tripId: string,
  requesterId: string, fellowshipOnly = false
): Promise<JoinRequestState> {
  const trip = await loadPublicTripForState(tripId);
  if (!trip) {
    // Only a previous applicant can recover their own receipt after a pause.
    const receipt = await TripJoinRequest.findOne({ tripId, requesterId, source: 'fellowship' })
      .sort({ createdAt: -1, _id: -1 });
    if (!receipt) throw new AppError('Trip not found.', 404);
    if (receipt.status === 'approved') {
      const member = await Trip.exists({ _id: tripId, isDeleted: false, fellowship: { $exists: true }, 'members.userId': requesterId });
      return { request: projectRequest(receipt), isOwner: false, isMember: !!member, joinable: false };
    }
    if (receipt.status === 'pending') {
      const idea = await Trip.findById(tripId).select('startDate createdAt fellowship.month invitationExpiresAt recruitment recruitmentRound').lean();
      if (idea && (idea.recruitment === 'closed' || expired(idea))) {
        await closeIntroductions(tripId, idea.recruitmentRound ?? 0);
        const current = await TripJoinRequest.findById(receipt._id).orFail();
        return { request: projectRequest(await reconcileClaim(current)), isOwner: false, isMember: false, joinable: false };
      }
    }
    return { request: projectRequest(await reconcileClaim(receipt)), isOwner: false, isMember: false, joinable: false };
  }
  const ownerId = ownerIdOf(trip);
  if (!ownerId) throw new AppError('Trip not found.', 404);

  const request = await TripJoinRequest.findOne({
    tripId,
    requesterId, ...(fellowshipOnly && { source: 'fellowship' }),
  }).sort({ createdAt: -1, _id: -1 });

  return {
    request: request ? projectRequest(await reconcileClaim(request)) : null,
    isMember: isMemberOf(trip, requesterId),
    isOwner: ownerId === requesterId,
    joinable: trip.available == null ? isTripLive(trip) : trip.available && !await isBlocked(ownerId, requesterId, true),
  };
}

/** Withdraws the caller's pending request. Works even after unpublishing. */
export async function withdrawJoinRequest(
  tripId: string,
  requesterId: string
): Promise<JoinRequestView> {
  if (!isObjectId(tripId)) throw new AppError('Trip not found.', 404);

  const request = await TripJoinRequest.findOneAndUpdate(
    { tripId, requesterId, status: 'pending', approvalRev: null },
    { $set: { status: 'withdrawn', decidedAt: new Date() } },
    { new: true }
  );
  if (!request) {
    throw new AppError('You have no pending request to withdraw.', 404);
  }
  return projectRequest(request);
}

/* -------------------------------------------------------------------------- */
/*  Owner side                                                                 */
/* -------------------------------------------------------------------------- */

/** Dashboard totals for the owner-scoped trip IDs selected by the caller. */
export async function countPendingJoinRequests(tripIds: Types.ObjectId[]): Promise<Map<string, number>> {
  if (tripIds.length === 0) return new Map();
  const counts = await TripJoinRequest.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { tripId: { $in: tripIds }, status: 'pending' } },
    { $group: { _id: '$tripId', count: { $sum: 1 } } },
  ]);
  return new Map(counts.map(({ _id, count }) => [String(_id), count]));
}

/** Pending queue, oldest first, with the requester's public identity. */
export async function listJoinRequests(trip: any): Promise<JoinRequestView[]> {
  if ((trip.isIdeaDraft || trip.fellowship) && (trip.recruitment === 'closed' || expired(trip))) {
    await closeIntroductions(String(trip._id), trip.recruitmentRound ?? 0);
  }
  const pending = await TripJoinRequest.find({
    tripId: trip._id,
    status: 'pending',
  })
    .sort({ createdAt: 1 })
    .limit(100);

  const requests = (await Promise.all(pending.map(reconcileClaim))).filter(row => row.status === 'pending');
  const people = await requesterMap(requests.map((row) => String(row.requesterId)), !!(trip.isIdeaDraft || trip.fellowship));
  return requests.map((request) => ({
    ...projectRequest(request),
    ...(people.get(String(request.requesterId))
      ? { requester: people.get(String(request.requesterId)) }
      : {}),
  }));
}

/**
 * The expense-ledger writes for an approval (#43): each person (the new member,
 * and the host when they are not on the ledger yet) is linked to the row the
 * host already typed for them, re-activated from an earlier stay, or added as
 * a new row linked to their account. MongoDB refuses a `$push` and a positional
 * update of the same array in one write, so positional changes and additions
 * are separate writes; additions are guarded against a concurrent duplicate.
 */
function ledgerWritesFor(
  trip: any,
  people: { userId: string; label: string; claimIsMe?: boolean }[]
): { filter: Record<string, unknown>; update: Record<string, unknown>; options?: Record<string, unknown> }[] {
  const oid = (id: string) => (Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : id);
  // Plan against a working copy so two people never claim the same row.
  const rows: any[] = (Array.isArray(trip?.participants) ? trip.participants : []).map((row: any) => ({
    _id: row?._id, name: row?.name, isMe: row?.isMe, userId: row?.userId, departedAt: row?.departedAt,
  }));
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, ''> = {};
  const arrayFilters: Record<string, unknown>[] = [];
  const additions: { name: string; userId: unknown }[] = [];

  people.forEach((person, index) => {
    const plan = planMemberTraveller(rows, person.userId, person.label, { claimIsMe: person.claimIsMe });
    const slot = `p${index}`;
    if (plan.kind === 'add') {
      additions.push({ name: plan.row.name, userId: oid(person.userId) });
      rows.push({ name: plan.row.name, userId: person.userId });
    } else if (plan.kind === 'link' || plan.kind === 'rejoin') {
      const row = rows.find((entry) => String(entry._id) === plan.participantId);
      if (plan.kind === 'link') {
        $set[`participants.$[${slot}].userId`] = oid(person.userId);
        row.userId = person.userId;
      } else {
        $unset[`participants.$[${slot}].departedAt`] = '';
        row.departedAt = undefined;
      }
      arrayFilters.push({ [`${slot}._id`]: oid(plan.participantId) });
    }
  });

  const writes: ReturnType<typeof ledgerWritesFor> = [];
  if (arrayFilters.length > 0) {
    writes.push({
      filter: { _id: trip._id },
      update: { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) },
      options: { arrayFilters },
    });
  }
  if (additions.length > 0) {
    writes.push({
      filter: { _id: trip._id, 'participants.userId': { $nin: additions.map((row) => row.userId) } },
      update: { $push: { participants: { $each: additions } } },
    });
  }
  return writes;
}

/** Loads one request for this trip or throws 404 (owner routes only). */
async function loadRequest(
  trip: any,
  requestId: string,
  status: JoinRequestStatus = 'pending'
): Promise<ITripJoinRequest> {
  if (!isObjectId(requestId)) {
    throw new AppError('That join request was not found.', 404);
  }
  const request = await TripJoinRequest.findOne({
    _id: requestId,
    tripId: trip._id,
    status,
  });
  if (!request) {
    throw new AppError('That join request was not found.', 404);
  }
  return request;
}

/**
 * Fellowship approvals reserve the pending row until the guarded roster
 * write succeeds. Gallery approvals retain their original status claim.
 */
export async function approveJoinRequest(
  trip: any,
  requestId: string,
  ownerId: string
): Promise<JoinRequestView> {
  const request = await loadRequest(trip, requestId);
  const requesterId = String(request.requesterId);
  if (request.source === 'fellowship' && !env.ENABLE_FELLOWSHIP_RECRUITMENT)
    throw new AppError('Invitation unavailable.', 404);

  if (await isBlocked(ownerId, requesterId, request.source === 'fellowship')) {
    await declineJoinRequest(trip, requestId, ownerId);
    throw new AppError('You have blocked this traveller.', 403);
  }

  if (isMemberOf(trip, requesterId)) {
    throw new AppError('That person is already a member of this trip.', 409);
  }

  if ((trip.members ?? []).length >= env.TRIP_MAX_MEMBERS) {
    throw new AppError('This trip has reached its collaborator limit.', 409);
  }

  const fellowship = request.source === 'fellowship';
  const live = fellowship ? await invitationForRequest(String(trip._id)) : null;
  if (fellowship && (!live?.available || live.recruitmentRound !== request.recruitmentRound ||
    ownerIdOf(live) !== ownerId)) {
    throw new AppError('This fellowship is no longer open.', 409);
  }
  const now = new Date();
  const claimed = await TripJoinRequest.findOneAndUpdate(
    { _id: request._id, tripId: trip._id, status: 'pending', approvalRev: null },
    { $set: { ...(live ? { approvalRev: live.rev } : { status: 'approved' }), decidedBy: ownerId, decidedAt: now } },
    { new: true }
  );
  if (!claimed) {
    throw new AppError('That join request was not found.', 404);
  }

  if (live && await isBlocked(ownerId, requesterId, true)) {
    await TripJoinRequest.updateOne(
      { _id: claimed._id, approvalRev: live.rev },
      { $set: { status: 'declined' }, $unset: { approvalRev: '' } }
    );
    throw new AppError('You have blocked this traveller.', 403);
  }

  const pushed = await Trip.updateOne(
    {
      _id: trip._id,
      isDeleted: { $ne: true },
      ...(live && { ...eligibleInvitation, recruitment: 'open', rev: live.rev,
        members: { $elemMatch: { userId: ownerId, role: 'owner' } } }),
      'members.userId': { $ne: requesterId },
      ...seatAvailable(!!live),
    },
    {
      $push: {
        members: {
          userId: requesterId,
          // Never editor. This literal is the whole product promise of G5.
          role: 'commenter',
          invitedBy: ownerId,
          joinedAt: now,
        },
      },
    }
  );

  if (pushed.modifiedCount === 0) {
    await TripJoinRequest.updateOne(
      { _id: claimed._id, ...(live ? { approvalRev: live.rev, status: 'pending' } : { status: 'approved' }) },
      { $set: { status: 'pending' }, $unset: { approvalRev: '', decidedBy: '', decidedAt: '' } }
    );
    // A close or reopen may have skipped this row while the approval held its claim.
    if (live) {
      const latest = await Trip.findById(trip._id)
        .select('recruitment recruitmentRound startDate createdAt fellowship.month invitationExpiresAt').lean();
      if (latest && (latest.recruitmentRound !== live.recruitmentRound ||
          latest.recruitment === 'closed' || expired(latest))) {
        await closeIntroductions(String(trip._id), live.recruitmentRound ?? 0);
      }
    }
    throw new AppError(
      'That person could not be added — they may already be a member, or the trip is full.',
      409
    );
  }

  if (live) {
    await TripJoinRequest.updateOne(
      { _id: claimed._id, status: 'pending', approvalRev: live.rev },
      { $set: { status: 'approved' }, $unset: { approvalRev: '' } }
    );
    claimed.status = 'approved';
    if (claimed.source === 'fellowship') {
      void recordHostResponse({
        tripId: String(trip._id),
        requestId: String(claimed._id),
        decision: 'approved',
        submittedAt: claimed.createdAt,
      }).catch(() => undefined);
      void notifyIntroductionDecided({
        tripId: String(trip._id),
        requestId: String(claimed._id),
        hostId: ownerId,
        requesterId,
        decision: 'approved',
      });
    }
  }

  // #43: put the new member (and the host, if missing) on the expense ledger so
  // "who paid" and splits list them without anyone typing a name. Best effort:
  // the membership already stands, and the backfill repairs a missed write.
  const people = await requesterMap([requesterId, ownerId]);
  try {
    for (const write of ledgerWritesFor(trip, [
      { userId: ownerId, label: people.get(ownerId)?.label ?? '', claimIsMe: true },
      { userId: requesterId, label: people.get(requesterId)?.label ?? '' },
    ])) {
      await Trip.updateOne(write.filter, write.update, write.options);
    }
  } catch (error) {
    console.warn('Could not add the new member to the expense ledger:', error);
  }

  // `Trip.updateOne` skips Mongoose post hooks, so the live-tier refresh is
  // emitted explicitly (same rule as the invite redemption path).
  emitTripUpdated(String(trip._id));

  return {
    ...projectRequest(claimed),
    ...(people.get(requesterId) ? { requester: people.get(requesterId) } : {}),
  };
}

/**
 * Gallery declines are silent to the requester. A fellowship applicant gets a
 * short email, unless the pair is blocked (the notifier checks).
 */
export async function declineJoinRequest(
  trip: any,
  requestId: string,
  ownerId: string
): Promise<JoinRequestView> {
  const request = await loadRequest(trip, requestId);
  const declined = await TripJoinRequest.findOneAndUpdate(
    { _id: request._id, tripId: trip._id, status: 'pending', approvalRev: null },
    { $set: { status: 'declined', decidedBy: ownerId, decidedAt: new Date() } },
    { new: true }
  );
  if (!declined) {
    throw new AppError('That join request was not found.', 404);
  }
  if (declined.source === 'fellowship') {
    void recordHostResponse({
      tripId: String(declined.tripId),
      requestId: String(declined._id),
      decision: 'declined',
      submittedAt: declined.createdAt,
    }).catch(() => undefined);
    void notifyIntroductionDecided({
      tripId: String(declined.tripId),
      requestId: String(declined._id),
      hostId: ownerId,
      requesterId: String(declined.requesterId),
      decision: 'declined',
    });
  }
  return projectRequest(declined);
}

/** Block straight from a request card: block + decline in one gesture. */
export async function blockFromJoinRequest(
  trip: any,
  requestId: string,
  ownerId: string
): Promise<BlockView> {
  const request = await loadRequest(trip, requestId);
  await blockUser(ownerId, String(request.requesterId));
  const person = (await requesterMap([String(request.requesterId)])).get(
    String(request.requesterId)
  );
  const block = await UserBlock.findOne({
    blockerId: ownerId,
    blockedId: request.requesterId,
  }).lean();

  return {
    userId: String(request.requesterId),
    label: person?.label ?? 'A traveller',
    ...(person?.handle ? { handle: person.handle } : {}),
    ...(person?.avatarUrl ? { avatarUrl: person.avatarUrl } : {}),
    createdAt: block?.createdAt ?? new Date(),
  };
}

/* -------------------------------------------------------------------------- */
/*  Block list                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Creates (or refreshes) a one-way block and declines every pending request
 * that person still has on any trip the blocker owns. Upsert + the unique pair
 * index make blocking twice harmless; the requester is never notified.
 */
export async function blockUser(
  blockerId: string,
  blockedId: string,
  reason?: unknown
): Promise<BlockView> {
  if (!isObjectId(blockedId)) throw new AppError('Account not found.', 404);
  if (blockerId === blockedId) {
    throw new AppError('You cannot block your own account.', 400);
  }

  const target = await User.findOne({ _id: blockedId }).select('_id name avatarUrl profile').lean();
  if (!target) throw new AppError('Account not found.', 404);

  const note = String(reason ?? '').trim().slice(0, 200);

  try {
    await UserBlock.findOneAndUpdate(
      { blockerId, blockedId },
      {
        $setOnInsert: { blockerId, blockedId },
        ...(note ? { $set: { reason: note } } : {}),
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (error: any) {
    // Two concurrent blocks on the same pair: the loser just reads the winner.
    if (error?.code !== 11000) throw error;
  }

  // A fellowship block works in both directions. Fence any roster write
  // already in progress before closing the affected pending introductions.
  const groups = await Trip.find({ fellowship: { $exists: true }, workspace: 'personal',
    members: { $elemMatch: { userId: { $in: [blockerId, blockedId] }, role: 'owner' } },
  }).select('_id members').lean();
  for (const owner of [blockerId, blockedId]) {
    const requesterId = owner === blockerId ? blockedId : blockerId;
    const ids = groups.filter(group => ownerIdOf(group) === owner).map(group => group._id);
    if (!ids.length) continue;
    const pending = { tripId: { $in: ids }, requesterId, source: 'fellowship', status: 'pending' };
    const claims = await TripJoinRequest.find({ ...pending, approvalRev: { $ne: null } }).lean();
    for (const claim of claims) {
      const fenced = await Trip.collection.updateOne(
        { _id: claim.tripId, rev: claim.approvalRev }, { $inc: { rev: 1 } }
      );
      if (!fenced.modifiedCount && await Trip.exists({ _id: claim.tripId, 'members.userId': requesterId })) continue;
      await TripJoinRequest.updateOne({ _id: claim._id, status: 'pending', approvalRev: claim.approvalRev },
        { $set: { status: 'declined', decidedBy: blockerId, decidedAt: new Date() }, $unset: { approvalRev: '' } });
    }
    await TripJoinRequest.updateMany({ ...pending, approvalRev: null },
      { $set: { status: 'declined', decidedBy: blockerId, decidedAt: new Date() } });
  }

  // A block is also a queue decision: clear the pending requests it invalidates.
  const owned = (await Trip.find({
    members: { $elemMatch: { userId: blockerId, role: 'owner' } },
  })
    .select('_id')
    .lean()) as any[];

  if (owned.length > 0) {
    await TripJoinRequest.updateMany(
      {
        tripId: { $in: owned.map((trip) => trip._id) },
        requesterId: blockedId,
        approvalRev: null, status: 'pending',
      },
      {
        $set: {
          status: 'declined',
          decidedBy: blockerId,
          decidedAt: new Date(),
        },
      }
    );
  }

  const handle = String((target as any)?.profile?.handle ?? '').trim();
  const label = String((target as any)?.name ?? '').trim() || handle || 'A traveller';
  const block = await UserBlock.findOne({ blockerId, blockedId }).lean();

  return {
    userId: blockedId,
    label,
    ...(handle ? { handle } : {}),
    ...((target as any)?.avatarUrl ? { avatarUrl: String((target as any).avatarUrl) } : {}),
    createdAt: block?.createdAt ?? new Date(),
  };
}

/** The blocker's list, newest first. Never includes the blocked person's email. */
export async function listBlocks(blockerId: string): Promise<BlockView[]> {
  const rows = await UserBlock.find({ blockerId })
    .sort({ createdAt: -1 })
    .limit(200);

  const people = await requesterMap(rows.map((row) => String(row.blockedId)));
  return rows.map((row) => {
    const person = people.get(String(row.blockedId));
    return {
      userId: String(row.blockedId),
      label: person?.label ?? 'A traveller',
      ...(person?.handle ? { handle: person.handle } : {}),
      ...(person?.avatarUrl ? { avatarUrl: person.avatarUrl } : {}),
      createdAt: row.createdAt,
    };
  });
}

/** Idempotent: unblocking someone who is not blocked is still a success. */
export async function unblockUser(
  blockerId: string,
  blockedId: string
): Promise<{ removed: boolean }> {
  if (!isObjectId(blockedId)) {
    throw new AppError('Account not found.', 404);
  }
  const result = await UserBlock.deleteOne({ blockerId, blockedId });
  return { removed: result.deletedCount === 1 };
}
