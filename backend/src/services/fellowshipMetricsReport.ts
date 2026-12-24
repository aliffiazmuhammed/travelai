import FellowshipMetricEvent, {
  type FellowshipMetricEventName,
} from '../models/FellowshipMetricEvent.js';
import { AppError } from '../utils/AppError.js';

/** The only event fields the report reads. No trip, user or cohort fields. */
export interface ReportEvent {
  event: FellowshipMetricEventName;
  dedupeKey: string;
  outcome?: 'matched' | 'empty' | 'approved' | 'declined';
  responseHours?: number;
  occurredAt: Date;
}

export interface ReportRange {
  from: Date;
  to: Date;
  asOf: Date;
}

export interface RatioMetric {
  status: 'measured' | 'insufficient_data';
  numerator: number;
  denominator: number;
  rate: number | null;
  target: number;
  meetsTarget: boolean | null;
  definition: string;
  /** Rows in range still inside their observation window at `asOf`; excluded. */
  awaitingWindow?: number;
}

export interface NotComputableMetric {
  status: 'not_computable';
  value: null;
  target: number;
  meetsTarget: null;
  reason: string;
}

export interface FellowshipFunnelReport {
  range: { from: string; to: string; asOf: string };
  targets: {
    matchedSearches: RatioMetric;
    introductionsAnsweredWithin48h: RatioMetric;
    twoWayConversationsWithin72h: RatioMetric;
    groupsConfirmingNextStep: NotComputableMetric;
  };
  caveats: string[];
}

const HOUR_MS = 3_600_000;
export const RESPONSE_WINDOW_HOURS = 48;
export const CONVERSATION_WINDOW_HOURS = 72;

const DAY_MS = 24 * HOUR_MS;
export const DEFAULT_RANGE_DAYS = 30;
export const RETENTION_DAYS = 90;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(label: string, value: string, endOfDay: boolean): Date {
  const date = new Date(DATE_ONLY.test(value) ? `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z` : value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(`${label} must be an ISO date such as 2026-12-01.`, 400);
  }
  return date;
}

/**
 * Resolves the report window. Defaults to the last 30 days; a bare
 * `YYYY-MM-DD` end date covers that whole UTC day. `asOf` is the moment the
 * observation windows (48h / 72h) are measured against.
 */
export function parseFellowshipReportRange(
  input: { from?: unknown; to?: unknown },
  now: Date = new Date()
): ReportRange {
  const fromRaw = typeof input.from === 'string' && input.from.trim() ? input.from.trim() : undefined;
  const toRaw = typeof input.to === 'string' && input.to.trim() ? input.to.trim() : undefined;
  const nowMs = now.getTime();
  const requestedTo = toRaw ? parseDate('to', toRaw, true) : new Date(now);
  const requestedToStart = toRaw && DATE_ONLY.test(toRaw) ? parseDate('to', toRaw, false) : requestedTo;
  const from = fromRaw
    ? parseDate('from', fromRaw, false)
    : new Date(Math.min(requestedTo.getTime(), nowMs) - DEFAULT_RANGE_DAYS * DAY_MS);
  if (from.getTime() > nowMs || requestedToStart.getTime() > nowMs) {
    throw new AppError('The report range cannot be in the future.', 400);
  }
  // A bare end date of today stops at the report moment.
  const to = new Date(Math.min(requestedTo.getTime(), nowMs));
  if (from.getTime() >= to.getTime()) {
    throw new AppError('from must be before to.', 400);
  }
  return { from, to, asOf: new Date(now) };
}

/** `intro:<id>`, `resp:<id>` and `recip:<id>` share the join-request id. */
function requestIdOf(dedupeKey: string): string {
  const index = dedupeKey.indexOf(':');
  return index === -1 ? dedupeKey : dedupeKey.slice(index + 1);
}

function inRange(date: Date, range: ReportRange): boolean {
  const ts = date.getTime();
  return ts >= range.from.getTime() && ts <= range.to.getTime();
}

function ratio(numerator: number, denominator: number, target: number, definition: string): RatioMetric {
  if (denominator === 0) {
    return { status: 'insufficient_data', numerator, denominator, rate: null, target, meetsTarget: null, definition };
  }
  const rate = Math.round((numerator / denominator) * 10_000) / 10_000;
  return { status: 'measured', numerator, denominator, rate, target, meetsTarget: rate >= target, definition };
}

/**
 * Pure aggregation of recorded funnel events into the pilot targets from
 * `docs/product-requirements.md`. Output is aggregate counts only.
 */
