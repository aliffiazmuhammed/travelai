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
  if (trip.cancelledAt) {
    throw new AppError('This trip is already cancelled.', 409);
  }
  if (trip.rev !== input.baseRev) {
    throw new AppError('This trip changed. Reload the latest version before cancelling.', 409);
  }

  const now = new Date();
  const updated = await Trip.findOneAndUpdate(
    {
      _id: trip._id,
      rev: input.baseRev,
      isDeleted: { $ne: true },
      cancelledAt: null,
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
