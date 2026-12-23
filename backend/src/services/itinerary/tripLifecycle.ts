import { z } from 'zod';
import Trip, { type ITrip } from '../../models/Trip.js';
import TripComment from '../../models/TripComment.js';
import { AppError } from '../../utils/AppError.js';
import { sanitizeTripFor } from '../../utils/sanitizeTrip.js';
import { closeIntroductions } from '../invitationWindow.js';

export const cancelTripSchema = z.object({
  baseRev: z.number().int().positive(),
  reason: z.string().trim().max(300, 'Keep the cancellation note under 300 characters.').optional(),
}).strict();

export type CancelTripInput = z.infer<typeof cancelTripSchema>;

function utcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Returns the 1-based day number when a trip is currently underway using UTC
 * calendar dates (so timezone drift never shifts Day 1 off-by-one).
 * Returns `null` when dates are missing, before departure, or after the trip.
 */
export function activeTripDayIndex(
  startDate?: Date | string | null,
  endDate?: Date | string | null,
  totalDays?: number,
  now: Date = new Date()
): number | null {
  if (!startDate) return null;
  const start = typeof startDate === 'string' ? new Date(startDate) : startDate;
  if (Number.isNaN(start.getTime())) return null;

  const startKey = utcDateKey(start);
  const todayKey = utcDateKey(now);
  if (todayKey < startKey) return null;

  const diffDays = Math.round(
    (Date.parse(todayKey) - Date.parse(startKey)) / 86_400_000
  );
  const dayNumber = diffDays + 1;

  if (endDate) {
    const end = typeof endDate === 'string' ? new Date(endDate) : endDate;
    if (!Number.isNaN(end.getTime()) && todayKey > utcDateKey(end)) {
      return null;
    }
  } else if (typeof totalDays === 'number' && totalDays > 0 && dayNumber > totalDays) {
    return null;
  }

  if (typeof totalDays === 'number' && totalDays > 0 && dayNumber > totalDays) {
    return null;
  }
  return dayNumber;
}

/**
 * True when recruitment must stop because departure has arrived or the trip is
 * already ongoing, completed, or cancelled.
 */
export function hasDepartedOrEnded(
  trip: {
    startDate?: Date | string | null;
    status?: string;
    cancelledAt?: Date | string | null;
  },
  now: Date = new Date()
): boolean {
  if (trip.cancelledAt) return true;
  if (trip.status === 'ongoing' || trip.status === 'completed') return true;
  if (!trip.startDate) return false;
  const start = typeof trip.startDate === 'string' ? new Date(trip.startDate) : trip.startDate;
  if (Number.isNaN(start.getTime())) return false;
  return utcDateKey(start) <= utcDateKey(now);
}

export type TripLifecycleStatus = 'draft' | 'planned' | 'ongoing' | 'completed';

/**
 * Permitted forward lifecycle transitions for personal and fellowship trips.
 * Completed is terminal (use `repeat-idea` to start a fresh journey); ongoing
 * trips may only finish, never silently roll back to draft/planned.
 */
export const PERMITTED_TRIP_STATUS_TRANSITIONS: Record<
  TripLifecycleStatus,
  readonly TripLifecycleStatus[]
> = {
  draft: ['draft', 'planned', 'ongoing', 'completed'],
  planned: ['draft', 'planned', 'ongoing', 'completed'],
  ongoing: ['ongoing', 'completed'],
  completed: ['completed'],
};

export function assertTripStatusTransition(
  current: string | undefined,
  next: string | undefined,
  cancelledAt?: Date | string | null
): void {
  if (!next || next === current) return;
  if (cancelledAt) {
    throw new AppError(
      'This trip is cancelled and its status can no longer be changed.',
      409
    );
  }
  const from = (current || 'draft') as TripLifecycleStatus;
  const allowed = PERMITTED_TRIP_STATUS_TRANSITIONS[from];
  if (!allowed || !allowed.includes(next as TripLifecycleStatus)) {
    throw new AppError(
      `Cannot move a trip from ${from} to ${next}.`,
      409
    );
  }
}

