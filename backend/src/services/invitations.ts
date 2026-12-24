import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { recordDiscoverySearch } from './fellowshipMetrics.js';
import {
  buildEmptyResultAlternatives,
  rankEligibleFellowships,
} from './fellowshipRanking.js';
import { visibleStyle } from '../schemas/travelStyle.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { Types, type PipelineStage } from 'mongoose';
import Trip, { type ITrip } from '../models/Trip.js';
import { closeIntroductions, expired, publicationDates, withinWindow } from './invitationWindow.js';
import UserBlock from '../models/UserBlock.js';
import User from '../models/User.js';
import { ideaFields, type DiscoveryFilters } from '../schemas/fellowship.schema.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { sanitizeTripFor } from '../utils/sanitizeTrip.js';

const missing = () => new AppError('Invitation unavailable.', 404);
const changed = () => new AppError('This idea changed. Reopen it from My trips.', 409);

export const eligibleInvitation = {
  workspace: 'personal', agencyId: null, isDeleted: false, cancelledAt: null, fellowship: { $exists: true },
  status: { $in: ['draft', 'planned'] }, visibility: 'private', isPublic: false, shareId: null,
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
      ...(membership && { members: 1, recruitmentRound: 1, rev: 1 }), title: 1, fellowship: 1, createdAt: 1, occupancy: { $size: { $ifNull: ['$members', []] } },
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
    { $project: { ...(membership && { members: 1, recruitmentRound: 1, rev: 1 }), title: 1, fellowship: 1, occupancy: 1, createdAt: 1, handle: '$host.profile.handle', travelStyle: '$host.travelStyle' } },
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
  const rows = await Trip.aggregate<PublicRow & { createdAt?: Date }>([
    ...publicRows(search, false, await excludedHosts(viewer)),
    { $match: { $expr: { $lt: ['$occupancy', '$fellowship.capacity'] } } },
    { $limit: 200 },
  ]);
  const eligible = rows.flatMap(row => {
    const pitch = ideaFields.safeParse({ ...row.fellowship, title: row.title });
    if (!pitch.success) return [];
    const { title, destination, month, capacity, introduction, budget } = pitch.data;
    return [{
      id: String(row._id),
      title,
      destination,
      month,
      capacity,
      introduction,
      handle: row.handle,
      occupancy: row.occupancy,
      budget,
      origin: pitch.data.origin,
      pace: pitch.data.pace,
      interests: pitch.data.interests,
      createdAt: row.createdAt ?? null,
    }];
  });
  const ranked = rankEligibleFellowships(
    eligible,
    { from, to, origin, pace, interests: filters.interests, currency, min, max },
    page,
    limit
  );
  const items = ranked.items.map(({ compatibility, origin: _o, createdAt: _c, ...card }) => ({
    ...card,
    reasons: [
      ...compatibility.reasons,
      ...(q ? ['Destination or activity matches'] : []),
    ],
    matchScore: compatibility.score,
  }));
  void recordDiscoverySearch({
    searchId: randomUUID(),
    resultCount: items.length,
    failed: false,
  }).catch(() => undefined);
  return {
    items,
    hasMore: ranked.hasMore,
    ...(items.length === 0
      ? { alternatives: buildEmptyResultAlternatives({ q, from, to, origin, pace, currency }) }
      : {}),
  };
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
  const trip = await Trip.findOne(owned).select('title fellowship rev recruitment status cancelledAt startDate createdAt invitationExpiresAt').lean();
  if (!trip) throw missing();
  if (trip.rev !== baseRev) throw changed();
  if (open) {
    if (trip.cancelledAt || trip.status === 'ongoing' || trip.status === 'completed') {
      throw new AppError('Recruitment is closed after departure or cancellation.', 409);
    }
    if (!await hostHandle(owner)) throw new AppError('Choose a traveller handle in your profile first.', 400, 'HANDLE_REQUIRED');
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

export const enablePlanRecruitmentSchema = z.object({
  baseRev: z.number().int().positive(),
  idea: ideaFields,
  open: z.boolean().default(false),
}).strict();

export type EnablePlanRecruitmentInput = z.infer<typeof enablePlanRecruitmentSchema>;

/**
 * Pure eligibility check for Phase 22 opt-in recruitment on an existing private
 * plan. Rejects gallery-published trips, active share links, agency trips,
 * non-draft/planned trips, and capacities below current occupancy.
 */
export function assertPlanCanRecruit(
  trip: {
    workspace?: string;
    agencyId?: unknown;
    visibility?: string;
    publishedAt?: Date | null;
    isPublic?: boolean;
    shareId?: string | null;
    status?: string;
    fellowship?: unknown;
    cancelledAt?: Date | null;
    members?: Array<unknown>;
    moderation?: { hiddenAt?: Date | null } | null;
  },
  capacity: number
) {
  if (trip.workspace === 'agency' || trip.agencyId) {
    throw new AppError('Agency trips cannot recruit peer travellers.', 404);
  }
  if (trip.cancelledAt) {
    throw new AppError('Cancelled trips cannot open recruitment.', 409);
  }
  if (trip.fellowship) {
    throw new AppError('This trip already has fellowship recruitment configured.', 409);
  }
  if (trip.visibility === 'public' || trip.publishedAt) {
    throw new AppError('Unpublish this trip from the gallery before recruiting as a fellowship.', 409);
  }
  if (trip.isPublic || trip.shareId || trip.visibility === 'unlisted') {
    throw new AppError('Revoke the share link before opening this private plan to a fellowship.', 409);
  }
  if (trip.status !== 'draft' && trip.status !== 'planned') {
    throw new AppError('Only draft or planned trips can open recruitment.', 409);
  }
  if (trip.moderation?.hiddenAt) {
    throw new AppError('This trip cannot open recruitment while moderated.', 409);
  }
  const occupancy = Array.isArray(trip.members) ? trip.members.length : 1;
  if (capacity < occupancy) {
    throw new AppError(`Group size must be at least ${occupancy} to include current members.`, 409);
  }
}

/**
 * Opts an existing private personal plan into fellowship recruitment without
 * altering its itinerary, visibility, members, or chat history.
 */
export async function enablePlanRecruitment(
  trip: ITrip,
  ownerId: string,
  input: EnablePlanRecruitmentInput
) {
  if (input.open && !env.ENABLE_FELLOWSHIP_RECRUITMENT) {
    throw missing();
  }
  assertPlanCanRecruit(trip, input.idea.capacity);
  if (trip.rev !== input.baseRev) {
    throw changed();
  }
  if (input.open && !(await hostHandle(ownerId))) {
    throw new AppError('Choose a traveller handle in your profile first.', 400, 'HANDLE_REQUIRED');
  }
  const { title: _title, ...fellowship } = input.idea;
  const now = new Date();
  const dates = publicationDates({ startDate: trip.startDate, createdAt: trip.createdAt, fellowship }, now);
  if (input.open && dates.invitationExpiresAt <= now) {
    throw new AppError('Update the travel dates before publishing.', 400);
  }

  const recruitment = input.open ? 'open' : 'paused';
  const updated = await Trip.findOneAndUpdate(
    {
      _id: trip._id,
      rev: input.baseRev,
      workspace: 'personal',
      agencyId: null,
      isDeleted: false,
      visibility: 'private',
      isPublic: { $ne: true },
      shareId: null,
      publishedAt: null,
      fellowship: { $exists: false },
      status: { $in: ['draft', 'planned'] },
      'moderation.hiddenAt': null,
      members: { $elemMatch: { userId: ownerId, role: 'owner' } },
      $expr: { $lte: [{ $size: '$members' }, input.idea.capacity] },
    },
    {
      $set: {
        fellowship,
        recruitment,
        ...(input.open && {
          ...dates,
          recruitmentRound: input.baseRev + 1,
        }),
      },
    },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw changed();
  }
  return { ...sanitizeTripFor(updated, 'owner'), role: 'owner' as const };
}
