import { Types } from 'mongoose';
import FellowshipMetricEvent, {
  type FellowshipMetricEventName,
} from '../models/FellowshipMetricEvent.js';
import Trip from '../models/Trip.js';
import TripComment from '../models/TripComment.js';
import TripJoinRequest from '../models/TripJoinRequest.js';

export const RECIPROCAL_WINDOW_MS = 72 * 60 * 60 * 1000;

export interface RawMetricInput {
  event: FellowshipMetricEventName;
  dedupeKey: string;
  tripId?: string;
  resultCount?: number;
  outcome?: 'matched' | 'empty' | 'approved' | 'declined';
  responseHours?: number;
  occurredAt?: Date;
  [extra: string]: unknown;
}

export interface SanitizedMetricPayload {
  event: FellowshipMetricEventName;
  dedupeKey: string;
  cohort: string;
  tripId?: Types.ObjectId;
  resultCount?: number;
  outcome?: 'matched' | 'empty' | 'approved' | 'declined';
  responseHours?: number;
  occurredAt: Date;
}

export function coarseCohort(date: Date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

/**
 * Strict allowlist serializer for funnel events. Never persists message text,
 * application notes, emails, phones, handles, exact coordinates, or chat keys.
 */
export function sanitizeMetricPayload(input: RawMetricInput): SanitizedMetricPayload {
  const occurredAt = input.occurredAt ?? new Date();
  const payload: SanitizedMetricPayload = {
    event: input.event,
    dedupeKey: String(input.dedupeKey).slice(0, 120),
    cohort: coarseCohort(occurredAt),
    occurredAt,
  };
  if (input.tripId && Types.ObjectId.isValid(input.tripId)) {
    payload.tripId = new Types.ObjectId(input.tripId);
  }
  if (typeof input.resultCount === 'number' && Number.isFinite(input.resultCount) && input.resultCount >= 0) {
    payload.resultCount = Math.floor(input.resultCount);
  }
  if (
    input.outcome === 'matched' ||
    input.outcome === 'empty' ||
    input.outcome === 'approved' ||
    input.outcome === 'declined'
  ) {
    payload.outcome = input.outcome;
  }
  if (typeof input.responseHours === 'number' && Number.isFinite(input.responseHours) && input.responseHours >= 0) {
    payload.responseHours = Math.round(input.responseHours);
  }
  return payload;
}

export function isSystemMessage(row: { bot?: boolean; e2ee?: boolean; body?: string }): boolean {
  if (row.bot) return true;
  if (!row.e2ee && typeof row.body === 'string' && row.body.startsWith('This trip was cancelled by the host')) {
    return true;
  }
  return false;
}

/**
 * Pure evaluator: returns true when both the host and newcomer send at least
 * one non-system message within 72 hours of approval.
 */
export function hasReciprocalConversation(input: {
  approvedAt: Date;
  hostId: string;
  newcomerId: string;
  messages: Array<{
    userId: unknown;
    createdAt: Date;
    bot?: boolean;
    e2ee?: boolean;
    body?: string;
    deletedAt?: Date | null;
  }>;
}): boolean {
  const start = input.approvedAt.getTime();
  const end = start + RECIPROCAL_WINDOW_MS;
  let hostReplied = false;
  let newcomerReplied = false;

  for (const msg of input.messages) {
    if (msg.deletedAt || isSystemMessage(msg)) continue;
    const ts = msg.createdAt.getTime();
    if (ts < start || ts > end) continue;
    const author = String(msg.userId);
    if (author === input.hostId) hostReplied = true;
    if (author === input.newcomerId) newcomerReplied = true;
    if (hostReplied && newcomerReplied) return true;
  }
  return false;
}

async function storeMetric(input: RawMetricInput): Promise<boolean> {
  const payload = sanitizeMetricPayload(input);
  try {
    await FellowshipMetricEvent.updateOne(
      { dedupeKey: payload.dedupeKey },
      { $setOnInsert: payload },
      { upsert: true }
    );
    return true;
  } catch {
    return false;
  }
}

/** Never records failed searches so outages do not pollute supply metrics. */
export async function recordDiscoverySearch(input: {
  searchId: string;
  resultCount: number;
  failed: boolean;
  occurredAt?: Date;
}): Promise<boolean> {
  if (input.failed) return false;
  return storeMetric({
    event: 'discovery_search',
    dedupeKey: `search:${input.searchId}`,
    resultCount: input.resultCount,
    outcome: input.resultCount > 0 ? 'matched' : 'empty',
    occurredAt: input.occurredAt,
  });
}

export async function recordIntroductionSubmitted(input: {
  tripId: string;
  requestId: string;
  occurredAt?: Date;
}): Promise<boolean> {
  return storeMetric({
    event: 'introduction_submitted',
    dedupeKey: `intro:${input.requestId}`,
    tripId: input.tripId,
    occurredAt: input.occurredAt,
  });
}

export async function recordHostResponse(input: {
  tripId: string;
  requestId: string;
  decision: 'approved' | 'declined';
  submittedAt: Date;
  occurredAt?: Date;
}): Promise<boolean> {
  const now = input.occurredAt ?? new Date();
  const responseHours = Math.max(0, (now.getTime() - input.submittedAt.getTime()) / 3_600_000);
  return storeMetric({
    event: 'host_response',
    dedupeKey: `resp:${input.requestId}`,
    tripId: input.tripId,
    outcome: input.decision,
    responseHours,
    occurredAt: now,
  });
}

/**
 * Checks approved fellowship introductions on `tripId` after a real message is
 * posted. Records at most one `reciprocal_conversation` event per introduction.
 */
export async function evaluateTripReciprocalConversations(
  tripId: string,
  now: Date = new Date()
): Promise<void> {
  if (!Types.ObjectId.isValid(tripId)) return;
  const trip = await Trip.findById(tripId).select('fellowship members').lean();
  if (!trip?.fellowship) return;
  const host = (trip.members ?? []).find((member) => member.role === 'owner');
  if (!host) return;
  const hostId = String(host.userId);

  const approved = await TripJoinRequest.find({
    tripId: trip._id,
    source: 'fellowship',
    status: 'approved',
    decidedAt: { $ne: null },
  })
    .select('_id requesterId decidedAt')
    .lean();
  if (approved.length === 0) return;

  const earliest = Math.min(...approved.map((row) => new Date(row.decidedAt!).getTime()));
  const messages = await TripComment.find({
    tripId: trip._id,
    deletedAt: null,
    createdAt: { $gte: new Date(earliest) },
  })
    .select('userId createdAt bot e2ee body deletedAt')
    .lean();

  for (const request of approved) {
    const approvedAt = new Date(request.decidedAt!);
    if (
      hasReciprocalConversation({
        approvedAt,
        hostId,
        newcomerId: String(request.requesterId),
        messages,
      })
    ) {
      await storeMetric({
        event: 'reciprocal_conversation',
        dedupeKey: `recip:${String(request._id)}`,
        tripId,
        occurredAt: now,
      });
    }
  }
}