export function assertTripMutableForDates(trip: {
  status?: string;
  cancelledAt?: Date | string | null;
}): void {
  if (trip.cancelledAt) {
    throw new AppError(
      'Cannot change dates on a cancelled group.',
      409
    );
  }
  if (trip.status === 'completed') {
    throw new AppError(
      'Cannot change dates on a completed group.',
      409
    );
  }
}

export function assertTripCanCancel(trip: {
  status?: string;
  cancelledAt?: Date | string | null;
}): void {
  if (trip.cancelledAt) {
    throw new AppError('This trip is already cancelled.', 409);
  }
  if (trip.status === 'completed') {
    throw new AppError('Completed trips cannot be cancelled.', 409);
  }
}

export interface DateDurationReconciliation {
  dateSpanDays: number | null;
  itineraryDays: number;
  deltaDays: number | null;
  status:
    | 'matched'
    | 'missing_dates'
    | 'missing_itinerary'
    | 'shorter_dates'
    | 'longer_dates';
}

/**
 * Compares the inclusive UTC calendar span of a group's dates against its
 * itinerary day count so date confirmations and edits surface mismatches clearly.
 */
export function reconcileDateSpanWithItinerary(
  startDate?: Date | string | null,
  endDate?: Date | string | null,
  itineraryDayCount = 0
): DateDurationReconciliation {
  const itineraryDays = Math.max(0, Math.floor(itineraryDayCount));
  if (!startDate || !endDate) {
    return {
      dateSpanDays: null,
      itineraryDays,
      deltaDays: null,
      status: 'missing_dates',
    };
  }
  const start = typeof startDate === 'string' ? new Date(startDate) : startDate;
  const end = typeof endDate === 'string' ? new Date(endDate) : endDate;
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return {
      dateSpanDays: null,
      itineraryDays,
      deltaDays: null,
      status: 'missing_dates',
    };
  }

  const startKey = utcDateKey(start);
  const endKey = utcDateKey(end);
  const dateSpanDays =
    Math.round((Date.parse(endKey) - Date.parse(startKey)) / 86_400_000) + 1;

  if (itineraryDays === 0) {
    return {
      dateSpanDays,
      itineraryDays: 0,
      deltaDays: null,
      status: 'missing_itinerary',
    };
  }

  const deltaDays = dateSpanDays - itineraryDays;
  return {
    dateSpanDays,
    itineraryDays,
    deltaDays,
    status:
      deltaDays === 0
        ? 'matched'
        : deltaDays < 0
          ? 'shorter_dates'
          : 'longer_dates',
  };
}

/**
 * Cancels a trip as its owner: closes recruitment and pending introductions,
 * posts a visible notice in the group thread, and preserves members, expenses,
 * balances, and chat history.
 */
export async function cancelTrip(
  trip: ITrip,
  ownerId: string,
  input: CancelTripInput
) {
  assertTripCanCancel(trip);
  if (trip.rev !== input.baseRev) {
    throw new AppError('This trip changed. Reload the latest version before cancelling.', 409);
  }

  const now = new Date();
  const updated = await Trip.findOneAndUpdate(
    {
      _id: trip._id,
      rev: input.baseRev,
      isDeleted: { $ne: true },
      status: { $ne: 'completed' },
      $or: [{ cancelledAt: null }, { cancelledAt: { $exists: false } }],
      members: { $elemMatch: { userId: ownerId, role: 'owner' } },
    },
    {
      $set: {
        cancelledAt: now,
        ...(input.reason ? { cancellationReason: input.reason } : {}),
        ...(trip.fellowship || trip.isIdeaDraft || trip.recruitment ? { recruitment: 'closed' } : {}),
      },
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError('This trip changed. Reload the latest version before cancelling.', 409);
  }

  await closeIntroductions(String(updated._id), Number(updated.recruitmentRound ?? input.baseRev));

  const noticeText = input.reason
    ? `This trip was cancelled by the host: ${input.reason} Existing expense records remain intact.`
    : 'This trip was cancelled by the host. Existing expense records remain intact.';
  await TripComment.create({
    tripId: updated._id,
    userId: ownerId,
    body: noticeText,
    e2ee: false,
  }).catch(() => undefined);

  return { ...sanitizeTripFor(updated, 'owner'), role: 'owner' as const };
}
