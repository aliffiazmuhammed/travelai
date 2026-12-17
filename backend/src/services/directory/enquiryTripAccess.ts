import { type PipelineStage, Types } from 'mongoose';
import AgencyEnquiry from '../../models/AgencyEnquiry.js';
import Trip from '../../models/Trip.js';
import TripInvite from '../../models/TripInvite.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { agencyCan, type AgencyRole } from '../agency/access.js';
import { hashToken, mintInviteToken, tokenHint } from '../collab/invites.js';
import { emitTripUpdated } from '../collab/presence.js';
import { emitEnquiryUpdated } from '../realtime/enquiryEvents.js';

export type EnquiryTripAccess =
  | { status: 'waiting' | 'expired' | 'unavailable' }
  | { status: 'pending'; expiresAt: Date; role: 'viewer' | 'commenter' }
  | { status: 'joined'; tripId: string };

type Lead = {
  _id: unknown;
  agencyId: unknown;
  status?: string;
  tripId?: unknown;
  userId?: unknown;
  tripAccessInviteExpiresAt?: Date | null;
};

function tripScope(lead: Lead) {
  return { _id: lead.tripId, agencyId: lead.agencyId, workspace: 'agency', isDeleted: { $ne: true } };
}

function inviteScope(lead: Lead) {
  return { enquiryId: lead._id, tripId: lead.tripId, recipientId: lead.userId };
}

function activeInviteFilter(now: Date) {
  return {
    revokedAt: null,
    expiresAt: { $gt: now },
    $or: [{ 'acceptedBy.0': { $exists: false } }, { enquiryClaimed: true }],
  };
}

function pendingInviteScope(lead: Lead) {
  return { ...inviteScope(lead), ...activeInviteFilter(new Date()) };
}

/** Match Won enquiries with an eligible trip, no membership and no usable invitation. */
export function tripAccessQueueStages(now = new Date()): PipelineStage[] {
  return [
    { $match: { status: 'won', tripId: { $type: 'objectId' }, userId: { $type: 'objectId' } } },
    {
      $lookup: {
        from: Trip.collection.name,
        localField: 'tripId',
        foreignField: '_id',
        let: { agency: '$agencyId', traveller: '$userId' },
        pipeline: [
          {
            $match: {
              workspace: 'agency',
              archivedAt: null,
              isDeleted: { $ne: true },
              $expr: {
                $and: [
                  { $eq: ['$agencyId', '$$agency'] },
                  { $not: [{ $in: ['$$traveller', { $ifNull: ['$members.userId', []] }] }] },
                ],
              },
            },
          },
          { $project: { appliedEnquiryInviteHashes: 1 } },
        ],
        as: 'eligibleTrip',
      },
    },
    { $unwind: '$eligibleTrip' },
    {
      $lookup: {
        from: TripInvite.collection.name,
        localField: '_id',
        foreignField: 'enquiryId',
        let: {
          trip: '$tripId',
          traveller: '$userId',
          applied: { $ifNull: ['$eligibleTrip.appliedEnquiryInviteHashes', []] },
        },
        pipeline: [
          {
            $match: {
              ...activeInviteFilter(now),
              $expr: {
                $and: [
                  { $eq: ['$tripId', '$$trip'] },
                  { $eq: ['$recipientId', '$$traveller'] },
                  { $not: [{ $in: ['$tokenHash', '$$applied'] }] },
                ],
              },
            },
          },
          { $project: { _id: 1 } },
          { $limit: 1 },
        ],
        as: 'pendingInvite',
      },
    },
    { $match: { 'pendingInvite.0': { $exists: false } } },
    { $unset: ['eligibleTrip', 'pendingInvite'] },
  ];
}

function linkedLead(lead: Lead): boolean {
  return lead.status === 'won' && Boolean(lead.tripId && lead.userId);
}

export async function getEnquiryTripAccess(lead: Lead): Promise<EnquiryTripAccess | undefined> {
  if (lead.status !== 'won') return;
  if (!linkedLead(lead)) return { status: 'unavailable' };
  const trip = await Trip.findOne(tripScope(lead)).select('members archivedAt +appliedEnquiryInviteHashes').lean();
  if (!trip) return { status: 'unavailable' };
  if (trip.members?.some((member) => String(member.userId) === String(lead.userId))) {
    return { status: 'joined', tripId: String(trip._id) };
  }
  if (trip.archivedAt) return { status: 'unavailable' };
  const invite = await TripInvite.findOne(pendingInviteScope(lead)).select('expiresAt role tokenHash').lean();
  if (invite && !trip.appliedEnquiryInviteHashes?.includes(invite.tokenHash)) {
    return { status: 'pending', expiresAt: invite.expiresAt, role: invite.role === 'commenter' ? 'commenter' : 'viewer' };
  }
  return { status: lead.tripAccessInviteExpiresAt ? 'expired' : 'waiting' };
}

