import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Types } from 'mongoose';
import Trip, { type ITrip } from '../models/Trip.js';
import type { IdeaFields } from '../schemas/fellowship.schema.js';
import { AppError } from '../utils/AppError.js';

function ownedIdea(id: string, owner: string) {
  return {
    _id: id, workspace: 'personal', fellowship: { $exists: true }, status: { $in: ['draft', 'planned'] },
    isDeleted: false, visibility: 'private', isPublic: false,
    members: { $elemMatch: { userId: owner, role: 'owner' } },
  };
}

function receipt(trip: ITrip) {
  return { id: String(trip._id), rev: trip.rev };
}

async function replay(id: string, owner: string, fields: IdeaFields) {
  const current = await Trip.findOne(ownedIdea(id, owner));
  if (!current) throw new AppError('Draft not found.', 404);
  const { title, ...idea } = fields;
  if (current.title !== title || !isDeepStrictEqual(current.toObject().fellowship, idea)) {
    throw new AppError('This draft changed. Reopen it from My trips before editing.', 409);
  }
  return receipt(current);
}

export async function saveNewIdea(owner: string, attempt: string, fields: IdeaFields) {
  // Scope the retry key to the authenticated owner. Mongo's unique _id index
  // arbitrates simultaneous submissions without a read-before-write race.
  const id = createHash('sha256').update(`idea:${owner}:${attempt}`).digest('hex').slice(0, 24);
  const { title, ...fellowship } = fields;
  try {
    return receipt(await Trip.create({ _id: id, userId: owner, title, fellowship, isIdeaDraft: true }));
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    return replay(id, owner, fields);
  }
}

export async function reviseIdea(id: string, owner: string, baseRev: number, fields: IdeaFields) {
  if (!Types.ObjectId.isValid(id)) throw new AppError('Draft not found.', 404);
  const { title, ...fellowship } = fields;
  const saved = await Trip.findOneAndUpdate({
    ...ownedIdea(id, owner), recruitment: { $ne: 'open' }, rev: baseRev,
    $or: [{ confirmedDatePolls: { $exists: false } }, { 'fellowship.month': fields.month ?? null }],
    $expr: { $lte: [{ $size: '$members' }, fields.capacity] },
  }, {
    $set: { title, 'tripDetails.trip_title': title, fellowship },
  }, { new: true, runValidators: true });
  return saved ? receipt(saved) : replay(id, owner, fields);
}
