import { Request, Response } from 'express';
import crypto from 'crypto';
import { generateWithFallback, generateStreamWithFallback } from '../services/ai/index.js';
import {
  isAbortError,
  shouldPersistGeneration,
  throwIfAborted,
} from '../services/ai/generationGuard.js';
import { normalizeGeneratedItinerary } from '../services/ai/normalize.js';
import {
  PROMPT_VERSION,
  buildPromptText,
  buildDayAlternativePrompt,
  computeInterestWeights,
  adaptPromptForSeason,
  assignVariant,
  resolveLanguage,
} from '../services/ai/prompt.js';
import { scoreItinerary } from '../services/ai/quality.js';
import { buildTripHistorySummary } from '../services/itinerary/context.js';
import {
  discardGenerationAttemptTrip,
  findTripByGenerationAttempt,
} from '../services/itinerary/generationAttempts.js';
import { listDeletedTrips, purgeTripCascade } from '../services/itinerary/trash.js';
import {
  agencyTripCopyFields,
  authorizeAgencyGeneration,
  ensureAgencyDuplicateAllowed,
} from '../services/agency/trips.js';
import {
  mapAgencyRoleToTripRole,
} from '../services/agency/access.js';
import type { TripRole } from '../services/collab/access.js';
import { isValidCoord } from '../services/geo/distance.js';
import { DailyWeather, getWeatherForecast } from '../services/geo/weather.js';
import { RoutingDayInput, analyzeWeatherRouting } from '../services/geo/weatherRouting.js';
import {
  isValidPermutation,
  applyOrder,
  moveItem,
  renumberDays,
  updateActivityInDays,
} from '../services/itinerary/editing.js';
import Trip from '../models/Trip.js';
import TripInvite from '../models/TripInvite.js';
import { Types } from 'mongoose';
import { catchAsync } from '../utils/catchAsync.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { sanitizeTripFor } from '../utils/sanitizeTrip.js';
import { roleOf } from '../services/collab/access.js';
import { tripContext } from '../middleware/tripAccess.middleware.js';
import { findPublicSharedTrip, projectPublicTrip } from '../services/collab/publicTrip.js';
import { countPendingJoinRequests } from '../services/gallery/joinRequests.js';
import {
  sanitizeTripMediaRefs,
  stripTripMediaRefs,
} from '../services/tripMedia/media.js';
import { setTripPublication } from '../services/gallery/publish.js';
import { cloneGalleryTrip as clonePublishedTrip } from '../services/gallery/clone.js';
import { closeIntroductions } from '../services/invitationWindow.js';
import { assertTripStatusTransition } from '../services/itinerary/tripLifecycle.js';
import { AuthenticatedRequest } from '../types/index.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';

