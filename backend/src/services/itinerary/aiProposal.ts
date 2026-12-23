import { z } from 'zod';
import type { ITrip } from '../../models/Trip.js';
import { AppError } from '../../utils/AppError.js';
import { SUPPORTED_LANGUAGES } from '../../schemas/itinerary.schema.js';
import { generateStreamWithFallback, type AIProvider } from '../ai/index.js';
import { normalizeGeneratedItinerary } from '../ai/normalize.js';
import { buildPromptText, type BuildPromptParams } from '../ai/prompt.js';
import {
  GenerationAbortedError,
  isAbortError,
  throwIfAborted,
} from '../ai/generationGuard.js';
import type { ManualPlanInput } from './manualPlan.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const isoDateSchema = z.string().regex(ISO_DAY, 'Use YYYY-MM-DD dates.').refine((value) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Enter a valid calendar date.');

/**
 * Strict allowlist of explicit planning inputs sent to the AI proposal route.
 * Private chat, contact details, member identities, introductions, and join
 * request notes are intentionally absent and rejected by `.strict()`.
 */
export const aiProposalSchema = z.object({
  destination: z.string().trim().min(1, 'Destination is required.').max(120),
  days: z.number().int().min(1, 'Choose between 1 and 30 days.').max(30, 'Choose between 1 and 30 days.'),
  startDate: isoDateSchema.nullable().optional(),
  endDate: isoDateSchema.nullable().optional(),
  budgetPerPerson: z.number().finite().min(1).max(100_000_000).nullable().optional(),
  interests: z.array(z.string().trim().min(1).max(40)).min(1, 'Pick at least one interest.').max(8),
  pace: z.enum(['relaxed', 'balanced', 'packed']).optional(),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  dietary: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  attemptId: z.string().trim().min(1).max(100).optional(),
}).strict().superRefine((input, ctx) => {
  const hasStart = typeof input.startDate === 'string';
  const hasEnd = typeof input.endDate === 'string';
  if (hasStart !== hasEnd) {
    ctx.addIssue({ code: 'custom', message: 'Provide both start and end dates, or leave both blank.' });
    return;
  }
  if (hasStart && hasEnd && input.endDate! < input.startDate!) {
    ctx.addIssue({ code: 'custom', message: 'End date must be on or after the start date.' });
  }
});

export type AiProposalInput = z.infer<typeof aiProposalSchema>;

export interface AiProposalActivity {
  title: string;
  time?: string;
  description?: string;
  location_name?: string;
  approx_cost?: number;
  coordinates?: [number, number];
}

export interface AiProposalDay {
  title: string;
  activities: AiProposalActivity[];
}

export interface AiProposalResult {
  title: string;
  durationDays: number;
  budgetPerPerson: number | null;
  season: string;
  highlights: string[];
  days: AiProposalDay[];
  provider: AIProvider;
  cached: boolean;
}

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_PATTERN = /\+?\d[\d\s().-]{7,}\d/g;

function sanitizePromptText(value: string): string {
  return value.replace(EMAIL_PATTERN, '[redacted]').replace(PHONE_PATTERN, '[redacted]').trim();
}

export function buildProposalPromptParams(
  input: AiProposalInput,
  memberCount: number
): BuildPromptParams {
  const count = Math.max(1, memberCount);
  const startLabel = input.startDate ?? 'Flexible';
  const endLabel = input.endDate ?? 'Flexible';
  return {
    destination: sanitizePromptText(input.destination),
    days: input.days,
    budget: typeof input.budgetPerPerson === 'number' ? Math.round(input.budgetPerPerson) : 0,
    startdate: startLabel,
    enddate: endLabel,
    interests: input.interests.map(sanitizePromptText).filter(Boolean),
    groupType: count > 1 ? `Group (${count})` : 'Solo',
    language: input.language ?? 'en',
    preferences: {
      ...(input.pace ? { pace: input.pace } : {}),
      ...(input.dietary?.length
        ? { dietary: input.dietary.map(sanitizePromptText).filter(Boolean) }
        : {}),
    },
    // Never pull past trips, personal history, or private notes into a group proposal prompt.
    history: null,
    variant: 'B',
  };
}

export function buildProposalPromptText(input: AiProposalInput, memberCount: number): string {
  const raw = buildPromptText(buildProposalPromptParams(input, memberCount));
  if (typeof input.budgetPerPerson === 'number') return raw;
  return raw.replace(
    '- Budget: ₹0 (Indian Rupees)',
    '- Budget: Flexible / undecided (suggest practical mid-range options and note approximate costs)'
  );
}

