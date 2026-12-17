import { Types } from 'mongoose';
import Agency from '../../models/Agency.js';
import AgencyClient from '../../models/AgencyClient.js';
import AgencyMember from '../../models/AgencyMember.js';
import AgencyPackage from '../../models/AgencyPackage.js';
import AgencyProposalLink from '../../models/AgencyProposalLink.js';
import AgencyQuote, { type QuoteStatus } from '../../models/AgencyQuote.js';
import Trip from '../../models/Trip.js';
import { AppError } from '../../utils/AppError.js';
import { escapeRegex } from '../../utils/escapeRegex.js';
import { sanitizeTripFor } from '../../utils/sanitizeTrip.js';
import {
  agencyCan,
  decideAgencyAccess,
  mapAgencyRoleToTripRole,
  type AgencyRole,
} from './access.js';
import { recordAgencyAudit } from './audit.js';
import { assertAgencyClient } from './clients.js';
import { effectiveQuoteStatus } from './quotes.js';

/**
 * Agency trip library (Agency Workspace A2).
 *
 * Every query in this module is triple-scoped: `workspace: 'agency'`,
 * `agencyId` and (where relevant) `isDeleted`. That is the tenant boundary; a
 * trip id from another agency must answer 404 through the same code path as a
 * nonexistent id.
 */

export const AGENCY_TRIP_SUMMARY_SELECT = [
  'userId',
  'workspace',
  'agencyId',
  'assignedTo',
  'clientId',
  'title',
  'status',
  'version',
  'hasEdited',
  'rev',
  'startDate',
  'endDate',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'archivedAt',
  'members',
  'tripDetails.trip_title',
  'tripDetails.duration_days',
  'tripDetails.budget_per_person',
  'tripDetails.group_type',
  'tripDetails.season',
].join(' ');

const AGENCY_TRASH_SELECT = [
  AGENCY_TRIP_SUMMARY_SELECT,
  'tripDetails.trip_title',
].join(' ');

export interface AgencyTripListInput {
  agencyId: string;
  role: AgencyRole;
  search?: string;
  status?: string;
  /** Filter by assignee: a member user id or 'unassigned' (A8). */
  assignedTo?: string;
  /** true = only archived trips; default excludes them (A8). */
  archived?: boolean;
  /** Inclusive `YYYY-MM-DD` lower bound, used by the overview and pickers. */
  startDateFrom?: string;
  page?: number;
  limit?: number;
}

