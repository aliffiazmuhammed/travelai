/**
 * Pure compatibility ranking for eligible public fellowships (Phase 36 / Issue #29).
 *
 * Eligibility filtering (`publicRows`, blocked hosts, open seats) ALWAYS runs
 * before ranking. This module inspects only public invitation fields and never
 * touches private trip dates, exact locations, rosters, or chats.
 *
 * Trial weights (validated during Phase 29 pilot):
 * - date overlap:   30%
 * - budget:         20%
 * - interests:      15%
 * - origin:         15%
 * - pace:           10%
 * - responsiveness: 10%
 */

export const FELLOWSHIP_RANKING_WEIGHTS = {
  dateOverlap: 0.3,
  budget: 0.2,
  interests: 0.15,
  origin: 0.15,
  pace: 0.1,
  responsiveness: 0.1,
} as const;

export type FactorOutcome =
  | 'match'
  | 'partial'
  | 'flexible'
  | 'unknown'
  | 'conflict';

export type RankingFactorKey = keyof typeof FELLOWSHIP_RANKING_WEIGHTS;

const OUTCOME_SCORE: Record<FactorOutcome, number> = {
  match: 1,
  partial: 0.65,
  flexible: 0.65,
  unknown: 0.5,
  conflict: 0,
};

export interface RankableFellowshipCandidate {
  id: string;
  month?: string | null;
  budget?: { min?: number; max?: number; currency?: string } | null;
  interests?: string[] | string | null;
  origin?: string | null;
  pace?: string | null;
  /** Optional public 0..1 responsiveness signal derived from non-sensitive metrics. */
  responsivenessScore?: number | null;
  createdAt?: Date | string | null;
}

export interface RankingPreferences {
  from?: string;
  to?: string;
  currency?: string;
  min?: number;
  max?: number;
  interests?: string[] | string;
  origin?: string;
  pace?: string;
}

export interface CompatibilityAssessment {
  score: number;
  breakdown: Record<RankingFactorKey, FactorOutcome>;
  reasons: string[];
  unknowns: RankingFactorKey[];
  conflicts: RankingFactorKey[];
}

function normalizeTokens(input?: string[] | string | null): string[] {
  if (!input) return [];
  const raw = Array.isArray(input) ? input : input.split(/[,;/]+/);
  return [
    ...new Set(
      raw
        .map((token) => String(token).trim().toLowerCase())
        .filter((token) => token.length > 0)
    ),
  ];
}

function evaluateDateOverlap(
  candidateMonth: string | null | undefined,
  from?: string,
  to?: string
): { outcome: FactorOutcome; reason?: string } {
  if (!from && !to) {
    return candidateMonth
      ? { outcome: 'unknown' }
      : { outcome: 'flexible', reason: 'Flexible dates' };
  }
  if (!candidateMonth) {
    return { outcome: 'flexible', reason: 'Flexible dates' };
  }
  const afterFrom = !from || candidateMonth >= from;
  const beforeTo = !to || candidateMonth <= to;
  if (afterFrom && beforeTo) {
    return { outcome: 'match', reason: 'Within your dates' };
  }
  return { outcome: 'conflict' };
}

function evaluateBudget(
  budget: RankableFellowshipCandidate['budget'],
  prefs: RankingPreferences
): { outcome: FactorOutcome; reason?: string } {
  const hasPrefs =
    Boolean(prefs.currency) && (prefs.min !== undefined || prefs.max !== undefined);
  if (!hasPrefs) return { outcome: 'unknown' };
  if (!budget || !budget.currency || budget.min === undefined || budget.max === undefined) {
    return { outcome: 'unknown' };
  }
  if (budget.currency.toUpperCase() !== String(prefs.currency).toUpperCase()) {
    // Different currencies are treated as unknown/incomparable without an FX rate,
    // never misrepresented as an exact budget match or conflict.
    return { outcome: 'unknown' };
  }
  const prefMin = prefs.min ?? 0;
  const prefMax = prefs.max ?? Number.MAX_SAFE_INTEGER;
  const overlaps = budget.min <= prefMax && budget.max >= prefMin;
  if (overlaps) {
    return {
      outcome: 'match',
      reason: `Budget overlaps in ${budget.currency.toUpperCase()}`,
    };
  }
  return { outcome: 'conflict' };
}

function evaluateInterests(
  candidateInterests: RankableFellowshipCandidate['interests'],
  prefInterests: RankingPreferences['interests']
): { outcome: FactorOutcome; reason?: string } {
  const wanted = normalizeTokens(prefInterests);
  const offered = normalizeTokens(candidateInterests);
  if (wanted.length === 0 || offered.length === 0) {
    return { outcome: 'unknown' };
  }
  const offeredSet = new Set(offered);
  const shared = wanted.filter((item) => offeredSet.has(item));
  if (shared.length === 0) return { outcome: 'conflict' };
  if (shared.length === wanted.length) {
    return { outcome: 'match', reason: `Shared interests: ${shared.slice(0, 2).join(', ')}` };
  }
  return { outcome: 'partial', reason: `Shared interest: ${shared[0]}` };
}