function parseProposalJson(rawResponse: string): Record<string, any> {
  const cleaned = rawResponse
    .replace(/^```json\s*/im, '')
    .replace(/^```\s*/im, '')
    .replace(/```\s*$/m, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      return JSON.parse(cleaned.substring(startIdx, endIdx + 1));
    }
    throw new AppError('We could not format the AI proposal. Your group data was not changed.', 502);
  }
}

function clampString(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function validCoords(value: unknown): [number, number] | undefined {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const lat = Number(value[0]);
  const lng = Number(value[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return undefined;
  return [lat, lng];
}

function normalizeProposalActivity(raw: unknown): AiProposalActivity | null {
  if (typeof raw === 'string') {
    const title = clampString(raw, 160);
    return title ? { title } : null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const title = clampString(item.title ?? item.name, 160);
  if (!title) return null;

  const time = clampString(item.time, 40);
  const description = clampString(item.description, 600);
  const locationName = clampString(item.location_name ?? item.location, 160);
  const approxCostRaw = Number(item.approx_cost);
  const approxCost =
    item.approx_cost !== undefined &&
    item.approx_cost !== null &&
    Number.isFinite(approxCostRaw) &&
    approxCostRaw >= 0 &&
    approxCostRaw <= 100_000_000
      ? Math.round(approxCostRaw)
      : undefined;
  const coordinates = validCoords(item.coordinates);

  return {
    title,
    ...(time ? { time } : {}),
    ...(description ? { description } : {}),
    ...(locationName ? { location_name: locationName } : {}),
    ...(approxCost !== undefined ? { approx_cost: approxCost } : {}),
    ...(coordinates ? { coordinates } : {}),
  };
}

/**
 * Normalizes raw parsed AI output into a strict, preview-ready proposal whose
 * `days` shape matches `manualPlanSchema` so accepting reuses the manual apply
 * path (`PUT /api/itinerary/:id/plan`) directly.
 */
export function buildAiProposalResult(
  parsed: Record<string, any>,
  input: AiProposalInput,
  meta: { provider: AIProvider; cached: boolean }
): AiProposalResult {
  const normalized = normalizeGeneratedItinerary(parsed);
  const rawDays = Array.isArray(normalized.day_by_day_itinerary)
    ? normalized.day_by_day_itinerary
    : [];

  const days: AiProposalDay[] = rawDays.slice(0, 30).map((day: any, index: number) => {
    const title = clampString(day?.title, 120) || `Day ${index + 1}`;
    const rawActivities = Array.isArray(day?.activities) ? day.activities : [];
    const activities = rawActivities
      .map(normalizeProposalActivity)
      .filter((item: AiProposalActivity | null): item is AiProposalActivity => item !== null)
      .slice(0, 20);
    return { title, activities };
  });

  if (days.length === 0) {
    throw new AppError('The AI did not return any itinerary days. Please try again.', 502);
  }

  const title =
    clampString(normalized.trip_title, 120) || `${input.destination} (${input.days} days)`;
  const rawBudget = Number(normalized.budget_per_person);
  const budgetPerPerson =
    typeof input.budgetPerPerson === 'number'
      ? Math.round(input.budgetPerPerson)
      : Number.isFinite(rawBudget) && rawBudget > 0 && rawBudget <= 100_000_000
        ? Math.round(rawBudget)
        : null;
  const highlights = Array.isArray(normalized.highlights)
    ? normalized.highlights
        .map((item: unknown) => clampString(item, 120))
        .filter(Boolean)
        .slice(0, 6)
    : [];

  return {
    title,
    durationDays: days.length,
    budgetPerPerson,
    season: clampString(normalized.season, 60),
    highlights,
    days,
    provider: meta.provider,
    cached: meta.cached,
  };
}

/** Converts a preview proposal into the exact input expected by `manualPlanSchema`. */
export function proposalToManualPlanInput(
  proposal: AiProposalResult,
  input: AiProposalInput,
  baseRev: number,
  attemptId?: string
): ManualPlanInput {
  return {
    baseRev,
    ...(attemptId ? { attemptId } : {}),
    mode: 'draft',
    title: proposal.title,
    startDate: input.startDate ?? null,
    endDate: input.endDate ?? null,
    budgetPerPerson: proposal.budgetPerPerson,
    pace: input.pace,
    days: proposal.days,
  };
}

export type ProposalGenerator = (
  prompt: string,
  options: { signal?: AbortSignal }
) => Promise<{ text: string; provider: AIProvider; cached: boolean }>;

const inFlightProposals = new Map<string, Promise<AiProposalResult>>();

/**
 * Generates an optional AI itinerary proposal **without writing to the database**.
 * Duplicate concurrent requests with the same `(tripId, userId, attemptId)`
 * share a single provider call.
 */
export async function generateAiProposal(
  trip: Pick<ITrip, '_id' | 'workspace' | 'members'>,
  userId: string,
  input: AiProposalInput,
  options: { signal?: AbortSignal; generator?: ProposalGenerator } = {}
): Promise<AiProposalResult> {
  if (trip.workspace !== 'personal') {
    throw new AppError('Trip not found', 404);
  }
  const { signal, generator } = options;
  throwIfAborted(signal);

  const dedupeKey = input.attemptId
    ? `${String(trip._id)}:${userId}:${input.attemptId}`
    : null;
  if (dedupeKey && inFlightProposals.has(dedupeKey)) {
    return inFlightProposals.get(dedupeKey)!;
  }

  const run = async (): Promise<AiProposalResult> => {
    const prompt = buildProposalPromptText(input, trip.members?.length ?? 1);
    const runGenerator: ProposalGenerator =
      generator ??
      ((text, genOptions) =>
        generateStreamWithFallback(text, () => undefined, { signal: genOptions.signal }));

    try {
      const result = await runGenerator(prompt, { signal });
      throwIfAborted(signal);
      const parsed = parseProposalJson(result.text);
      return buildAiProposalResult(parsed, input, {
        provider: result.provider,
        cached: result.cached,
      });
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) {
        throw new GenerationAbortedError();
      }
      if (error instanceof AppError) throw error;
      throw new AppError(
        'Could not generate an AI proposal right now. Your group data was not changed.',
        502
      );
    }
  };

  const cleanup = () => {
    if (dedupeKey && inFlightProposals.get(dedupeKey) === promise) {
      inFlightProposals.delete(dedupeKey);
    }
  };
  const promise = run();
  if (dedupeKey) {
    inFlightProposals.set(dedupeKey, promise);
    promise.then(cleanup, cleanup);
  }
  return promise;
}
