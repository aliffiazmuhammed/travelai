import { AppError } from '../../utils/AppError.js';
import { ROLE_RANK, can, type TripRole } from './access.js';
import { emitTripUpdated } from './presence.js';
import User from '../../models/User.js';
import { userLabel } from './comments.js';
import Trip from '../../models/Trip.js';
import { Types } from 'mongoose';
import { markTravellerDeparted } from '../finance/travellers.js';

/**
 * Member management rules (Milestone 6 §1.3 / §3.9, sprint E2).
 *
 * Pure decision helpers + the participant plumbing. The guard already
 * guarantees rank (these functions only run under `requireTripRole('owner')`
 * for management endpoints), so the rules below handle the *invariants beyond
 * rank*: no trip is ever left without an owner, ownership changes hands only
 * through transfer, and the expense ledger never loses its people.
 */

export interface MemberRow {
  userId: string;
  role: TripRole;
  joinedAt: Date;
  /** F14: display name (or email local part) — visible to every member. */
  label: string;
  /** F14: managed profile-photo URL, absent while the member keeps initials. */
  avatarUrl?: string;
  /** Email — owner's view only (F6: member emails are owner-only). */
  email?: string;
  /** Convenience flag for the caller's own row. */
  isYou?: boolean;
}

/** Builds the members list for a response; emails only for the owner. */
export async function projectMembers(
  trip: any,
  viewerId: string,
  viewerRole: TripRole
): Promise<MemberRow[]> {
  const memberList: Array<any> = trip.members || [];
  const people = new Map<string, { label: string; avatarUrl?: string; email?: string }>();

  if (memberList.length > 0) {
    // F14: names and photos are member-visible; the raw email stays owner-only.
    const users = await User.find({
      _id: { $in: memberList.map((m) => m.userId) },
    })
      .select('_id email name avatarUrl')
      .lean();
    for (const user of users) {
      people.set(String(user._id), {
        label: userLabel(user),
        ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
        ...(viewerRole === 'owner' && !trip.fellowship && !trip.isIdeaDraft && user.email ? { email: String(user.email) } : {}),
      });
    }
  }

  return memberList.map((member) => {
    const person = people.get(String(member.userId));
    const row: MemberRow = {
      userId: String(member.userId),
      role: member.role,
      joinedAt: member.joinedAt,
      label: person?.label || 'Traveler',
    };
    if (person?.avatarUrl) row.avatarUrl = person.avatarUrl;
    if (person?.email) row.email = person.email;
    if (String(member.userId) === String(viewerId)) row.isYou = true;
    return row;
  });
}

/**
 * Role changes through `PATCH /members/:userId`. Ownership is set exclusively
 * by transfer, so `owner` is never a valid PATCH target — and the members list
 * therefore cannot lose its last owner through a demotion.
 */
export function assertRoleChange(trip: any, targetUserId: string, nextRole: TripRole): void {
  if (nextRole === 'owner') {
    throw new AppError('Ownership is transferred, not assigned. Use the transfer action.', 400);
  }

  const member = (trip.members || []).find(
    (entry: any) => String(entry?.userId) === String(targetUserId)
  );
  if (!member) {
    throw new AppError('That member is not part of this trip.', 404);
  }
  if (member.role === 'owner') {
    throw new AppError('Ownership is transferred, not changed. Use the transfer action.', 409);
  }
}

/** Guard for removing a member: owners must transfer (or leave) instead. */
export function assertMemberRemoval(trip: any, targetUserId: string): void {
  const member = (trip.members || []).find(
    (entry: any) => String(entry?.userId) === String(targetUserId)
  );
  if (!member) {
    throw new AppError('That member is not part of this trip.', 404);
  }
  if (member.role === 'owner') {
    throw new AppError(
      'An owner cannot be removed. Transfer ownership first, then remove the member.',
      409
    );
  }
}

/** Leaving: an owner must transfer first (a trip can never be left ownerless). */
export function assertLeave(trip: any, userId: string): void {
  const members = (trip.members || []) as Array<any>;
  const me = members.find((entry) => String(entry?.userId) === String(userId));
  if (me?.role === 'owner') {
    if (trip.isIdeaDraft || trip.fellowship) throw new AppError('Hosts must stay in the group. Close recruitment from My trips.', 409);
    throw new AppError('Transfer ownership to someone else before leaving the trip.', 409);
  }
}

export async function stillInFellowship(tripId: string, userId: string) {
  return !!await Trip.exists({ _id: tripId, isDeleted: false, $or: [{ isIdeaDraft: true }, { fellowship: { $exists: true } }], 'members.userId': userId });
}