export async function grantEnquiryTripAccess(input: {
  agencyId: string; enquiryId: string; actorId: string; actorRole: AgencyRole;
  role: unknown;
}) {
  if (!agencyCan(input.actorRole, 'admin')) throw new AppError('Only an owner or admin can grant trip access.', 403);
  if (!Types.ObjectId.isValid(input.enquiryId)) throw new AppError('Enquiry not found.', 404);
  const role = input.role;
  if (role !== 'viewer' && role !== 'commenter') throw new AppError('Choose Viewer or Commenter access.', 400);
  const lead = await AgencyEnquiry.findOne({ _id: input.enquiryId, agencyId: input.agencyId }).lean();
  if (!lead) throw new AppError('Enquiry not found.', 404);
  const current = await getEnquiryTripAccess(lead);
  if (!current || current.status === 'unavailable') {
    throw new AppError('A Won enquiry needs an active trip and a traveller account before you can invite them.', 409);
  }
  if (current.status === 'joined' || current.status === 'pending') return current;

  const now = new Date();
  const token = mintInviteToken();
  const expiresAt = new Date(now.getTime() + env.INVITE_TTL_HOURS * 3_600_000);
  const applied = current.status === 'expired'
    ? await Trip.findOne(tripScope(lead)).select('+appliedEnquiryInviteHashes').lean()
    : null;
  try {
    await TripInvite.findOneAndUpdate(
      {
        enquiryId: lead._id,
        $or: [
          { expiresAt: { $lte: now } },
          { revokedAt: { $ne: null } },
          { tripId: { $ne: lead.tripId } },
          { recipientId: { $ne: lead.userId } },
          { 'acceptedBy.0': { $exists: true }, enquiryClaimed: { $ne: true } },
          { tokenHash: { $in: applied?.appliedEnquiryInviteHashes ?? [] } },
        ],
      },
      {
        $set: {
          ...inviteScope(lead), role, kind: 'link', tokenHash: hashToken(token),
          tokenHint: tokenHint(token), createdBy: input.actorId, maxUses: 1,
          acceptedBy: [], expiresAt,
        },
        $unset: { revokedAt: 1, enquiryClaimed: 1 },
      },
      { upsert: true, new: true, runValidators: true },
    );
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  const updated = await getEnquiryTripAccess(lead);
  if (updated?.status === 'joined') return updated;
  if (updated?.status !== 'pending') throw new AppError('Trip access changed. Reload the enquiry and try again.', 409);
  const recorded = await AgencyEnquiry.findOneAndUpdate(
    { _id: lead._id, agencyId: lead.agencyId, tripId: lead.tripId, userId: lead.userId, status: 'won' },
    { $set: { tripAccessInviteExpiresAt: updated.expiresAt } },
    { new: true },
  ).lean();
  if (!recorded) throw new AppError('The enquiry changed. Reload it before inviting the traveller.', 409);
  emitEnquiryUpdated(recorded);
  return updated;
}

export async function acceptEnquiryTripAccess(input: { enquiryId: string; userId: string }) {
  if (!Types.ObjectId.isValid(input.enquiryId)) throw new AppError('Enquiry not found.', 404);
  const lead = await AgencyEnquiry.findOne({ _id: input.enquiryId, userId: input.userId, status: 'won' }).lean();
  if (!lead || !linkedLead(lead)) throw new AppError('Trip invitation not found.', 404);
  const current = await getEnquiryTripAccess(lead);
  if (current?.status === 'joined') return current;
  if (current?.status !== 'pending') throw new AppError('This invitation is unavailable. Ask the agency for a new invitation.', 409);
  // The invitation claim is the acceptance point for expiry and revocation.
  // A retry by this account can finish a claim whose trip write failed.
  const invite = await TripInvite.findOneAndUpdate(
    pendingInviteScope(lead),
    { $addToSet: { acceptedBy: input.userId }, $set: { enquiryClaimed: true } },
    { new: true },
  );
  if (!invite) {
    const latest = await getEnquiryTripAccess(lead);
    if (latest?.status === 'joined') return latest;
    throw new AppError('This invitation has expired. Ask the agency for a new invitation.', 410);
  }
  // Save the membership and the applied hash together. Removing a member
  // later cannot make an already-used invitation redeemable again.
  const result = await Trip.updateOne(
    {
      ...tripScope(lead),
      archivedAt: null,
      'members.userId': { $ne: input.userId },
      appliedEnquiryInviteHashes: { $ne: invite.tokenHash },
      [`members.${env.TRIP_MAX_MEMBERS - 1}`]: { $exists: false },
    },
    {
      $push: {
        members: { userId: input.userId, role: invite.role, invitedBy: invite.createdBy, joinedAt: new Date() },
      },
      $addToSet: { appliedEnquiryInviteHashes: invite.tokenHash },
    },
  );
  if (!result.modifiedCount) {
    const latest = await getEnquiryTripAccess(lead);
    if (latest?.status === 'joined') return latest;
    throw new AppError('Could not join this trip. Ask the agency to check trip access.', 409);
  }
  const tripId = String(invite.tripId);
  emitTripUpdated(tripId);
  emitEnquiryUpdated(lead);
  return { status: 'joined' as const, tripId };
}
