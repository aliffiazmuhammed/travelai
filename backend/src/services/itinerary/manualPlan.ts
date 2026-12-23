import { createHash } from 'node:crypto';
import { z } from 'zod';
import Trip, { type ITrip } from '../../models/Trip.js';
import { AppError } from '../../utils/AppError.js';
import { sanitizeTripFor } from '../../utils/sanitizeTrip.js';
import { sanitizeTripMediaRefs } from '../tripMedia/media.js';
import { expired, publicationDates } from '../invitationWindow.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const isoDateSchema = z.string().regex(ISO_DAY, 'Use YYYY-MM-DD dates.').refine((value) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Enter a valid calendar date.');

const manualActivityObjectSchema = z.object({
  title: z.string().trim().min(1, 'Activity title is required.').max(160),
  time: z.string().trim().max(40).optional(),
  description: z.string().trim().max(600).optional(),
  location_name: z.string().trim().max(160).optional(),
  approx_cost: z.number().finite().min(0).max(100_000_000).optional(),
  coordinates: z.tuple([z.number().finite().min(-90).max(90), z.number().finite().min(-180).max(180)]).optional(),
}).strict();

const manualDaySchema = z.object({
  title: z.string().trim().min(1, 'Day title is required.').max(120),
  activities: z.array(z.union([z.string().trim().min(1).max(160), manualActivityObjectSchema])).max(20).default([]),
}).strict();

export const manualPlanSchema = z.object({
  baseRev: z.number().int().positive(),
  attemptId: z.string().trim().min(1).max(100).optional(),
  mode: z.enum(['blank', 'draft']).default('blank'),
  title: z.string().trim().min(1, 'Add a plan title.').max(120),
  startDate: isoDateSchema.nullable().optional(),
  endDate: isoDateSchema.nullable().optional(),
  budgetPerPerson: z.number().finite().min(0).max(100_000_000).nullable().optional(),
  pace: z.enum(['relaxed', 'balanced', 'packed']).optional(),
  days: z.array(manualDaySchema).max(30).default([]),
}).strict().superRefine((input, ctx) => {
  const hasStart = typeof input.startDate === 'string';
  const hasEnd = typeof input.endDate === 'string';
  if (hasStart !== hasEnd) {
    ctx.addIssue({ code: 'custom', message: 'Provide both start and end dates, or leave both blank.' });
    return;
  }
  if (hasStart && hasEnd) {
    if (input.endDate! < input.startDate!) {
      ctx.addIssue({ code: 'custom', message: 'End date must be on or after the start date.' });
      return;
    }
    const span = Math.round(
      (Date.parse(input.endDate!) - Date.parse(input.startDate!)) / 86_400_000
    ) + 1;
    if (span > 30) {
      ctx.addIssue({ code: 'custom', message: 'Plans can span at most 30 days.' });
    }
  }
});

export type ManualPlanInput = z.infer<typeof manualPlanSchema>;

