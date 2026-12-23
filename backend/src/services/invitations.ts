import { visibleStyle } from '../schemas/travelStyle.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { Types, type PipelineStage } from 'mongoose';
import Trip from '../models/Trip.js';
import { closeIntroductions, expired, publicationDates, withinWindow } from './invitationWindow.js';
import UserBlock from '../models/UserBlock.js';
import User from '../models/User.js';
import { ideaFields, type DiscoveryFilters } from '../schemas/fellowship.schema.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';

const missing = () => new AppError('Invitation unavailable.', 404);
const changed = () => new AppError('This idea changed. Reopen it from My trips.', 409);

export const eligibleInvitation = {
  workspace: 'personal', agencyId: null, isDeleted: false, fellowship: { $exists: true },
  status: 'draft', visibility: 'private', isPublic: false, shareId: null,
  'moderation.hiddenAt': null,
};

async function hostHandle(owner: string) {
  const host = await User.findOne({ _id: owner, accountType: 'personal', status: 'active' })
    .select('profile.handle').lean();
  return host?.profile?.handle;
}

type PublicRow = {
  recruitmentRound?: number; rev: number;
  _id: Types.ObjectId; title: string; fellowship: Record<string, unknown>;
  occupancy: number; handle: string; travelStyle?: unknown;
};

// Resolve the current owner before pagination so disabled hosts never occupy slots.
async function excludedHosts(viewer?: string) {
  if (!viewer) return [];
  const blocks = await UserBlock.find({ $or: [{ blockerId: viewer }, { blockedId: viewer }] })
    .select('blockerId blockedId').lean();
  return blocks.map(row => String(row.blockerId) === viewer ? row.blockedId : row.blockerId);
}

function publicRows(match: Record<string, unknown>, membership = false, excluded: Types.ObjectId[] = []): PipelineStage[] {
  return [
    { $match: { ...match, ...eligibleInvitation, recruitment: 'open', $expr: withinWindow() } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $project: {
      ...(membership && { members: 1, recruitmentRound: 1, rev: 1 }), title: 1, fellowship: 1, occupancy: { $size: { $ifNull: ['$members', []] } },
      owner: { $first: { $filter: { input: '$members', as: 'member', cond: { $eq: ['$$member.role', 'owner'] } } } },
    } },
    { $match: { 'owner.userId': { $nin: excluded } } },
    { $lookup: {
      from: User.collection.name, localField: 'owner.userId', foreignField: '_id', as: 'host',
      pipeline: [
        { $match: { accountType: 'personal', status: 'active', 'profile.handle': { $type: 'string', $ne: '' } } },
        { $project: { 'profile.handle': 1, ...(!membership && match._id ? { travelStyle: 1 } : {}) } },
      ],
    } },
    { $unwind: '$host' },
    { $project: { ...(membership && { members: 1, recruitmentRound: 1, rev: 1 }), title: 1, fellowship: 1, occupancy: 1, handle: '$host.profile.handle', travelStyle: '$host.travelStyle' } },
  ];
}

export async function listInvitations(q: string, page: number, limit: number, viewer?: string, filters: DiscoveryFilters = {}) {
  if (!env.ENABLE_FELLOWSHIP_RECRUITMENT) throw missing();
  // Only compare fields published on the invitation. Never query profile or itinerary dates.
  const { from, to, origin, pace, currency, min, max } = filters;
  const search = {
    ...(q && { 'fellowship.destination': new RegExp(escapeRegex(q), 'i') }),
    ...(origin && { 'fellowship.origin': new RegExp('^' + escapeRegex(origin) + '$', 'i') }),
    ...(pace && { 'fellowship.pace': pace }),
    ...(currency && { 'fellowship.budget.currency': currency,
      'fellowship.budget.min': { $lte: max ?? 100000000 },
      'fellowship.budget.max': { $gte: min ?? 0 } }),
    ...((from || to) && { $or: [
      { 'fellowship.month': null },
      { 'fellowship.month': { ...(from && { $gte: from }), ...(to && { $lte: to }) } },
    ] }),
  };
  const rows = await Trip.aggregate<PublicRow>([
    ...publicRows(search, false, await excludedHosts(viewer)),
    { $match: { $expr: { $lt: ['$occupancy', '$fellowship.capacity'] } } },
    { $skip: (page - 1) * limit }, { $limit: limit + 1 },
  ]);
  const items = rows.slice(0, limit).flatMap(row => {
    const pitch = ideaFields.safeParse({ ...row.fellowship, title: row.title });
    if (!pitch.success) return [];
    const { title, destination, month, capacity, introduction, budget } = pitch.data;
    const reasons = [
      (from || to) && (month ? 'Within your dates' : 'Flexible dates'),
      origin && 'From ' + pitch.data.origin,
      pace && pace + ' pace',
      currency && budget && 'Budget overlaps in ' + currency,
      q && 'Destination or activity matches',
    ].filter(Boolean);
    return [{ id: String(row._id), title, destination, month, capacity, introduction,
      handle: row.handle, occupancy: row.occupancy, budget, reasons }];
  });
  return { items, hasMore: rows.length > limit };
}