function parseItineraryJson(rawResponse: string): Record<string, any> {
  const cleaned = rawResponse
    .replace(/^```json\s*/im, '')
    .replace(/^```\s*/im, '')
    .replace(/```\s*$/m, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    // Attempt to extract JSON between first '{' and last '}'
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const extracted = cleaned.substring(startIdx, endIdx + 1);
      return JSON.parse(extracted);
    }
    throw new AppError('We were unable to format your travel itinerary. Please try generating again.', 500);
  }
}

// Maximum number of historical version snapshots retained per trip (F13) —
// configurable so deployments trade document size against undo depth.
const MAX_VERSIONS = env.VERSIONS_MAX;

/**
 * Pushes a snapshot of the trip's *current* state into its version history.
 * Must be called BEFORE mutating tripDetails so the snapshot captures the
 * pre-change state. Trims history to the most recent MAX_VERSIONS entries.
 */
function snapshotCurrent(trip: any, note?: string): void {
  if (!Array.isArray(trip.versions)) {
    trip.versions = [];
  }
  trip.versions.push({
    version: trip.version ?? 1,
    title: trip.title,
    tripDetails: JSON.parse(JSON.stringify(trip.tripDetails || {})),
    savedAt: new Date(),
    note,
  });
  if (trip.versions.length > MAX_VERSIONS) {
    trip.versions = trip.versions.slice(trip.versions.length - MAX_VERSIONS);
  }
}

/** Extracts the editable day-by-day array from a trip, or throws a friendly error. */
function getItineraryDays(trip: any): any[] {
  const itinerary = trip?.tripDetails?.day_by_day_itinerary;
  if (!Array.isArray(itinerary)) {
    throw new AppError('This trip does not contain a day-by-day itinerary to edit.', 400);
  }
  return itinerary;
}

/** Finds the array index of a day by its (1-based) day number. */
function findDayIndex(itinerary: any[], day: number): number {
  const index = itinerary.findIndex((d) => Number(d?.day) === Number(day));
  if (index === -1) {
    throw new AppError(`Day ${day} was not found in this itinerary.`, 404);
  }
  return index;
}

interface GenerateBody {
  destination: string;
  title?: string;
  days: number;
  budget: number;
  startdate: string;
  enddate: string;
  interests: string[] | string;
  groupType: string;
  language?: string;
  preferences?: Record<string, any>;
  agencyId?: string;
}

/** Tenant fields for a generated trip; authorizes agency creation first. */
async function generationTripFields(
  req: AuthenticatedRequest,
  agencyId?: string
): Promise<Record<string, any>> {
  if (!agencyId) return { workspace: 'personal' };
  const agency = await authorizeAgencyGeneration(agencyId, req.userId!);
  return {
    workspace: 'agency',
    agencyId: agency.agencyId,
    assignedTo: req.userId,
  };
}

/** Normalizes the `interests` field (array or comma-separated string) to a clean array. */
function normalizeInterests(interests: string[] | string): string[] {
  return (Array.isArray(interests) ? interests : String(interests || '').split(','))
    .map((i) => String(i).trim())
    .filter(Boolean);
}

/** Parses an optional `YYYY-MM-DD`-style value into a Date (or undefined). */
function parseTripDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Resolves the planned trip window persisted on the trip. When the user only
 * supplied a start date, the end date is derived from the trip length. The
 * window drives per-day weather forecasts (Milestone 4).
 */
function resolveTripWindow(startdate?: string, enddate?: string, days?: number) {
  const startDate = parseTripDate(startdate);
  let endDate = parseTripDate(enddate);
  if (!endDate && startDate && Number(days) > 0) {
    endDate = new Date(startDate.getTime() + (Number(days) - 1) * 24 * 60 * 60 * 1000);
  }
  return { startDate, endDate };
}

/**
 * Assembles the rich generation metadata persisted on every trip (Milestone 2).
 * Captures the prompt version, A/B variant, language, season, interest weights,
 * provider/cache status, quality score and an echo of the request so future
 * generations can be personalized and analysed.
 */
function buildGenerationMeta(opts: {
  body: GenerateBody;
  variant: 'A' | 'B';
  parsedItinerary: Record<string, any>;
  historyUsed: boolean;
  provider: string;
  cached: boolean;
}): Record<string, any> {
  const { body, variant, parsedItinerary, historyUsed, provider, cached } = opts;
  const interests = normalizeInterests(body.interests);
  const season = adaptPromptForSeason(body.startdate, body.destination);
  const language = resolveLanguage(body.language).code;
  const quality = scoreItinerary(parsedItinerary, {
    expectedDays: Number(body.days),
    interests,
  });

  return {
    promptVersion: PROMPT_VERSION,
    variant,
    language,
    season: season.name,
    interestWeights: computeInterestWeights(interests),
    historyUsed,
    provider,
    cached,
    qualityScore: quality.score,
    qualityGrade: quality.grade,
    qualityIssues: quality.issues.map((issue) => issue.code),
    request: {
      destination: body.destination,
      days: Number(body.days),
      budget: Number(body.budget),
      startdate: body.startdate,
      enddate: body.enddate,
      interests,
      groupType: body.groupType,
      language,
      preferences: body.preferences || {},
    },
    generatedAt: new Date(),
  };
}

export const generateItinerary = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as GenerateBody;
    const { destination, days, budget, startdate, enddate, interests, groupType, language, preferences } =
      body;
    const tenantFields = await generationTripFields(req, body.agencyId);

    const variant = assignVariant(req.userId);
    const history = await buildTripHistorySummary(req.userId);

    const promptText = buildPromptText({
      destination,
      days,
      budget,
      startdate,
      enddate,
      interests,
      groupType,
      language,
      preferences,
      history,
      variant,
    });

    const result = await generateWithFallback(promptText);
    const parsedItinerary = normalizeGeneratedItinerary(parseItineraryJson(result.text));
    if (body.agencyId && body.title) parsedItinerary.trip_title = body.title;

    const generationMeta = buildGenerationMeta({
      body,
      variant,
      parsedItinerary,
      historyUsed: Boolean(history),
      provider: result.provider,
      cached: result.cached,
    });

    const trip = new Trip({
      userId: req.userId,
      ...tenantFields,
      title: parsedItinerary.trip_title,
      status: 'planned',
      isDeleted: false,
      tripDetails: parsedItinerary,
      promptVersion: PROMPT_VERSION,
      generationMeta,
      ...resolveTripWindow(startdate, enddate, days),
    });
    await trip.save();

    res.status(200).json({ ...sanitizeTripFor(trip, 'owner'), role: 'owner' as const });
  }
);

export const generateItineraryStream = async (req: AuthenticatedRequest, res: Response) => {
  const body = req.body as GenerateBody;
  const { destination, days, budget, startdate, enddate, interests, groupType, language, preferences } =
    body;

  // A generation attempt is a logical submit→cancel→retry session. Reusing its
  // key means a request that finished saving just as the traveller cancelled is
  // replayed on retry rather than duplicated in the dashboard.
  const rawAttemptId = req.get('x-generation-attempt')?.trim();
  const attemptId =
    rawAttemptId && /^[A-Za-z0-9_-]{8,100}$/.test(rawAttemptId) ? rawAttemptId : undefined;

  // Set SSE Headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  const { signal } = abortController;
  let clientGone = false;

  // `close` also fires after `res.end()`. Only a close before the response has
  // finished writing means the browser went away mid-generation.
  const handleClientClose = () => {
    if (res.writableEnded) return;
    clientGone = true;
    abortController.abort();
  };
  res.once('close', handleClientClose);

  const endResponse = () => {
    if (!res.writableEnded) res.end();
  };

  const sendEvent = (eventData: Record<string, any>): boolean => {
    if (clientGone || signal.aborted || res.writableEnded) return false;
    try {
      res.write(`data: ${JSON.stringify(eventData)}\n\n`);
      return true;
    } catch {
      clientGone = true;
      abortController.abort();
      return false;
    }
  };

  try {
    // Replay a completed attempt before doing any work. The trip is already
    // saved, so "retry" after a lost `complete` event must not create another.
    if (attemptId) {
      const existing = await findTripByGenerationAttempt(req.userId, attemptId);
      if (existing) {
        sendEvent({
          type: 'complete',
          progress: 100,
          message: 'Your personalized itinerary is ready!',
          trip: existing,
        });
        endResponse();
        return;
      }
    }

    const tenantFields = await generationTripFields(req, body.agencyId);
    throwIfAborted(signal);

    sendEvent({
      type: 'progress',
      stage: 1,
      progress: 15,
      message: `Analyzing ${destination} weather, seasonal highlights & travel advisory...`,
    });

    const variant = assignVariant(req.userId);
    const history = await buildTripHistorySummary(req.userId);
    throwIfAborted(signal);

    const promptText = buildPromptText({
      destination,
      days,
      budget,
      startdate,
      enddate,
      interests,
      groupType,
      language,
      preferences,
      history,
      variant,
    });

    let totalCharsReceived = 0;
    let currentStage = 1;

    const result = await generateStreamWithFallback(
      promptText,
      (chunk) => {
        totalCharsReceived += chunk.length;

        if (totalCharsReceived > 600 && currentStage < 2) {
          currentStage = 2;
          sendEvent({
            type: 'progress',
            stage: 2,
            progress: 40,
            message: `Planning ${days}-day detailed activities & optimal timing for ${groupType}...`,
          });
        } else if (totalCharsReceived > 1600 && currentStage < 3) {
          currentStage = 3;
          sendEvent({
            type: 'progress',
            stage: 3,
            progress: 65,
            message: `Discovering authentic local food spots, dhabas & recommended stays...`,
          });
        } else if (totalCharsReceived > 2800 && currentStage < 4) {
          currentStage = 4;
          sendEvent({
            type: 'progress',
            stage: 4,
            progress: 85,
            message: `Optimizing â‚¹${budget} budget allocation, transport routes & permit notes...`,
          });
        }
      },
      { signal }
    );

    throwIfAborted(signal);

    sendEvent({
      type: 'progress',
      stage: 5,
      progress: 95,
      message: 'Validating itinerary structure and formatting...',
    });

    const parsedItinerary = normalizeGeneratedItinerary(parseItineraryJson(result.text));
    if (body.agencyId && body.title) parsedItinerary.trip_title = body.title;

    // Last cancellation check before touching the database. A cancel that lands
    // here or earlier must leave no trip behind.
    if (!shouldPersistGeneration({ aborted: signal.aborted, clientGone })) {
      endResponse();
      return;
    }

    const generationMeta = buildGenerationMeta({
      body,
      variant,
      parsedItinerary,
      historyUsed: Boolean(history),
      provider: result.provider,
      cached: result.cached,
    });

    const trip = new Trip({
      userId: req.userId,
      ...tenantFields,
      title: parsedItinerary.trip_title,
      status: 'planned',
      isDeleted: false,
      tripDetails: parsedItinerary,
      promptVersion: PROMPT_VERSION,
      generationMeta,
      ...(attemptId ? { generationAttemptId: attemptId } : {}),
      ...resolveTripWindow(startdate, enddate, days),
    });

    try {
      await trip.save();
    } catch (saveError: any) {
      // The partial unique index caught a replay that raced us. Return the one
      // trip that was actually saved instead of surfacing a 500.
      if (saveError?.code === 11000 && attemptId) {
        const existing = await findTripByGenerationAttempt(req.userId, attemptId);
        if (existing) {
          sendEvent({
            type: 'complete',
            progress: 100,
            message: 'Your personalized itinerary is ready!',
            trip: existing,
          });
          endResponse();
          return;
        }
      }
      throw saveError;
    }

    // The write completed while the client was leaving. Delete it so the copy
    // ("nothing is saved") stays true, and never announce a trip nobody saw.
    if (!shouldPersistGeneration({ aborted: signal.aborted, clientGone })) {
      await discardGenerationAttemptTrip(trip._id).catch((cleanupError) => {
        console.warn('Could not remove a trip saved after cancellation:', cleanupError);
      });
      endResponse();
      return;
    }

    const delivered = sendEvent({
      type: 'complete',
      progress: 100,
      message: 'Your personalized itinerary is ready!',
      trip: trip,
    });
    if (!delivered) {
      await discardGenerationAttemptTrip(trip._id).catch((cleanupError) => {
        console.warn('Could not remove an undelivered trip:', cleanupError);
      });
    }

    endResponse();
  } catch (error: any) {
    if (isAbortError(error) || signal.aborted || clientGone) {
      // Cancellation is a normal outcome: no error event, no saved trip.
      console.info('Streaming generation cancelled by the client.');
      endResponse();
      return;
    }

    console.error('Streaming generation error:', error);
    const isProd = process.env.NODE_ENV === 'production';
    const friendlyMsg = isProd
      ? 'Unable to complete your travel plan at this moment. Please try generating again.'
      : error.message || 'Failed to generate itinerary. Please try again.';

    sendEvent({
      type: 'error',
      message: friendlyMsg,
    });
    endResponse();
  }
};

export const getUserTrips = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { search, status, scope: rawScope } = req.query as Record<string, unknown>;

    // Milestone 6 (F9): the dashboard lists trips the user owns OR belongs to.
    // Scoped on the members list, which makes membership authoritative while
    // the creator's `userId` keeps legacy documents listing correctly.
    const scope = rawScope === 'owned' || rawScope === 'shared' ? rawScope : 'all';
    const memberId = new Types.ObjectId(String(req.userId));
    const memberMatcher = { 'members.userId': memberId };

    const query: Record<string, any> = {
      isDeleted: { $ne: true },
    };
    // Search and membership scope each need their own `$or`, so they compose
    // under `$and` instead of one clobbering the other.
    const andConditions: Record<string, any>[] = [];

    // Legacy clients assume every detail has a complete plan. Even opted-in
    // callers must be current members, not merely the historical creator.
    if (req.query.ideas === '1') {
      andConditions.push({ $or: [
        { isIdeaDraft: { $ne: true } },
        { workspace: 'personal', ...memberMatcher },
      ] });
    } else {
      query.isIdeaDraft = { $ne: true };
    }

    // A2 tenant separation:
    // - personal trips match the creator/member rule exactly as before;
    // - agency trips enter this list ONLY through an explicit trip invite
    //   (client collaborators), never through the creator field. Agency staff
    //   use `/api/agency/:agencyId/trips` and are not seeded into `members[]`.
    const personalTrips = {
      workspace: { $ne: 'agency' },
      $or: [{ userId: req.userId }, memberMatcher],
    };
    const agencyClientTrips = {
      workspace: 'agency',
      ...memberMatcher,
    };

    if (scope === 'owned') {
      query.userId = req.userId;
      query.workspace = { $ne: 'agency' };
    } else if (scope === 'shared') {
      Object.assign(query, memberMatcher);
    } else {
      andConditions.push({ $or: [personalTrips, agencyClientTrips] });
    }

    if (status && typeof status === 'string' && status !== 'all') {
      query.status = status;
    }

    if (search && typeof search === 'string' && search.trim()) {
      // Literal title search: escape user punctuation so a query cannot become
      // a regex, and cap it to keep the scan bounded.
      const searchRegex = new RegExp(escapeRegex(search.trim().slice(0, 80)), 'i');
      andConditions.push({
        $or: [{ title: searchRegex }, { 'tripDetails.trip_title': searchRegex }],
      });
    }

    if (andConditions.length > 0) {
      query.$and = andConditions;
    }

    // F16 (E5): list rows are trip **summaries** — the dashboard renders
    // cards (title, status, days, budget, group, role, rev), never the ledger
    // or the whole itinerary. Opening a trip fetches the full document at
    // `GET /:id`, so detail views are unaffected.
    const trips = await Trip.find(query)
      .sort({ createdAt: -1 })
      .select(
        'title status isIdeaDraft confirmedDatePolls recruitment cancelledAt cancellationReason invitationExpiresAt renewalReminderAt fellowship version hasEdited rev startDate endDate createdAt updatedAt members workspace agencyId tripDetails.trip_title tripDetails.duration_days tripDetails.budget_per_person tripDetails.group_type tripDetails.season'
      );

    // Annotate each row with the caller's role and project owner-only fields
    // accordingly (`sanitizeTripFor`). The row shape stays additive.
    const accessible = trips.map((trip) => {
      const role = roleOf(trip, String(req.userId));
      return { trip, role, canViewRequests: role === 'owner' && trip.workspace !== 'agency' };
    });
    const counts = await countPendingJoinRequests(
      accessible.filter(({ canViewRequests }) => canViewRequests)
        .map(({ trip }) => new Types.ObjectId(String(trip._id)))
    ).catch((error: unknown) => {
      console.warn('Could not count pending trip join requests:', error);
      return null;
    });
    const rows = accessible.map(({ trip, role, canViewRequests }) => ({
      ...sanitizeTripFor(trip, role),
      role,
      ...(canViewRequests && counts ? { pendingJoinRequests: counts.get(String(trip._id)) ?? 0 } : {}),
    }));

    res.status(200).json(rows);
  }
);

/**
 * Recently deleted trips (M7.7). Owner-only by design: only a current owner can
 * restore, so listing trash for anyone else would be a dead end.
 */
export const getDeletedTrips = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const trips = await listDeletedTrips(String(req.userId));
    const rows = trips.map((trip: any) => ({
      ...sanitizeTripFor(trip, 'owner'),
      role: 'owner' as const,
    }));
    res.status(200).json(rows);
  }
);

export const getTripById = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip, role, agencyRole, agencyStaff } = tripContext(req);

    // `role` annotates the payload so the SPA can gate its controls (cosmetic
    // only â€” the server enforces everything). Absent `role` reads as "owner"
    // for legacy single-user payloads. `agencyRole` is the caller's own agency
    // membership and is absent for client collaborators.
    res.status(200).json({
      ...sanitizeTripFor(trip, role),
      role,
      ...(agencyStaff && agencyRole ? { agencyRole } : {}),
    });
  }
);

export const updateTrip = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { title, status } = req.body;
    const { trip, role } = tripContext(req);
    const tripDetails =
      req.body.tripDetails !== undefined
        ? sanitizeTripMediaRefs(req.body.tripDetails)
        : undefined;

    const detailsChanged =
      tripDetails !== undefined &&
      JSON.stringify(tripDetails) !== JSON.stringify(trip.tripDetails || {});

    // Only snapshot when the actual itinerary content changed (metadata edits
    // like title/status should not flood the version history).
    if (detailsChanged) {
      snapshotCurrent(trip, 'Edited itinerary details');
      trip.version = (trip.version ?? 1) + 1;
      trip.hasEdited = true;
    }

    if (status !== undefined) {
      assertTripStatusTransition(trip.status, status, trip.cancelledAt);
    }
    if (tripDetails !== undefined && trip.cancelledAt) {
      throw new AppError('Cancelled trips cannot be edited.', 409);
    }
    if (title !== undefined) trip.title = title;
    const leavingRecruitable =
      (status === 'ongoing' || status === 'completed') &&
      (trip.status !== status) &&
      (trip.recruitment === 'open' || trip.recruitment === 'paused');
    if (status !== undefined) trip.status = status;
    if (leavingRecruitable) {
      trip.recruitment = 'closed';
    }
    if (tripDetails !== undefined) {
      trip.tripDetails = tripDetails;
      trip.markModified('tripDetails');
    }

    await trip.save();
    if (leavingRecruitable) {
      await closeIntroductions(String(trip._id), Number(trip.recruitmentRound ?? trip.rev));
    }

    res.status(200).json({ ...sanitizeTripFor(trip, role), role });
  }
);

/**
 * Saves the itinerary content only (M7.2). This is the editor-ranked path used
 * by add / delete / rename and TravelAI Apply, which cannot be expressed as a
 * single-activity patch. `title` and `status` stay on the owner-only
 * `PUT /:id` route, so an editor cannot rename the trip or change its status
 * through this endpoint. The guard requires `baseRev`; a stale save is a 409,
 * not a silent overwrite.
 */
export const saveTripItinerary = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { tripDetails } = req.body;
    const { trip, role } = tripContext(req);

    const sanitizedDetails = sanitizeTripMediaRefs(tripDetails);
    const detailsChanged =
      JSON.stringify(sanitizedDetails) !== JSON.stringify(trip.tripDetails || {});

    if (detailsChanged) {
      snapshotCurrent(trip, 'Edited itinerary details');
      trip.tripDetails = sanitizedDetails;
      trip.markModified('tripDetails');
      trip.version = (trip.version ?? 1) + 1;
      trip.hasEdited = true;
      await trip.save();
    }

    res.status(200).json({ ...sanitizeTripFor(trip, role), role });
  }
);

/**
 * Updates a single activity inside a specific day of the itinerary.
 * PUT /api/itinerary/:id/activities
 */
export const updateTripActivity = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { day, activityIndex, activity } = req.body;
    const { trip, role } = tripContext(req);

    const itinerary = getItineraryDays(trip);
    const safeActivity =
      activity && typeof activity === 'object' && !Array.isArray(activity)
        ? sanitizeTripMediaRefs({ day_by_day_itinerary: [{ activities: [activity] }] })
            .day_by_day_itinerary[0].activities[0]
        : activity;

    let nextDays: any[];
    try {
      nextDays = updateActivityInDays(itinerary, day, activityIndex, safeActivity);
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Unable to update the activity.',
        400
      );
    }

    snapshotCurrent(trip, `Edited an activity on Day ${day}`);
    trip.tripDetails.day_by_day_itinerary = nextDays;
    trip.markModified('tripDetails');
    trip.version = (trip.version ?? 1) + 1;
    trip.hasEdited = true;
    await trip.save();

    res.status(200).json({ ...sanitizeTripFor(trip, role), role });
  }
);

/**
 * Reorders the activities within a single day.
 * PUT /api/itinerary/:id/activities/reorder
 * `order` must be a permutation of the existing activity indices.
 */
export const reorderActivities = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { day, order } = req.body;
    const { trip, role } = tripContext(req);

    const itinerary = getItineraryDays(trip);
    const dayIndex = findDayIndex(itinerary, day);
    const activities = itinerary[dayIndex].activities;

    if (!Array.isArray(activities)) {
      throw new AppError('This day does not contain any activities to reorder.', 400);
    }

    const isPermutation = isValidPermutation(order, activities.length);

    if (!isPermutation) {
      throw new AppError('The requested activity order is invalid. Please refresh and try again.', 400);
    }

    snapshotCurrent(trip, `Reordered activities on Day ${day}`);
    trip.tripDetails.day_by_day_itinerary[dayIndex].activities = applyOrder(
      activities,
      order
    );
    trip.markModified('tripDetails');
    trip.version = (trip.version ?? 1) + 1;
    trip.hasEdited = true;
    await trip.save();

    res.status(200).json({ ...sanitizeTripFor(trip, role), role });
  }
);

/**
 * Moves an entire day to a new position and renumbers the days sequentially.
 * PUT /api/itinerary/:id/days/reorder
 */
export const moveTripDay = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { fromIndex, toIndex } = req.body;
    const { trip, role } = tripContext(req);

    const itinerary = getItineraryDays(trip);
    if (itinerary.length < 2) {
      throw new AppError('There is only one day in this itinerary, so it cannot be reordered.', 400);
    }
    if (fromIndex >= itinerary.length || toIndex >= itinerary.length) {
      throw new AppError('The requested day position is out of range.', 400);
    }
    if (fromIndex === toIndex) {
      return res.status(200).json({ ...sanitizeTripFor(trip, role), role });
    }

    snapshotCurrent(trip, 'Reordered trip days');
    trip.tripDetails.day_by_day_itinerary = renumberDays(
      moveItem(itinerary, fromIndex, toIndex)
    );
    trip.markModified('tripDetails');
    trip.version = (trip.version ?? 1) + 1;
    trip.hasEdited = true;
    await trip.save();

    res.status(200).json({ ...sanitizeTripFor(trip, role), role });
  }
);

/**
 * Lists lightweight summaries of a trip's version history (newest first).
 * GET /api/itinerary/:id/versions
 */
export const getTripVersions = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip } = tripContext(req);

    const versions = ((trip.versions || []) as any[])
      .map((v: any) => ({
        version: v.version,
        title: v.title,
        note: v.note,
        savedAt: v.savedAt,
        days: Array.isArray(v.tripDetails?.day_by_day_itinerary)
          ? v.tripDetails.day_by_day_itinerary.length
          : 0,
        budget: v.tripDetails?.budget_breakdown?.total ?? null,
      }))
      .sort((a: any, b: any) => b.version - a.version);

    res.status(200).json({
      success: true,
      currentVersion: trip.version ?? 1,
      hasEdited: Boolean(trip.hasEdited),
      versions,
    });
  }
);

/**
 * Returns the full details of one historical version (for previewing before restore).
 * GET /api/itinerary/:id/versions/:version
 */
export const getTripVersionDetails = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { version } = req.params;
    const { trip } = tripContext(req);

    const target = (trip.versions || []).find((v: any) => v.version === Number(version));
    if (!target) {
      throw new AppError('That version could not be found.', 404);
    }

    res.status(200).json({
      success: true,
      version: target.version,
      title: target.title,
      note: target.note,
      savedAt: target.savedAt,
      tripDetails: target.tripDetails,
    });
  }
);

/**
 * Restores the trip to a previous version. The current state is first snapshotted
 * so a restore can itself be undone.
 * POST /api/itinerary/:id/versions/:version/restore
 */
export const restoreTripVersion = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { id, version } = req.params;
    const { note } = req.body || {};
    const { trip, role } = tripContext(req);

    const target = (trip.versions || []).find((v: any) => v.version === Number(version));
    if (!target) {
      throw new AppError('That version could not be found.', 404);
    }

    snapshotCurrent(trip, note || `Auto-backup before restoring version ${version}`);
    trip.tripDetails = JSON.parse(JSON.stringify(target.tripDetails));
    if (target.title) trip.title = target.title;
    trip.markModified('tripDetails');
    trip.version = (trip.version ?? 1) + 1;
    trip.hasEdited = true;
    await trip.save();

    res.status(200).json({ ...sanitizeTripFor(trip, role), role });
  }
);

/**
 * Records a thumbs up/down rating for a generated itinerary. Feedback both
 * drives future personalization (see context.ts) and powers A/B insights.
 * POST /api/itinerary/:id/feedback
 */
export const submitTripFeedback = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { rating, comment } = req.body;
    const { trip } = tripContext(req);

    trip.feedback = {
      rating,
      comment,
      submittedAt: new Date(),
    };
    await trip.save();

    res.status(200).json({ success: true, feedback: trip.feedback });
  }
);

/**
 * Aggregated generation/feedback analytics for the signed-in user.
 * GET /api/itinerary/insights
 *
 * F17 (E5): scope is **trips the user owns** — this is personal generation
 * analytics, not a team dashboard. Ownership here is membership-based
 * (`$elemMatch` keeps the userId/role pair on the same member row), so a trip
 * transferred to someone else contributes to the new owner's numbers, not the
 * previous owner's. Generation metadata is owner-facing (F17 projection) and
 * editors/viewers get neither this aggregate nor the raw fields.
 */
export const getTripInsights = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const trips = await Trip.find({
      members: { $elemMatch: { userId: new Types.ObjectId(String(req.userId)), role: 'owner' } },
      isDeleted: { $ne: true },
      // Personal generation insights exclude tenant-owned agency trips.
      workspace: { $ne: 'agency' },
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('title generationMeta feedback createdAt')
      .lean<Record<string, any>[]>();

    let up = 0;
    let down = 0;
    let qualitySum = 0;
    let qualityCount = 0;
    const variantStats: Record<string, { up: number; down: number; count: number }> = {};
    const destinations: Record<string, number> = {};

    for (const trip of trips || []) {
      const meta = trip.generationMeta || {};
      const variant = meta.variant || 'A';
      variantStats[variant] = variantStats[variant] || { up: 0, down: 0, count: 0 };
      variantStats[variant].count += 1;

      if (Number.isFinite(meta.qualityScore)) {
        qualitySum += Number(meta.qualityScore);
        qualityCount += 1;
      }

      const destination = meta.request?.destination || trip.title;
      if (destination) destinations[destination] = (destinations[destination] || 0) + 1;

      if (trip.feedback?.rating === 'up') {
        up += 1;
        variantStats[variant].up += 1;
      } else if (trip.feedback?.rating === 'down') {
        down += 1;
        variantStats[variant].down += 1;
      }
    }

    res.status(200).json({
      success: true,
      totalTrips: (trips || []).length,
      feedback: { up, down, total: up + down },
      avgQualityScore: qualityCount ? Math.round(qualitySum / qualityCount) : null,
      variantStats,
      topDestinations: Object.entries(destinations)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => ({ name, count })),
    });
  }
);

export const deleteTrip = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip } = tripContext(req);
    const deletedAt = new Date();

    // A soft delete must still kill public access immediately. Revoking before
    // the save means a failure leaves the trip active with dead invites, which
    // is recoverable; the reverse would leave a hidden trip with live links.
    await TripInvite.updateMany(
      { tripId: trip._id, revokedAt: { $exists: false } },
      { $set: { revokedAt: deletedAt } }
    );

    trip.isDeleted = true;
    trip.deletedAt = deletedAt;
    // Restoring brings the trip back, but never revives a public link. The
    // owner can mint a fresh one deliberately.
    trip.shareId = undefined;
    trip.isPublic = false;
    await trip.save();

    res.status(200).json({
      success: true,
      message: 'Trip moved to Recently deleted',
    });
  }
);

/** Restore a soft-deleted trip. The route guard has already proven ownership. */
export const restoreTrip = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip, role } = tripContext(req);

    trip.isDeleted = false;
    trip.deletedAt = undefined;
    await trip.save();

    res.status(200).json({
      ...sanitizeTripFor(trip, role),
      role,
    });
  }
);

/** Permanently remove a deleted trip and every row/file that belongs to it. */
export const purgeTrip = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip } = tripContext(req);

    await purgeTripCascade(trip);

    res.status(200).json({
      success: true,
      message: 'Trip permanently deleted',
    });
  }
);

export const duplicateTrip = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip, role, agencyRole, agencyStaff } = tripContext(req);

    // A client collaborator can read an agency trip but must not create an
    // agency-owned copy; planners and above may.
    await ensureAgencyDuplicateAllowed(trip, agencyRole, agencyStaff);

    const clonedDetails = stripTripMediaRefs(trip.tripDetails);
    const originalTitle = trip.title || clonedDetails.trip_title || 'Trip';
    const clonedTitle = `${originalTitle} (Copy)`;
    clonedDetails.trip_title = clonedTitle;

    const tenantFields =
      trip.workspace === 'agency'
        ? agencyTripCopyFields(trip, req.userId!)
        : { workspace: 'personal' as const };

    const newTrip = new Trip({
      userId: req.userId,
      ...tenantFields,
      title: clonedTitle,
      status: 'draft',
      isDeleted: false,
      tripDetails: clonedDetails,
      // Drawn routes are part of the plan, so they carry over to the copy
      customRoutes: ((trip.customRoutes || []) as any[]).map((route: any) => ({
        name: route.name,
        day: route.day,
        color: route.color,
        mode: route.mode,
        points: route.points,
        distanceKm: route.distanceKm,
      })),
    });

    await newTrip.save();

    const responseRole = trip.workspace === 'agency' ? role : 'owner';
    res.status(201).json({ ...sanitizeTripFor(newTrip, responseRole), role: responseRole });
  }
);

/**
 * Clone a published gallery trip into a fresh private draft (Milestone 8 G4).
 *
 * Personal realm only: the copy always belongs to the caller's personal
 * workspace, never an agency tenant. The service re-reads the source through
 * the public projection, so the clone cannot carry money, members or private
 * dates, and the original is never modified.
 */
export const cloneGalleryTrip = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const trip = await clonePublishedTrip(String(req.params.id), String(req.userId));
    res.status(201).json({ ...sanitizeTripFor(trip, 'owner'), role: 'owner' });
  }
);

/**
 * Publish/unpublish a personal trip in the public gallery (Milestone 8 G1).
 * Owner-only via the route guard; the service re-checks ownership and rejects
 * agency rows. `visibility` is the gallery switch — the unlisted share link is
 * a separate, independent payload.
 */
export const updateTripPublication = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip } = tripContext(req);
    const publication = await setTripPublication(String(req.userId), {
      tripId: String(trip._id),
      published: req.body.published,
      hideExactDates: req.body.hideExactDates,
      summary: req.body.summary,
      tags: req.body.tags,
    });
    res.status(200).json({ success: true, publication });
  }
);

/**
 * Creates or refreshes the public share link (F7/F11/F20).
 *
 * - New links carry 128 bits of entropy (F11); every historical 48-bit id
 *   keeps resolving unchanged because lookup is by exact string.
 * - A duplicate-key race on `shareId` (F20 — 128 bits makes it theoretical,
 *   "rare but not impossible") is retried by minting a fresh id.
 */
export const shareTrip = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip } = tripContext(req);

    if (trip.isIdeaDraft || trip.fellowship || trip.recruitment === 'open') {
      throw new AppError(
        'A fellowship trip keeps its itinerary private. Duplicate the trip if you want a separate shareable copy.',
        409
      );
    }

    if (!trip.shareId) {
      const mintNewShareId = () => crypto.randomBytes(16).toString('hex'); // 128 bits
      let minted = mintNewShareId();
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        try {
          trip.shareId = minted;
          trip.isPublic = true;
          if (trip.visibility === 'private') trip.visibility = 'unlisted';
          await trip.save();
          break;
        } catch (error: any) {
          // Mongo duplicate-key → the impossible-but-planned collision (F20).
          const isDupKey = error?.code === 11000 || /duplicate key/i.test(String(error?.message));
          if (!isDupKey || attempt === 5) throw error;
          minted = mintNewShareId();
        }
      }
    } else {
      trip.isPublic = true;
      if (trip.visibility === 'private') trip.visibility = 'unlisted';
      await trip.save();
    }

    res.status(200).json({
      success: true,
      shareId: trip.shareId,
      message: 'Share link generated successfully',
    });
  }
);

/**
 * Revokes the public share link (F7, E5). Flips `isPublic` off **and** clears
 * `shareId`, so even someone who scrubbed the old URL from history gets the
 * 404 — the share link is dead permanently, not just paused. Re-sharing later
 * mints a completely different link, which is the safe default.
 * DELETE /api/itinerary/:id/share
 */
export const revokeShareTrip = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip, role } = tripContext(req);

    trip.isPublic = false;
    trip.shareId = undefined;
    // A published trip keeps its gallery listing; only the link goes away.
    if (trip.visibility === 'unlisted') trip.visibility = 'private';
    await trip.save();

    res.status(200).json({
      success: true,
      message: 'Share link revoked',
      trip: { ...sanitizeTripFor(trip, role), role },
    });
  }
);

export const getSharedTrip = catchAsync(
  async (req: Request, res: Response) => {
    const { shareId } = req.params;

    const trip = await findPublicSharedTrip(String(shareId));

    if (!trip) {
      throw new AppError('Shared itinerary not found or has been revoked', 404);
    }

    // Exact allow-list (F14) — `projectPublicTrip` decrees the shape and the
    // contract test pins the key set. `customRoutes` was added in E5: drawn
    // routes are part of the plan and are not sensitive.
    res.status(200).json(projectPublicTrip(trip));
  }
);

/* -------------------------------------------------------------------------- */
/*  Weather-aware day alternative (Milestone 4.4)                              */
/* -------------------------------------------------------------------------- */

/** Formats a Date as `YYYY-MM-DD` (UTC). */
function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Returns a copy of `date` advanced by `offsetDays`. */
function addDays(date: Date, offsetDays: number): Date {
  return new Date(date.getTime() + offsetDays * 24 * 60 * 60 * 1000);
}

/** Collects every valid activity coordinate in an itinerary, in day order. */
function collectItineraryCoordinates(days: any[]): [number, number][] {
  const coordinates: [number, number][] = [];
  for (const day of days || []) {
    for (const activity of day?.activities || []) {
      if (activity && typeof activity === 'object' && isValidCoord(activity.coordinates)) {
        coordinates.push([
          Number((activity.coordinates as any)[0]),
          Number((activity.coordinates as any)[1]),
        ]);
      }
    }
  }
  return coordinates;
}

/**
 * Suggests a weather-aware replacement for a single day (Milestone 4.4).
 *
 * Only returns the proposal â€” the client applies it through the normal
 * granular edit endpoints, so version history and undo keep working.
 * POST /api/itinerary/:id/days/:day/indoor-alternative
 */
export const suggestDayAlternative = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const dayNumber = Number(req.params.day);
    if (!Number.isInteger(dayNumber) || dayNumber < 1) {
      throw new AppError('Please provide a valid day number.', 400);
    }

    const { trip } = tripContext(req);

    const days = getItineraryDays(trip);
    const dayIndex = findDayIndex(days, dayNumber);
    if (dayIndex === -1) {
      throw new AppError(`Day ${dayNumber} was not found in this itinerary.`, 404);
    }
    const dayData = days[dayIndex];

    const activities = (dayData.activities || [])
      .map((activity: any) =>
        activity && typeof activity === 'object' ? activity.title || activity.name : activity
      )
      .map((title: any) => String(title || '').trim())
      .filter(Boolean);

    // Advisory context: prefer the trip's own coordinates + planned dates
    let weatherDay: any = null;
    const anchor = collectItineraryCoordinates(days)[0];
    if (anchor && trip.startDate) {
      const date = toIsoDate(addDays(new Date(trip.startDate), dayNumber - 1));
      const forecast = await getWeatherForecast(anchor[0], anchor[1], date, date);
      weatherDay = forecast.days[0] ?? null;
    }

    const prompt = buildDayAlternativePrompt({
      destination: trip.title || (trip.tripDetails as any)?.trip_title || 'the destination',
      dayNumber,
      dayTitle: dayData.title,
      activities,
      riskLevel: weatherDay?.riskLevel || 'none',
      advisories: weatherDay?.advisories || [],
      preferences: (trip.generationMeta as any)?.request?.preferences,
    });

    const result = await generateWithFallback(prompt);
    const parsed = parseItineraryJson(result.text);
    const suggested = Array.isArray(parsed?.activities) ? parsed.activities : [];

    res.status(200).json({
      success: true,
      day: dayNumber,
      activities: suggested,
      rationale: typeof parsed?.rationale === 'string' ? parsed.rationale : '',
      weather: weatherDay,
      provider: result.provider,
      cached: result.cached,
    });
  }
);

/* -------------------------------------------------------------------------- */
/*  Weather-aware routing (Milestone 4.6)                                      */
/* -------------------------------------------------------------------------- */

/** Collects a single day's located activity coordinates, in visit order. */
function dayActivityCoordinates(day: any): [number, number][] {
  const coordinates: [number, number][] = [];
  for (const activity of day?.activities || []) {
    if (activity && typeof activity === 'object' && isValidCoord(activity.coordinates)) {
      coordinates.push([
        Number((activity.coordinates as any)[0]),
        Number((activity.coordinates as any)[1]),
      ]);
    }
  }
  return coordinates;
}

/**
 * Cross-references the trip's per-day weather risk with the distances between
 * its activities, flagging exposed travel legs and proposing concrete fixes
 * (day swaps, indoor rebuilds, travel buffers).
 *
 * The response is advisory only â€” nothing is persisted; the client applies a
 * suggestion through the normal itinerary edit endpoints.
 * GET /api/itinerary/:id/weather-routing
 */
export const getWeatherRouting = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const { trip } = tripContext(req);

    const days = [...getItineraryDays(trip)].sort(
      (a, b) => (Number(a?.day) || 0) - (Number(b?.day) || 0)
    );

    // Always compute weather from the server so the client cannot fabricate it
    const start = trip.startDate ? toIsoDate(new Date(trip.startDate)) : null;
    const end = trip.endDate
      ? toIsoDate(new Date(trip.endDate))
      : start
        ? toIsoDate(addDays(new Date(start), Math.max(0, days.length - 1)))
        : null;
    const anchor = collectItineraryCoordinates(days)[0];

    let forecastDays: DailyWeather[] = [];
    let weatherProvider = 'unavailable';
    let weatherNote: string | undefined;

    if (anchor && start && end) {
      const forecast = await getWeatherForecast(anchor[0], anchor[1], start, end);
      forecastDays = forecast.days;
      weatherProvider = forecast.provider;
      weatherNote = forecast.note;
    }

    const dayInputs: RoutingDayInput[] = days.map((day, index) => ({
      day: Number(day?.day) || index + 1,
      riskLevel: forecastDays[index]?.riskLevel ?? 'none',
      advisories: forecastDays[index]?.advisories ?? [],
      points: dayActivityCoordinates(day),
      activityCount: (day?.activities || []).length,
      mode: 'drive',
    }));

    const analysis = analyzeWeatherRouting(dayInputs);

    res.status(200).json({
      success: true,
      startDate: start,
      endDate: end,
      weather: { provider: weatherProvider, days: forecastDays, note: weatherNote },
      analysis,
    });
  }
);