export function manualPlanDigest(input: ManualPlanInput): string {
  const canonical = JSON.stringify({
    mode: input.mode,
    title: input.title,
    startDate: input.startDate ?? null,
    endDate: input.endDate ?? null,
    budgetPerPerson: input.budgetPerPerson ?? null,
    pace: input.pace ?? null,
    days: input.days,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

function durationDaysFor(input: ManualPlanInput): number {
  if (input.mode === 'draft' && input.days.length > 0) return input.days.length;
  if (input.startDate && input.endDate) {
    return Math.round((Date.parse(input.endDate) - Date.parse(input.startDate)) / 86_400_000) + 1;
  }
  return input.days.length;
}

function formatSeasonFromDate(dateIso?: string | null): string {
  if (!dateIso) return '';
  const month = Number(dateIso.slice(5, 7));
  if (month >= 3 && month <= 5) return 'Summer';
  if (month >= 6 && month <= 9) return 'Monsoon';
  if (month >= 10 && month <= 11) return 'Autumn';
  return 'Winter';
}

function normalizeManualActivities(activities: ManualPlanInput['days'][number]['activities']) {
  return activities.map((activity) => {
    if (typeof activity === 'string') {
      return { title: activity };
    }
    return {
      title: activity.title,
      ...(activity.time ? { time: activity.time } : {}),
      ...(activity.description ? { description: activity.description } : {}),
      ...(activity.location_name ? { location_name: activity.location_name } : {}),
      ...(activity.approx_cost !== undefined ? { approx_cost: activity.approx_cost } : {}),
      ...(activity.coordinates ? { coordinates: activity.coordinates } : {}),
    };
  });
}

/**
 * Pure builder for the first manual itinerary on a fellowship draft.
 * Never fabricates dates, budgets, activities, or map coordinates.
 */
export function buildManualTripDetails(
  existing: Record<string, any> | undefined,
  input: ManualPlanInput,
  memberCount: number,
  effectiveStartDate?: string | null
): Record<string, any> {
  const count = Math.max(1, memberCount);
  const perPerson =
    typeof input.budgetPerPerson === 'number' && Number.isFinite(input.budgetPerPerson)
      ? Math.round(input.budgetPerPerson)
      : 0;
  const totalBudget = perPerson > 0 ? perPerson * count : 0;
  const days =
    input.mode === 'blank'
      ? []
      : input.days.map((day, index) => ({
          day: index + 1,
          title: day.title,
          activities: normalizeManualActivities(day.activities),
          stay_recommendations: [],
          transport: [],
          food_spots: [],
          pro_tip: [],
          permit_required: false,
        }));

  const base = existing && typeof existing === 'object' ? { ...existing } : {};
  const details = {
    ...base,
    trip_title: input.title,
    duration_days: durationDaysFor(input),
    budget_per_person: perPerson,
    season: formatSeasonFromDate(effectiveStartDate) || (typeof base.season === 'string' ? base.season : ''),
    group_type: count > 1 ? `Group (${count})` : 'Solo',
    highlights: Array.isArray(base.highlights) ? base.highlights : [],
    weather_advisory: base.weather_advisory ?? {
      expected_weather: '',
      packing_tips: [],
      risks: [],
      seasonal_highlights: [],
    },
    day_by_day_itinerary: days,
    budget_breakdown: {
      accommodation: 0,
      food_and_drinks: 0,
      activities_and_entry: 0,
      local_transport: 0,
      miscellaneous_buffer: 0,
      total: totalBudget,
    },
    local_transport: base.local_transport ?? {
      walking: '',
      auto_rickshaw: '',
      local_buses: '',
      shared_cabs: '',
      tips: [],
    },
    footnotes_safety_tips: base.footnotes_safety_tips ?? {
      cultural_etiquette: [],
      safety: [],
      payment: { upi: '', cash: '' },
      permits: { rohtang_pass_required: false, apply_online: '' },
      connectivity: { wifi: '', mobile_networks: '' },
    },
  };
  return sanitizeTripMediaRefs(details);
}

function conflictResponse(currentRev: number, updatedAt?: Date) {
  const err = new AppError(
    'This trip was changed by someone else while you were planning. Review the latest version before saving.',
    409
  ) as AppError & { code?: string; currentRev?: number; updatedAt?: Date };
  err.code = 'REV_CONFLICT';
  err.currentRev = currentRev;
  err.updatedAt = updatedAt;
  return err;
}

export async function applyManualPlan(
  trip: ITrip,
  actorId: string,
  role: string,
  input: ManualPlanInput
) {
  if (trip.workspace !== 'personal') {
    throw new AppError('Trip not found', 404);
  }
  const digest = manualPlanDigest(input);
  const currentRev = Number(trip.rev ?? 1);

  // Idempotent retry: if the exact same attempt already landed on this trip
  // (no intervening edits), return the persisted trip instead of 409.
  const recorded = trip.manualPlanAttempt;
  if (
    input.attemptId &&
    recorded?.id === input.attemptId &&
    recorded.digest === digest &&
    recorded.rev === input.baseRev + 1 &&
    currentRev === recorded.rev
  ) {
    return { ...sanitizeTripFor(trip, role), role, replayed: true };
  }

  if (currentRev !== input.baseRev) {
    throw conflictResponse(currentRev, trip.updatedAt);
  }

  // Determine whether dates changed; preserve existing agreed dates when omitted.
  const datesProvided = input.startDate !== undefined || input.endDate !== undefined;
  const clearingDates = datesProvided && input.startDate === null && input.endDate === null;
  const settingDates = datesProvided && typeof input.startDate === 'string' && typeof input.endDate === 'string';
  const nextStartIso = settingDates
    ? input.startDate!
    : clearingDates
      ? null
      : trip.startDate
        ? trip.startDate.toISOString().slice(0, 10)
        : null;

  const setFields: Record<string, any> = {
    title: input.title,
    tripDetails: buildManualTripDetails(
      trip.tripDetails,
      input,
      trip.members?.length ?? 1,
      nextStartIso
    ),
    version: Number(trip.version ?? 1) + 1,
    hasEdited: true,
    ...(input.attemptId
      ? { manualPlanAttempt: { id: input.attemptId, rev: currentRev + 1, digest } }
      : {}),
  };
  const unsetFields: Record<string, ''> = {};

  if (trip.isIdeaDraft) {
    unsetFields.isIdeaDraft = '';
  }

  if (settingDates) {
    const startDate = new Date(input.startDate!);
    const endDate = new Date(input.endDate!);
    setFields.startDate = startDate;
    setFields.endDate = endDate;
    if (trip.fellowship) {
      const month = input.startDate!.slice(0, 7);
      setFields['fellowship.month'] = month;
      if (trip.recruitment === 'open') {
        const now = new Date();
        if (startDate <= now || expired(trip, now)) {
          setFields.recruitment = 'paused';
        } else {
          const window = publicationDates({ startDate, fellowship: { month } }, now);
          if (trip.invitationExpiresAt && trip.invitationExpiresAt < window.invitationExpiresAt) {
            window.invitationExpiresAt = trip.invitationExpiresAt;
          }
          setFields.invitationExpiresAt = window.invitationExpiresAt;
          setFields.renewalReminderAt = window.renewalReminderAt;
        }
      }
    }
  } else if (clearingDates) {
    unsetFields.startDate = '';
    unsetFields.endDate = '';
  }

  // Keep fellowship metadata aligned only when pace was explicitly updated.
  if (input.pace && trip.fellowship) {
    const mappedPace = input.pace === 'packed' ? 'active' : input.pace;
    if (trip.recruitment !== 'open') {
      setFields['fellowship.pace'] = mappedPace;
    }
  }

  const snapshot = {
    version: Number(trip.version ?? 1),
    title: trip.title,
    tripDetails: trip.tripDetails ?? {},
    savedAt: new Date(),
    note: trip.isIdeaDraft ? 'Created manual itinerary' : 'Updated manual itinerary',
  };

  const updateDoc: Record<string, any> = {
    $set: setFields,
    $push: { versions: { $each: [snapshot], $slice: -25 } },
  };
  if (Object.keys(unsetFields).length > 0) {
    updateDoc.$unset = unsetFields;
  }

  const updated = await Trip.findOneAndUpdate(
    {
      _id: trip._id,
      rev: input.baseRev,
      workspace: 'personal',
      isDeleted: { $ne: true },
      members: { $elemMatch: { userId: actorId, role: { $in: ['owner', 'editor'] } } },
    },
    updateDoc,
    { new: true, runValidators: true }
  );

  if (!updated) {
    const fresh = await Trip.findById(trip._id).select('rev updatedAt').lean();
    throw conflictResponse(Number(fresh?.rev ?? currentRev), fresh?.updatedAt);
  }

  return { ...sanitizeTripFor(updated, role), role };
}