function evaluateOrigin(
  candidateOrigin: string | null | undefined,
  prefOrigin?: string
): { outcome: FactorOutcome; reason?: string } {
  const wanted = prefOrigin?.trim().toLowerCase();
  const actual = candidateOrigin?.trim().toLowerCase();
  if (!wanted || !actual) return { outcome: 'unknown' };
  if (wanted === actual) {
    return { outcome: 'match', reason: `From ${candidateOrigin!.trim()}` };
  }
  return { outcome: 'conflict' };
}

function evaluatePace(
  candidatePace: string | null | undefined,
  prefPace?: string
): { outcome: FactorOutcome; reason?: string } {
  const wanted = prefPace?.trim().toLowerCase();
  const actual = candidatePace?.trim().toLowerCase();
  if (!wanted || !actual) return { outcome: 'unknown' };
  if (wanted === actual) {
    return { outcome: 'match', reason: `${candidatePace!.trim()} pace` };
  }
  return { outcome: 'conflict' };
}

function evaluateResponsiveness(
  score: number | null | undefined
): { outcome: FactorOutcome; reason?: string } {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return { outcome: 'unknown' };
  }
  if (score >= 0.7) return { outcome: 'match', reason: 'Responsive host' };
  if (score >= 0.4) return { outcome: 'partial' };
  return { outcome: 'conflict' };
}

export function scoreFellowshipCompatibility(
  candidate: RankableFellowshipCandidate,
  prefs: RankingPreferences = {}
): CompatibilityAssessment {
  const results: Record<RankingFactorKey, { outcome: FactorOutcome; reason?: string }> = {
    dateOverlap: evaluateDateOverlap(candidate.month, prefs.from, prefs.to),
    budget: evaluateBudget(candidate.budget, prefs),
    interests: evaluateInterests(candidate.interests, prefs.interests),
    origin: evaluateOrigin(candidate.origin, prefs.origin),
    pace: evaluatePace(candidate.pace, prefs.pace),
    responsiveness: evaluateResponsiveness(candidate.responsivenessScore),
  };

  let weighted = 0;
  const breakdown = {} as Record<RankingFactorKey, FactorOutcome>;
  const reasons: string[] = [];
  const unknowns: RankingFactorKey[] = [];
  const conflicts: RankingFactorKey[] = [];

  for (const key of Object.keys(FELLOWSHIP_RANKING_WEIGHTS) as RankingFactorKey[]) {
    const entry = results[key];
    breakdown[key] = entry.outcome;
    weighted += FELLOWSHIP_RANKING_WEIGHTS[key] * OUTCOME_SCORE[entry.outcome];
    if (entry.reason) reasons.push(entry.reason);
    if (entry.outcome === 'unknown') unknowns.push(key);
    if (entry.outcome === 'conflict') conflicts.push(key);
  }

  return {
    score: Math.round(weighted * 100),
    breakdown,
    reasons,
    unknowns,
    conflicts,
  };
}

function timestampOf(value?: Date | string | null): number {
  if (!value) return 0;
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

export function rankEligibleFellowships<T extends RankableFellowshipCandidate>(
  candidates: T[],
  prefs: RankingPreferences,
  page: number,
  limit: number
): {
  items: Array<T & { compatibility: CompatibilityAssessment }>;
  hasMore: boolean;
  total: number;
} {
  const scored = candidates.map((candidate) => ({
    ...candidate,
    compatibility: scoreFellowshipCompatibility(candidate, prefs),
  }));

  scored.sort((a, b) => {
    if (b.compatibility.score !== a.compatibility.score) {
      return b.compatibility.score - a.compatibility.score;
    }
    if (a.compatibility.conflicts.length !== b.compatibility.conflicts.length) {
      return a.compatibility.conflicts.length - b.compatibility.conflicts.length;
    }
    const timeDiff = timestampOf(b.createdAt) - timestampOf(a.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return String(a.id).localeCompare(String(b.id));
  });

  const start = Math.max(0, (page - 1) * limit);
  const items = scored.slice(start, start + limit);
  return {
    items,
    hasMore: scored.length > start + limit,
    total: scored.length,
  };
}

export function buildEmptyResultAlternatives(prefs: {
  q?: string;
  from?: string;
  to?: string;
  origin?: string;
  pace?: string;
  currency?: string;
}): string[] {
  const alternatives: string[] = [];
  if (prefs.from || prefs.to) {
    alternatives.push('Widen your date window or include flexible dates.');
  }
  if (prefs.currency) {
    alternatives.push('Try a wider budget range or remove the currency filter.');
  }
  if (prefs.origin) {
    alternatives.push('Clear the departure city filter to see groups starting elsewhere.');
  }
  if (prefs.pace) {
    alternatives.push('Include other travel paces to see more open fellowships.');
  }
  if (prefs.q) {
    alternatives.push('Try a broader destination or region name.');
  }
  if (alternatives.length === 0) {
    alternatives.push('Check back soon or start your own fellowship draft.');
  }
  return alternatives;
}