// Match the roster revision so a concurrent admission or promotion cannot be overwritten.
export async function departFellowship(trip: any, userId: string) {
  const updated = await Trip.findOneAndUpdate({
    _id: trip._id, rev: trip.rev, $or: [{ isIdeaDraft: true }, { fellowship: { $exists: true } }], workspace: 'personal', isDeleted: false,
    members: { $elemMatch: { userId, role: { $ne: 'owner' } } },
  }, {
    $pull: { members: { userId } },
    // #43: keep the ledger row and its link; only mark the traveller departed.
    $set: { 'participants.$[person].departedAt': new Date() },
    $inc: { chatGeneration: 1 },
  }, { new: true, arrayFilters: [{ 'person.userId': new Types.ObjectId(userId), 'person.departedAt': { $exists: false } }] });
  if (!updated) throw new AppError('Membership changed. Refresh the group and try again.', 409);
  emitTripUpdated(String(trip._id));
  return updated;
}

export interface TransferInput {
  trip: any;
  fromUserId: string;
  toUserId: string;
}

/**
 * Validates an ownership transfer and returns both member entries.
 * Recipients must already be members (an invite is the way in).
 */
export function resolveTransfer(trip: any, input: TransferInput): { current: any; next: any } {
  const members = (trip.members || []) as Array<any>;
  const current = members.find((entry) => String(entry?.userId) === String(input.fromUserId));
  const next = members.find((entry) => String(entry?.userId) === String(input.toUserId));

  if (!current || !next) {
    throw new AppError('Ownership can only be transferred to an existing member of the trip.', 404);
  }
  if (String(input.fromUserId) === String(input.toUserId)) {
    throw new AppError('You already own this trip.', 400);
  }
  return { current, next };
}

/**
 * Performs the validated transfer. Promote first, then demote: a transient
 * window of two owners is safe, one of zero owners is not. Each write rides the
 * mongoose update hooks, so `rev` bumps and other members observe the change.
 * Returns the refreshed document for the response.
 */
export async function performTransfer(
  trip: any,
  fromUserId: string,
  toUserId: string
): Promise<any> {
  await Trip.updateOne(
    { _id: trip._id, 'members.userId': new Types.ObjectId(toUserId) },
    { $set: { 'members.$.role': 'owner' } }
  );
  await Trip.updateOne(
    { _id: trip._id, 'members.userId': new Types.ObjectId(fromUserId) },
    { $set: { 'members.$.role': 'editor' } }
  );
  // Direct `Trip.updateOne` does not run post hooks (mongoose limitation) —
  // the E4 change notification is emitted here explicitly.
  emitTripUpdated(String(trip._id));

  return Trip.findById(trip._id);
}

/* -------------------------------------------------------------------------- */
/*  Participant linking (§3.9)                                                  */
/* -------------------------------------------------------------------------- */

/** Best-effort display hint for linking: the email local-part. */
export function emailLocalPart(email?: string): string {
  return String(email || '').split('@')[0] ?? '';
}

/**
 * Links the new member to an existing unlinked participant by name. We do NOT
 * create a participant when nothing matches — inventing ledger rows nobody
 * entered would corrupt counts nobody asked for (recorded as a deviation).
 * Returns true when the trip was mutated (caller must save).
 */
export function linkParticipant(trip: any, userId: string, emailHint?: string): boolean {
  if (!userId) return false;
  const own = (trip.participants || []).find(
    (participant: any) => participant?.userId && String(participant.userId) === String(userId)
  );
  if (own) {
    // #43: a returning member picks their old row back up.
    if (!own.departedAt) return false;
    own.departedAt = undefined;
    trip.markModified('participants');
    return true;
  }

  const candidates = [emailLocalPart(emailHint)].map((s) => s.toLowerCase()).filter(Boolean);
  const target = (trip.participants || []).find(
    (participant: any) =>
      attendeeIsUnlinked(participant) &&
      candidates.includes(String(participant.name || '').trim().toLowerCase())
  );
  if (target) {
    target.userId = userId;
    trip.markModified('participants');
    return true;
  }
  return false;
}

function attendeeIsUnlinked(participant: any): boolean {
  return participant && !participant.userId && !participant.departedAt;
}

/**
 * Leaving or removal marks the participant **departed** (#43): the row and its
 * account link stay, so historical expenses and settlement remain valid and a
 * returning member reuses the same row.
 */
export function markParticipantDeparted(trip: any, userId: string): void {
  if (markTravellerDeparted(trip.participants, userId)) trip.markModified('participants');
}