// Internal only. Membership is needed for authorization and never serialized publicly.
export async function invitationForRequest(id: string) {
  if (!env.ENABLE_FELLOWSHIP_RECRUITMENT || !Types.ObjectId.isValid(id)) return null;
  const [trip] = await Trip.aggregate<PublicRow & { members: { userId: Types.ObjectId; role: string }[] }>(
    publicRows({ _id: new Types.ObjectId(id) }, true)
  );
  if (!trip) return null;
  const pitch = ideaFields.safeParse({ ...trip.fellowship, title: trip.title });
  if (!pitch.success) return null;
  return { _id: trip._id, handle: trip.handle, pitch: pitch.data, rev: trip.rev, recruitmentRound: trip.recruitmentRound, members: trip.members, available: trip.occupancy < pitch.data.capacity };
}

export async function readInvitation(id: string, viewer?: string) {
  if (!env.ENABLE_FELLOWSHIP_RECRUITMENT || !Types.ObjectId.isValid(id)) throw missing();
  const [trip] = await Trip.aggregate<PublicRow>(publicRows({ _id: new Types.ObjectId(id) }, false, await excludedHosts(viewer)));
  if (!trip) throw missing();
  const pitch = ideaFields.safeParse({ ...trip.fellowship, title: trip.title });
  if (!pitch.success) throw missing();
  const { title, destination, introduction, origin, month, budget, pace,
    interests, languages, flexibleDetails, capacity } = pitch.data;
  return {
    title, destination, introduction, origin, month, pace, interests, languages,
    flexibleDetails, capacity, handle: trip.handle, occupancy: trip.occupancy,
    ...visibleStyle(trip.travelStyle, 'publicFields'),
    budget: budget && { min: budget.min, max: budget.max, currency: budget.currency },
  };
}

export async function setRecruitment(id: string, owner: string, baseRev: number, action: 'open' | 'renew' | 'pause' | 'close') {
  const open = action === 'open' || action === 'renew';
  if (!Types.ObjectId.isValid(id) || (open && !env.ENABLE_FELLOWSHIP_RECRUITMENT)) throw missing();
  // Allow a host to withdraw even during moderation or a global shutdown.
  const owned = { _id: id, workspace: 'personal', fellowship: { $exists: true }, isDeleted: false,
    members: { $elemMatch: { userId: owner, role: 'owner' } } };
  const trip = await Trip.findOne(owned).select('title fellowship rev recruitment startDate createdAt invitationExpiresAt').lean();
  if (!trip) throw missing();
  if (trip.rev !== baseRev) throw changed();
  if (open) {
    if (!await hostHandle(owner)) throw new AppError('Choose a traveller handle in your profile first.', 400);
    if (!ideaFields.safeParse({ ...trip.fellowship, title: trip.title }).success)
      throw new AppError('Complete your invitation before publishing.', 400);
  }
  const now = new Date();
  const dates = publicationDates(trip, now);
  if (open && dates.invitationExpiresAt <= now)
    throw new AppError('Update the travel dates before publishing.', 400);
  if (action === 'renew' && (trip.fellowship?.month || expired(trip, now))) throw changed();
  if (action === 'open' && trip.recruitment === 'open' && !expired(trip, now)) throw changed();
  const recruitment = open ? 'open' : action === 'pause' ? 'paused' : 'closed';
  const updated = await Trip.findOneAndUpdate({
    ...owned, rev: baseRev, ...(open && eligibleInvitation),
    ...(action === 'close' && { recruitment: { $in: ['paused', 'open'] } }),
    ...(action === 'pause' && { recruitment: 'open' }),
    ...(action === 'renew' && { recruitment: 'open', $expr: withinWindow() }),
    ...(action === 'open' && { $expr: { $gt: [dates.invitationExpiresAt, '$$NOW'] } }),
  }, { $set: { recruitment, ...(open && dates), ...(action === 'open' && { recruitmentRound: baseRev + 1 }) } },
  { new: true }).select('rev invitationExpiresAt renewalReminderAt');
  if (!updated) throw changed();
  if (action === 'open' || action === 'close') await closeIntroductions(id, baseRev);
  return { recruitment, rev: updated.rev, invitationExpiresAt: updated.invitationExpiresAt,
    renewalReminderAt: updated.renewalReminderAt };
}