export function buildFellowshipFunnelReport(
  events: ReportEvent[],
  range: ReportRange
): FellowshipFunnelReport {
  const searches = events.filter((e) => e.event === 'discovery_search' && inRange(e.occurredAt, range));
  const matched = searches.filter((e) => e.outcome === 'matched').length;

  const responses = new Map<string, ReportEvent>();
  for (const e of events) {
    if (e.event === 'host_response') responses.set(requestIdOf(e.dedupeKey), e);
  }

  const responseCutoff = range.asOf.getTime() - RESPONSE_WINDOW_HOURS * HOUR_MS;
  const intros = events.filter((e) => e.event === 'introduction_submitted' && inRange(e.occurredAt, range));
  const assessableIntros = intros.filter((e) => e.occurredAt.getTime() <= responseCutoff);
  const answeredInTime = assessableIntros.filter((e) => {
    const hours = responses.get(requestIdOf(e.dedupeKey))?.responseHours;
    return typeof hours === 'number' && hours <= RESPONSE_WINDOW_HOURS;
  }).length;

  const reciprocated = new Set(
    events.filter((e) => e.event === 'reciprocal_conversation').map((e) => requestIdOf(e.dedupeKey))
  );
  const conversationCutoff = range.asOf.getTime() - CONVERSATION_WINDOW_HOURS * HOUR_MS;
  const approvals = events.filter(
    (e) => e.event === 'host_response' && e.outcome === 'approved' && inRange(e.occurredAt, range)
  );
  const assessableApprovals = approvals.filter((e) => e.occurredAt.getTime() <= conversationCutoff);
  const twoWay = assessableApprovals.filter((e) => reciprocated.has(requestIdOf(e.dedupeKey))).length;

  const caveats = [
    'responseHours is stored rounded to the nearest hour, so a reply up to 48h29m counts as within 48 hours.',
    'Withdrawn introductions have no metric event and count as unanswered; review withdrawals separately.',
    'Repeated searches by the same traveller are not de-duplicated; review them separately.',
  ];
  if (range.from.getTime() < range.asOf.getTime() - RETENTION_DAYS * DAY_MS) {
    caveats.push(
      `Metric events are deleted after ${RETENTION_DAYS} days, so the start of this range is incomplete.`
    );
  }

  return {
    range: { from: range.from.toISOString(), to: range.to.toISOString(), asOf: range.asOf.toISOString() },
    targets: {
      matchedSearches: ratio(
        matched,
        searches.length,
        0.7,
        'Matched searches divided by successful searches in range; empty results count in the denominator, failed searches are never recorded.'
      ),
      introductionsAnsweredWithin48h: {
        ...ratio(
          answeredInTime,
          assessableIntros.length,
          0.8,
          'Introductions submitted in range and answered (approved or declined) within 48 hours, divided by introductions submitted in range at least 48 hours before asOf.'
        ),
        awaitingWindow: intros.length - assessableIntros.length,
      },
      twoWayConversationsWithin72h: {
        ...ratio(
          twoWay,
          assessableApprovals.length,
          0.6,
          'Approvals in range where host and newcomer each sent a non-system message within 72 hours, divided by approvals in range at least 72 hours before asOf. Counted once per introduction.'
        ),
        awaitingWindow: approvals.length - assessableApprovals.length,
      },
      groupsConfirmingNextStep: {
        status: 'not_computable',
        value: null,
        target: 2,
        meetsTarget: null,
        reason:
          'There is no funnel event for a host and newcomer confirming an agreed date or next step. The PRD measures this through independent follow-up, so record it manually in the pilot report.',
      },
    },
    caveats,
  };
}

/**
 * Loads the funnel events the report needs and aggregates them. Follow-up
 * events (responses, reciprocal conversations) can land after `to`, so events
 * are read up to `asOf`; only allowlisted fields are selected.
 */
export async function loadFellowshipFunnelReport(range: ReportRange): Promise<FellowshipFunnelReport> {
  const rows = await FellowshipMetricEvent.find({
    occurredAt: { $gte: range.from, $lte: range.asOf },
  })
    .select('-_id event dedupeKey outcome responseHours occurredAt')
    .lean<ReportEvent[]>();
  return buildFellowshipFunnelReport(rows, range);
}

function percent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

function ratioLine(label: string, metric: RatioMetric): string {
  const value = metric.rate === null ? '—' : `${(metric.rate * 100).toFixed(1)}%`;
  const verdict =
    metric.status === 'insufficient_data' ? 'INSUFFICIENT DATA' : metric.meetsTarget ? 'MET' : 'NOT MET';
  const awaiting = metric.awaitingWindow ? `  (${metric.awaitingWindow} still inside window, excluded)` : '';
  return `${label.padEnd(36)}${`${metric.numerator} / ${metric.denominator}`.padEnd(12)}${value.padEnd(8)}target ≥${percent(metric.target).padEnd(6)}${verdict}${awaiting}`;
}

/** Plain-text summary for the CLI. Aggregate counts only. */
export function formatFellowshipFunnelReport(report: FellowshipFunnelReport): string {
  const { targets } = report;
  return [
    `Fellowship pilot funnel  ${report.range.from} → ${report.range.to}  (as of ${report.range.asOf})`,
    '',
    ratioLine('Matched searches', targets.matchedSearches),
    ratioLine('Introductions answered within 48h', targets.introductionsAnsweredWithin48h),
    ratioLine('Two-way conversations within 72h', targets.twoWayConversationsWithin72h),
    `${'Groups confirming a next step'.padEnd(36)}${'NOT COMPUTABLE'.padEnd(20)}target ≥${targets.groupsConfirmingNextStep.target}`,
    `  ${targets.groupsConfirmingNextStep.reason}`,
    '',
    'Caveats:',
    ...report.caveats.map((line) => `  - ${line}`),
  ].join('\n');
}
