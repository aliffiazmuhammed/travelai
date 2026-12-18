import { env } from '../config/env.js';
import TripJoinRequest from '../models/TripJoinRequest.js';

const day = 86400000;
type Timing = {
  startDate?: Date;
  fellowship?: { month?: string };
  createdAt?: Date;
  invitationExpiresAt?: Date;
};

export function publicationDates(trip: Timing, now: Date) {
  const month = trip.fellowship?.month;
  const renewalReminderAt = month ? null : new Date(now.getTime() + env.FELLOWSHIP_REMINDER_DAYS * day);
  const deadline = month ? new Date(month + '-01T00:00:00.000Z')
    : new Date(renewalReminderAt!.getTime() + env.FELLOWSHIP_RENEWAL_GRACE_DAYS * day);
  if (month) deadline.setUTCMonth(deadline.getUTCMonth() + 1);
  const invitationExpiresAt = trip.startDate && trip.startDate < deadline ? trip.startDate : deadline;
  return { invitationExpiresAt, renewalReminderAt: renewalReminderAt && renewalReminderAt < invitationExpiresAt ? renewalReminderAt : null };
}

// Legacy invitations have no explicit deadline. Flexible ones age from creation.
// Mongo evaluates the clock at the actual read or roster write, including retries.
export function withinWindow() {
  return { $and: [
    { $gt: [{ $ifNull: ['$startDate', new Date('9999-12-31')] }, '$$NOW'] },
    { $gte: [
      { $ifNull: ['$fellowship.month', '9999-12'] },
      { $dateToString: { date: '$$NOW', format: '%Y-%m', timezone: 'UTC' } },
    ] },
    { $gt: [{ $ifNull: ['$invitationExpiresAt', { $cond: [
      { $ifNull: ['$fellowship.month', false] }, new Date('9999-12-31'),
      { $add: ['$createdAt', (env.FELLOWSHIP_REMINDER_DAYS + env.FELLOWSHIP_RENEWAL_GRACE_DAYS) * day] },
    ] }] }, '$$NOW'] },
  ] };
}

export function expired(trip: Timing, now = new Date()) {
  const fallback = publicationDates(trip, trip.createdAt ?? new Date(0)).invitationExpiresAt;
  return (trip.startDate && trip.startDate <= now) ||
    (trip.fellowship?.month && trip.fellowship.month < now.toISOString().slice(0, 7)) ||
    (trip.invitationExpiresAt ?? fallback) <= now;
}

// Keep the legacy status enum. New clients distinguish closure from a host decision.
export async function closeIntroductions(id: string, through: number) {
  await TripJoinRequest.updateMany({
    tripId: id, source: 'fellowship', status: 'pending', approvalRev: null,
    $or: [{ recruitmentRound: null }, { recruitmentRound: { $lte: through } }],
  }, { $set: { status: 'declined', recruitmentClosed: true, decidedAt: new Date() } });
}
