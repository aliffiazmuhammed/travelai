import { createHash } from 'node:crypto';
import { z } from 'zod';
import JourneyConfirmation from '../../models/JourneyConfirmation.js';
import Trip, { type ITrip } from '../../models/Trip.js';
import TripJoinRequest from '../../models/TripJoinRequest.js';
import { AppError } from '../../utils/AppError.js';
import { capacityLimit } from '../../schemas/fellowship.schema.js';

export const journeyConfirmationSchema = z.object({
  confirmed: z.boolean(),
  note: z.string().trim().max(500, 'Keep your private memory under 500 characters.').optional(),
}).strict();

export const repeatIdeaSchema = z.object({
  attempt: z.string().uuid(),
}).strict();

export type JourneyConfirmationInput = z.infer<typeof journeyConfirmationSchema>;

/**
 * Pure qualification rule: a journey qualifies once when at least two distinct
 * members independently confirm they travelled, including at least one member
 * who joined through fellowship discovery.
 */
export function evaluateJourneyOutcome(
  records: Array<{ userId: unknown; confirmed: boolean; joinedViaDiscovery: boolean }>
): { confirmedCount: number; qualified: boolean } {
  const confirmedUsers = new Set<string>();
  let hasDiscoveryJoiner = false;

  for (const row of records) {
    if (!row.confirmed) continue;
    const key = String(row.userId);
    if (!confirmedUsers.has(key)) {
      confirmedUsers.add(key);
    }
    if (row.joinedViaDiscovery) hasDiscoveryJoiner = true;
  }

  const confirmedCount = confirmedUsers.size;
  return {
    confirmedCount,
    qualified: confirmedCount >= 2 && hasDiscoveryJoiner,
  };
}

/**
 * Builds a clean private repeat-journey draft payload with zero inherited
 * members, chat, balances, recruitment state, or public visibility.
 */
export function buildRepeatIdeaPayload(
  source: Pick<ITrip, 'title' | 'fellowship' | 'tripDetails'>,
  ownerId: string,
  newId: string
) {
  const baseTitle = (source.title || source.tripDetails?.trip_title || 'Journey').trim().slice(0, 78);
  const title = `${baseTitle} (Repeat)`;
  const destination = (
    source.fellowship?.destination ||
    source.tripDetails?.trip_title ||
    baseTitle
  )
    .trim()
    .slice(0, 100);
  const capacity = Math.min(capacityLimit, Math.max(2, source.fellowship?.capacity ?? 4));

  return {
    _id: newId,
    userId: ownerId,
    workspace: 'personal' as const,
    status: 'draft' as const,
    visibility: 'private' as const,
    isPublic: false,
    isIdeaDraft: true,
    title,
    fellowship: {
      destination,
      introduction: 'A fresh private idea. Invite travellers explicitly if you want to go again.',
      capacity,
    },
    members: [{ userId: ownerId, role: 'owner' as const, joinedAt: new Date() }],
  };
}

export async function getJourneyOutcome(tripId: string, userId: string) {
  const records = await JourneyConfirmation.find({ tripId })
    .select('userId confirmed joinedViaDiscovery note confirmedAt')
    .lean();
  const mine = records.find((row) => String(row.userId) === userId);
  const summary = evaluateJourneyOutcome(records);
  return {
    ...summary,
    mine: mine
      ? {
          confirmed: mine.confirmed,
          note: mine.note ?? '',
          confirmedAt: mine.confirmedAt,
        }
      : null,
  };
}

export async function recordJourneyConfirmation(
  trip: ITrip,
  userId: string,
  input: JourneyConfirmationInput
) {
  if (trip.cancelledAt) {
    throw new AppError('A cancelled trip cannot be confirmed as travelled.', 409);
  }
  const tripId = String(trip._id);
  const joinedViaDiscovery = Boolean(
    await TripJoinRequest.exists({
      tripId: trip._id,
      requesterId: userId,
      source: 'fellowship',
      status: 'approved',
    })
  );

  await JourneyConfirmation.findOneAndUpdate(
    { tripId: trip._id, userId },
    {
      $set: {
        confirmed: input.confirmed,
        joinedViaDiscovery,
        ...(input.note !== undefined ? { note: input.note } : {}),
        confirmedAt: new Date(),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return getJourneyOutcome(tripId, userId);
}

export async function createRepeatFellowshipIdea(
  source: ITrip,
  ownerId: string,
  attempt: string
) {
  if (source.workspace !== 'personal') {
    throw new AppError('Trip not found', 404);
  }
  const id = createHash('sha256')
    .update(`repeat:${ownerId}:${String(source._id)}:${attempt}`)
    .digest('hex')
    .slice(0, 24);
  const payload = buildRepeatIdeaPayload(source, ownerId, id);
  try {
    const created = await Trip.create(payload);
    return { id: String(created._id), rev: created.rev };
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    const existing = await Trip.findOne({
      _id: id,
      workspace: 'personal',
      isDeleted: false,
      members: { $elemMatch: { userId: ownerId, role: 'owner' } },
    }).select('rev');
    if (!existing) throw new AppError('Could not create repeat idea.', 409);
    return { id: String(existing._id), rev: existing.rev };
  }
}