export interface AgencyTripListResult {
  trips: any[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * The commercial state of a trip, for the library table (M9 follow-up). It is
 * a read-only badge set: client name, package visibility, the latest quote's
 * effective status and what the newest client proposal is waiting on.
 */
export interface AgencyTripSummary {
  clientName: string | null;
  packageState: 'none' | 'draft' | 'published';
  quoteStatus: QuoteStatus | null;
  quoteNumber: string | null;
  proposalState: 'none' | 'active' | 'accepted' | 'declined' | 'expired';
}

const EMPTY_TRIP_SUMMARY: AgencyTripSummary = {
  clientName: null,
  packageState: 'none',
  quoteStatus: null,
  quoteNumber: null,
  proposalState: 'none',
};

/**
 * One batch read per collection, all tenant-scoped by the same agency id and a
 * bounded set of trip ids. The list is polled, so this must stay four queries no
 * matter how many trips the library holds.
 */
async function loadAgencyTripSummaries(
  agencyId: string,
  trips: any[]
): Promise<Map<string, AgencyTripSummary>> {
  const summaries = new Map<string, AgencyTripSummary>();
  const tripIds = trips.map((trip) => trip?._id).filter(Boolean);
  if (tripIds.length === 0) return summaries;

  const clientIds = [
    ...new Set(
      trips
        .map((trip) => (trip?.clientId ? String(trip.clientId) : ''))
        .filter((id) => Types.ObjectId.isValid(id))
    ),
  ];

  const [packages, quotes, links, clients] = await Promise.all([
    AgencyPackage.find({ agencyId, tripId: { $in: tripIds } })
      .select('tripId state')
      .lean(),
    AgencyQuote.find({ agencyId, tripId: { $in: tripIds } })
      .select('tripId number version status validUntil')
      .sort({ version: -1 })
      .lean(),
    AgencyProposalLink.find({ agencyId, tripId: { $in: tripIds } })
      .select('tripId expiresAt revokedAt acceptedAt declinedAt')
      .lean(),
    clientIds.length > 0
      ? AgencyClient.find({ agencyId, _id: { $in: clientIds } })
          .select('name')
          .lean()
      : Promise.resolve([] as any[]),
  ]);

  const packageByTrip = new Map<string, 'draft' | 'published'>();
  for (const row of packages as any[]) {
    const key = String(row.tripId);
    if (row.state === 'published' || !packageByTrip.has(key)) {
      packageByTrip.set(key, row.state === 'published' ? 'published' : 'draft');
    }
  }

  const quoteByTrip = new Map<string, { status: QuoteStatus; number: string }>();
  for (const row of quotes as any[]) {
    const key = String(row.tripId);
    if (quoteByTrip.has(key)) continue;
    quoteByTrip.set(key, {
      status: effectiveQuoteStatus(row),
      number: String(row.number || ''),
    });
  }

  const linkStates = new Map<string, Set<string>>();
  const now = Date.now();
  for (const row of links as any[]) {
    const key = String(row.tripId);
    const state = row.acceptedAt
      ? 'accepted'
      : row.declinedAt
        ? 'declined'
        : row.revokedAt ||
            !Number.isFinite(new Date(row.expiresAt).getTime()) ||
            new Date(row.expiresAt).getTime() <= now
          ? 'expired'
          : 'active';
    const bucket = linkStates.get(key) ?? new Set<string>();
    bucket.add(state);
    linkStates.set(key, bucket);
  }

  const clientNames = new Map<string, string>();
  for (const row of clients as any[]) {
    const name = String(row.name || '').trim();
    if (name) clientNames.set(String(row._id), name);
  }

  for (const trip of trips) {
    const key = String(trip._id);
    const quote = quoteByTrip.get(key) ?? null;
    const states = linkStates.get(key);
    const proposalState: AgencyTripSummary['proposalState'] = !states
      ? 'none'
      : states.has('accepted')
        ? 'accepted'
        : states.has('active')
          ? 'active'
          : states.has('declined')
            ? 'declined'
            : 'expired';

    summaries.set(key, {
      clientName: trip.clientId
        ? clientNames.get(String(trip.clientId)) ?? null
        : null,
      packageState: packageByTrip.get(key) ?? 'none',
      quoteStatus: quote?.status ?? null,
      quoteNumber: quote?.number || null,
      proposalState,
    });
  }

  return summaries;
}

function agencyRoleForTrip(role: AgencyRole) {
  const tripRole = mapAgencyRoleToTripRole(role);
  if (!tripRole) {
    throw new AppError('This agency role is not valid.', 403);
  }
  return tripRole;
}

/** Lists live agency trips visible to every member of the tenant. */
export async function listAgencyTrips(
  input: AgencyTripListInput
): Promise<AgencyTripListResult> {
  const page = Math.max(1, Math.floor(Number(input.page) || 1));
  const limit = Math.min(Math.max(Math.floor(Number(input.limit) || 200), 1), 200);

  const query: Record<string, any> = {
    workspace: 'agency',
    agencyId: input.agencyId,
    isDeleted: { $ne: true },
  };

  if (input.archived) {
    query.archivedAt = { $ne: null };
  } else {
    query.archivedAt = null;
  }

  if (input.status && input.status !== 'all') {
    query.status = input.status;
  }
  if (input.assignedTo) {
    if (input.assignedTo === 'unassigned') {
      query.assignedTo = null;
    } else if (Types.ObjectId.isValid(input.assignedTo)) {
      query.assignedTo = input.assignedTo;
    } else {
      throw new AppError('Choose a valid agency team member.', 400);
    }
  }
  if (input.startDateFrom) {
    query.startDate = { $gte: input.startDateFrom };
  }
  if (input.search && input.search.trim()) {
    const searchRegex = new RegExp(escapeRegex(input.search.trim().slice(0, 80)), 'i');
    query.$or = [{ title: searchRegex }, { 'tripDetails.trip_title': searchRegex }];
  }

  const [trips, total] = await Promise.all([
    Trip.find(query)
      .sort({ updatedAt: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select(AGENCY_TRIP_SUMMARY_SELECT),
    Trip.countDocuments(query),
  ]);

  const role = agencyRoleForTrip(input.role);
  const summaries = await loadAgencyTripSummaries(input.agencyId, trips);
  return {
    trips: trips.map((trip) => ({
      ...sanitizeTripFor(trip, role),
      role,
      agencySummary:
        summaries.get(String((trip as any)._id)) ?? EMPTY_TRIP_SUMMARY,
    })),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export interface AgencyTripOverview {
  total: number;
  upcomingCount: number;
  next: any[];
}

/**
 * The Overview's three numbers and three rows. Counting before slicing is the
 * point: the tile must not report "3 coming up" because the list was trimmed.
 */
export async function getAgencyTripOverview(
  agencyId: string,
  role: AgencyRole
): Promise<AgencyTripOverview> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const base = {
    workspace: 'agency',
    agencyId,
    isDeleted: { $ne: true },
    archivedAt: null,
  };
  const upcoming = { ...base, startDate: { $gte: today } };

  const [total, upcomingCount, rows] = await Promise.all([
    Trip.countDocuments(base),
    Trip.countDocuments(upcoming),
    Trip.find(upcoming)
      .sort({ startDate: 1, _id: 1 })
      .limit(3)
      .select(AGENCY_TRIP_SUMMARY_SELECT),
  ]);

  const tripRole = agencyRoleForTrip(role);
  const summaries = await loadAgencyTripSummaries(agencyId, rows);
  return {
    total,
    upcomingCount,
    next: rows.map((trip) => ({
      ...sanitizeTripFor(trip, tripRole),
      role: tripRole,
      agencySummary:
        summaries.get(String((trip as any)._id)) ?? EMPTY_TRIP_SUMMARY,
    })),
  };
}

/** Owner/admin-only agency trash, newest deletion first. */
export async function listAgencyDeletedTrips(
  agencyId: string,
  role: AgencyRole
) {
  const trips = await Trip.find({
    workspace: 'agency',
    agencyId,
    isDeleted: true,
  })
    .sort({ deletedAt: -1, updatedAt: -1 })
    .limit(100)
    .select(AGENCY_TRASH_SELECT);

  return trips.map((trip) => ({
    ...sanitizeTripFor(trip, 'owner'),
    role: 'owner' as const,
  }));
}

export interface CreateAgencyTripInput {
  agencyId: string;
  userId: string;
  role: AgencyRole;
  title: string;
  destination?: string;
  startEmpty?: boolean;
  startDate?: string;
  endDate?: string;
  assignedTo?: string;
  /** An inherited lead assignment can fall back to the creator. */
  preferredAssignee?: string;
  clientId?: string | null;
  /**
   * Pre-generated id for callers that must claim the id before creating the
   * trip (the enquiry hand-off links the lead to the trip in one step).
   */
  tripId?: Types.ObjectId;
  /**
   * Copy the plan from another trip in the same tenant. A package enquiry uses
   * this to give the client its own editable trip while the catalogue trip
   * behind the published package stays untouched.
   */
  cloneFromTripId?: string;
}

function parseDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('Enter a valid trip date.', 400);
  }
  return date;
}

function dayCount(startDate?: Date, endDate?: Date): number {
  if (!startDate || !endDate) return 1;
  const days = Math.floor((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;
  return Math.min(30, Math.max(1, days));
}

/** A blank but fully-shaped itinerary so every editor tab can render. */
export function blankAgencyItinerary(title: string, days: number): Record<string, any> {
  return {
    trip_title: title,
    duration_days: days,
    budget_per_person: 0,
    season: 'Any season',
    group_type: 'Group',
    highlights: [],
    weather_advisory: {
      expected_weather: '',
      packing_tips: [],
      risks: [],
      seasonal_highlights: [],
    },
    day_by_day_itinerary: Array.from({ length: days }, (_, index) => ({
      day: index + 1,
      title: `Day ${index + 1}`,
      activities: [],
      stay_recommendations: [],
      transport: [],
      food_spots: [],
      pro_tip: [],
      permit_required: false,
    })),
    budget_breakdown: {
      accommodation: 0,
      food_and_drinks: 0,
      activities_and_entry: 0,
      local_transport: 0,
      miscellaneous_buffer: 0,
      total: 0,
    },
    local_transport: {
      walking: '',
      auto_rickshaw: '',
      local_buses: '',
      shared_cabs: '',
      tips: [],
    },
    footnotes_safety_tips: {
      cultural_etiquette: [],
      safety: [],
      payment: { upi: '', cash: '' },
      permits: { rohtang_pass_required: false, apply_online: '' },
      connectivity: { wifi: '', mobile_networks: '' },
    },
  };
}

async function assertAgencyAssignee(agencyId: string, userId: string): Promise<void> {
  if (!Types.ObjectId.isValid(userId)) {
    throw new AppError('Choose a valid agency team member.', 400);
  }
  const member = await AgencyMember.exists({ agencyId, userId });
  if (!member) {
    throw new AppError('That person is not part of this agency.', 400);
  }
}

function itineraryDayCount(details: any): number {
  const rows = Array.isArray(details?.day_by_day_itinerary)
    ? details.day_by_day_itinerary.length
    : 0;
  const declared = Number(details?.duration_days);
  return Math.min(30, Math.max(1, rows || (Number.isFinite(declared) ? declared : 1)));
}

function cloneAgencyItinerary(
  source: any,
  title: string,
  days: number
): Record<string, any> {
  const cloned = source
    ? JSON.parse(JSON.stringify(source))
    : blankAgencyItinerary(title, days);
  cloned.trip_title = title;
  cloned.duration_days = days;
  const rows = Array.isArray(cloned.day_by_day_itinerary)
    ? cloned.day_by_day_itinerary
    : [];
  const blankDay = blankAgencyItinerary(title, 1).day_by_day_itinerary[0];
  cloned.day_by_day_itinerary = Array.from({ length: days }, (_, index) => ({
    ...(rows[index] ?? { ...JSON.parse(JSON.stringify(blankDay)), title: `Day ${index + 1}` }),
    day: index + 1,
  }));
  return cloned;
}

function cloneCustomRoutes(routes: any, days: number): any[] {
  return (Array.isArray(routes) ? routes : [])
    .filter((route) => !route?.day || Number(route.day) <= days)
    .map((route) => ({
      name: route.name,
      day: route.day,
      color: route.color,
      mode: route.mode,
      points: route.points,
      distanceKm: route.distanceKm,
    }));
}

async function loadCloneSource(agencyId: string, tripId: string): Promise<any> {
  if (!Types.ObjectId.isValid(tripId)) return null;
  const source = await Trip.findOne({
    _id: tripId,
    agencyId,
    workspace: 'agency',
    isDeleted: { $ne: true },
  })
    .select('tripDetails customRoutes')
    .lean();
  return source as any;
}

export async function createAgencyTrip(input: CreateAgencyTripInput) {
  const title = input.title.trim() || 'Untitled agency trip';
  const startDate = parseDate(input.startDate);
  const endDate = parseDate(input.endDate);
  if (startDate && endDate && endDate < startDate) {
    throw new AppError('The end date cannot be before the start date.', 400);
  }

  const preferred = input.preferredAssignee;
  const inherited = !input.assignedTo && preferred && Types.ObjectId.isValid(preferred)
    && await AgencyMember.exists({
      agencyId: input.agencyId,
      userId: preferred,
      role: { $in: ['owner', 'admin', 'planner'] },
    });
  const assignedTo = inherited && preferred ? preferred : input.assignedTo || input.userId;
  if (!inherited) await assertAgencyAssignee(input.agencyId, assignedTo);
  if (input.clientId) {
    await assertAgencyClient(input.agencyId, input.clientId);
  }

  let tripDetails = blankAgencyItinerary(title, dayCount(startDate, endDate));
  if (input.startEmpty) tripDetails.day_by_day_itinerary = [];
  if (input.destination) tripDetails.destination = input.destination;
  let clonedRoutes: any[] | undefined;
  if (input.cloneFromTripId) {
    const source = await loadCloneSource(input.agencyId, input.cloneFromTripId);
    if (source) {
      const sourceDays = itineraryDayCount(source.tripDetails);
      // Dates the traveller picked win; a flexible lead keeps the package length.
      const days =
        startDate && endDate ? dayCount(startDate, endDate) : sourceDays;
      tripDetails = cloneAgencyItinerary(source.tripDetails, title, days);
      clonedRoutes = cloneCustomRoutes(source.customRoutes, days);
      if (input.startEmpty && !tripDetails.day_by_day_itinerary.some((day: any) => {
        const dayTitle = typeof day.title === 'string' ? day.title.trim() : '';
        return (dayTitle && dayTitle !== `Day ${day.day}`) || day.image || day.permit_required ||
          ['activities', 'stay_recommendations', 'transport', 'food_spots', 'pro_tip']
            .some((key) => Array.isArray(day[key]) && day[key].length > 0);
      })) {
        tripDetails.day_by_day_itinerary = [];
      }
    }
  }

  const trip = new Trip({
    ...(input.tripId ? { _id: input.tripId } : {}),
    userId: input.userId,
    workspace: 'agency',
    agencyId: input.agencyId,
    assignedTo,
    clientId: input.clientId || undefined,
    title,
    status: 'draft',
    isDeleted: false,
    startDate,
    endDate,
    tripDetails,
    ...(clonedRoutes && clonedRoutes.length ? { customRoutes: clonedRoutes } : {}),
  });
  await trip.save();

  const role = agencyRoleForTrip(input.role);
  return { ...sanitizeTripFor(trip, role), role };
}

export interface UpdateAgencyTripInput {
  agencyId: string;
  role: AgencyRole;
  assignedTo?: string | null;
  clientId?: string | null;
}

/** Metadata-only update for the agency library (currently assignment/client). */
export async function updateAgencyTrip(trip: any, input: UpdateAgencyTripInput) {
  // The route guard scopes the doc, but the service defends its own boundary:
  // a trip document from another tenant or workspace must never be mutated.
  if (
    !trip ||
    String(trip.agencyId) !== String(input.agencyId) ||
    trip.workspace !== 'agency' ||
    trip.isDeleted
  ) {
    throw new AppError('Trip not found', 404);
  }
  if (trip.archivedAt) {
    throw new AppError(
      'This trip is archived. Unarchive it before making changes.',
      409
    );
  }
  if (input.assignedTo !== undefined) {
    if (input.assignedTo === null || input.assignedTo === '') {
      trip.assignedTo = undefined;
    } else {
      await assertAgencyAssignee(input.agencyId, input.assignedTo);
      trip.assignedTo = input.assignedTo;
    }
  }

  if (input.clientId !== undefined) {
    if (input.clientId === null || input.clientId === '') {
      trip.clientId = undefined;
    } else {
      await assertAgencyClient(input.agencyId, input.clientId);
      trip.clientId = input.clientId;
    }
  }

  await trip.save();
  const role = agencyRoleForTrip(input.role);
  return { ...sanitizeTripFor(trip, role), role };
}

export interface AgencyGenerationContext {
  agencyId: string;
  agencyName: string;
  role: AgencyRole;
}

/**
 * Authorizes an agency generation request before any paid AI call is made.
 * A personal user gets the same 404 as an unknown agency, so ids cannot be
 * probed; a viewer/planner below planner gets a 403.
 */
export async function authorizeAgencyGeneration(
  agencyId: string,
  userId: string
): Promise<AgencyGenerationContext> {
  if (!Types.ObjectId.isValid(agencyId)) {
    throw new AppError('Agency not found', 404);
  }

  const [agency, member] = await Promise.all([
    Agency.findById(agencyId),
    AgencyMember.findOne({ agencyId, userId }),
  ]);
  if (agency && agency.status !== 'active') {
    // Suspended tenants fail closed even if a long-lived route bypasses the
    // per-request guard (PA0 §4.4).
    throw new AppError('Agency not found', 404);
  }
  const decision = decideAgencyAccess(agency, member, 'planner');
  if (decision.status === 404) throw new AppError('Agency not found', 404);
  if (decision.status === 403) {
    throw new AppError(
      "You don't have permission to create trips in this agency.",
      403
    );
  }

  return {
    agencyId,
    agencyName: agency?.name || 'Agency',
    role: decision.role!,
  };
}

/** Agency trips cannot be handed to a personal user as `owner`. */
export async function ensureAgencyDuplicateAllowed(
  trip: any,
  role: AgencyRole | undefined,
  agencyStaff: boolean
): Promise<void> {
  if (trip.workspace !== 'agency') return;
  if (!agencyStaff || !role) {
    throw new AppError(
      'Only agency team members can duplicate an agency trip.',
      403
    );
  }
  if (role === 'viewer') {
    throw new AppError(
      "You don't have permission to duplicate trips in this agency.",
      403
    );
  }
}

export function agencyTripCopyFields(trip: any, userId: string) {
  return {
    workspace: 'agency' as const,
    agencyId: trip.agencyId,
    assignedTo: userId,
    clientId: trip.clientId,
  };
}

async function setArchivedState(
  input: {
    agencyId: string;
    tripId: string;
    role: AgencyRole;
    actorId: string;
  },
  archived: boolean
) {
  if (!agencyCan(input.role, 'admin')) {
    throw new AppError("You don't have permission to archive trips.", 403);
  }
  if (!Types.ObjectId.isValid(input.tripId)) {
    throw new AppError('Trip not found', 404);
  }
  const trip = await Trip.findOne({
    _id: input.tripId,
    workspace: 'agency',
    agencyId: input.agencyId,
    isDeleted: { $ne: true },
  });
  if (!trip) throw new AppError('Trip not found', 404);
  if (archived === Boolean(trip.archivedAt)) {
    throw new AppError(
      archived
        ? 'This trip is already archived.'
        : 'This trip is not archived.',
      409
    );
  }
  trip.archivedAt = archived ? new Date() : undefined;
  await trip.save();
  await recordAgencyAudit({
    agencyId: input.agencyId,
    actorId: input.actorId,
    action: archived ? 'trip.archived' : 'trip.unarchived',
    targetType: 'Trip',
    targetId: input.tripId,
    metadata: { title: String(trip.title || '') },
  });
  return {
    ...sanitizeTripFor(trip, agencyRoleForTrip(input.role)),
    role: agencyRoleForTrip(input.role),
  };
}

/** A8: moves a live trip out of the active list; pinned exports/shares stay. */
export function archiveAgencyTrip(input: {
  agencyId: string;
  tripId: string;
  role: AgencyRole;
  actorId: string;
}) {
  return setArchivedState(input, true);
}

export function unarchiveAgencyTrip(input: {
  agencyId: string;
  tripId: string;
  role: AgencyRole;
  actorId: string;
}) {
  return setArchivedState(input, false);
}
