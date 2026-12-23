import { createHash } from 'node:crypto';
import { z } from 'zod';
import Trip, { type ITrip } from '../../models/Trip.js';
import { AppError } from '../../utils/AppError.js';
import { expired, publicationDates } from '../invitationWindow.js';
import {
  assertTripMutableForDates,
  reconcileDateSpanWithItinerary,
} from '../itinerary/tripLifecycle.js';
import { loadTripPoll } from './polls.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
export const dateDecisionSchema = z.object({
  start: day, end: day, salt: z.string().uuid(), baseRev: z.number().int().positive(),
}).strict().refine(input => input.start <= input.end, 'Check the date range.');

export async function confirmDates(trip: ITrip, actor: string, pollId: string,
  input: z.infer<typeof dateDecisionSchema>) {
  if (!trip.fellowship || trip.workspace !== 'personal') {
    throw new AppError('Group unavailable.', 404);
  }
  assertTripMutableForDates(trip);
  const poll = await loadTripPoll(String(trip._id), pollId);
  if (!poll.closedAt || !poll.votes.some((v: { userId: unknown }) =>
    trip.members.some(m => String(m.userId) === String(v.userId)))) {
    throw new AppError('Collect a vote and close the poll first.', 409);
  }
  // The random salt for each option travels inside the sealed poll. Only
  // the chosen range and its salt are revealed when a member confirms it.
  const { start, end, salt, baseRev } = input;
  const digest = createHash('sha256').update([salt, start, end].join('|')).digest('hex');
  if (!poll.dateOptions?.includes(digest)) throw new AppError('Choose a proposed range.', 400);
  const now = new Date();
  const startDate = new Date(start);
  const endDate = new Date(end);
  if (startDate <= now) throw new AppError('Choose a future date.', 400);
  const month = start.slice(0, 7);
  // Never revive an expired invitation or extend an existing recruitment window.
  const window = publicationDates({ startDate, fellowship: { month } }, now);
  if (trip.invitationExpiresAt && trip.invitationExpiresAt < window.invitationExpiresAt) {
    window.invitationExpiresAt = trip.invitationExpiresAt;
  }
  const updated = await Trip.findOneAndUpdate({
    _id: trip._id,
    rev: baseRev,
    workspace: 'personal',
    fellowship: { $exists: true },
    isDeleted: false,
    status: { $in: ['draft', 'planned'] },
    $or: [{ cancelledAt: null }, { cancelledAt: { $exists: false } }],
    members: { $elemMatch: { userId: actor, role: { $in: ['owner', 'editor'] } } },
    confirmedDatePolls: { $ne: String(poll._id) },
  }, {
    $set: { startDate, endDate, 'fellowship.month': month,
      ...(trip.recruitment === 'open' && (expired(trip, now) ? { recruitment: 'paused' } : window)) },
    $push: { confirmedDatePolls: String(poll._id) },
  }, { new: true }).select('rev startDate endDate');
  // Trip middleware increments rev and broadcasts trip:updated to members.
  if (!updated) throw new AppError('Dates or access changed. Refresh before confirming.', 409);
  const itineraryDays = Array.isArray(trip.tripDetails?.day_by_day_itinerary)
    ? trip.tripDetails.day_by_day_itinerary.length
    : 0;
  return {
    rev: updated.rev,
    startDate: updated.startDate,
    endDate: updated.endDate,
    durationCheck: reconcileDateSpanWithItinerary(startDate, endDate, itineraryDays),
  };
}
