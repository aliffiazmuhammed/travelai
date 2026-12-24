import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildFellowshipFunnelReport,
  formatFellowshipFunnelReport,
  parseFellowshipReportRange,
  type ReportEvent,
} from './fellowshipMetricsReport.js';

const from = new Date('2026-12-01T00:00:00Z');
const to = new Date('2026-12-15T00:00:00Z');
const asOf = new Date('2026-12-20T00:00:00Z');
const at = (iso: string) => new Date(iso);

function search(id: string, outcome: 'matched' | 'empty', when = '2026-12-05T10:00:00Z'): ReportEvent {
  return { event: 'discovery_search', dedupeKey: `search:${id}`, outcome, occurredAt: at(when) };
}

test('matched searches divide matched by every recorded search in range, empty results included', () => {
  const report = buildFellowshipFunnelReport(
    [
      search('a', 'matched'),
      search('b', 'matched'),
      search('c', 'matched'),
      search('d', 'empty'),
      // Outside the range: ignored.
      search('e', 'empty', '2026-11-30T23:59:59Z'),
      search('f', 'empty', '2026-12-15T00:00:01Z'),
    ],
    { from, to, asOf }
  );

  const metric = report.targets.matchedSearches;
  assert.equal(metric.status, 'measured');
  assert.equal(metric.numerator, 3);
  assert.equal(metric.denominator, 4);
  assert.equal(metric.rate, 0.75);
  assert.equal(metric.target, 0.7);
  assert.equal(metric.meetsTarget, true);
});

function intro(id: string, when: string): ReportEvent {
  return { event: 'introduction_submitted', dedupeKey: `intro:${id}`, occurredAt: at(when) };
}

function response(
  id: string,
  outcome: 'approved' | 'declined',
  responseHours: number,
  when: string
): ReportEvent {
  return { event: 'host_response', dedupeKey: `resp:${id}`, outcome, responseHours, occurredAt: at(when) };
}

test('introductions answered within 48 hours divide by submissions old enough to assess', () => {
  const report = buildFellowshipFunnelReport(
    [
      // Answered in 5h and in exactly 48h: both count.
      intro('r1', '2026-12-02T10:00:00Z'),
      response('r1', 'approved', 5, '2026-12-02T15:00:00Z'),
      intro('r2', '2026-12-03T10:00:00Z'),
      response('r2', 'declined', 48, '2026-12-05T10:00:00Z'),
      // Answered late: in the denominator only.
      intro('r3', '2026-12-04T10:00:00Z'),
      response('r3', 'approved', 60, '2026-12-06T22:00:00Z'),
      // Never answered (or withdrawn): in the denominator only.
      intro('r4', '2026-12-05T10:00:00Z'),
      // Submitted outside the range: ignored even though answered in range.
      intro('r5', '2026-11-30T10:00:00Z'),
      response('r5', 'approved', 30, '2026-12-01T16:00:00Z'),
    ],
    { from, to, asOf }
  );

  const metric = report.targets.introductionsAnsweredWithin48h;
  assert.equal(metric.numerator, 2);
  assert.equal(metric.denominator, 4);
  assert.equal(metric.rate, 0.5);
  assert.equal(metric.target, 0.8);
  assert.equal(metric.meetsTarget, false);
});

test('introductions younger than 48 hours at report time are held out of the denominator', () => {
  const lateAsOf = new Date('2026-12-15T12:00:00Z');
  const report = buildFellowshipFunnelReport(
    [
      intro('old', '2026-12-10T10:00:00Z'),
      response('old', 'approved', 3, '2026-12-10T13:00:00Z'),
      // 26h old at asOf, even though already answered: not yet assessable.
      intro('young', '2026-12-14T10:00:00Z'),
      response('young', 'approved', 1, '2026-12-14T11:00:00Z'),
      intro('young-open', '2026-12-14T20:00:00Z'),
    ],
    { from, to, asOf: lateAsOf }
  );

  const metric = report.targets.introductionsAnsweredWithin48h;
  assert.equal(metric.numerator, 1);
  assert.equal(metric.denominator, 1);
  assert.equal(metric.awaitingWindow, 2);
  assert.equal(metric.meetsTarget, true);
});

function reciprocal(id: string, when: string): ReportEvent {
  return { event: 'reciprocal_conversation', dedupeKey: `recip:${id}`, occurredAt: at(when) };
}

test('two-way conversations divide reciprocal approvals by approvals aged at least 72 hours', () => {
  const report = buildFellowshipFunnelReport(
    [
      response('a1', 'approved', 2, '2026-12-02T10:00:00Z'),
      reciprocal('a1', '2026-12-03T10:00:00Z'),
      response('a2', 'approved', 2, '2026-12-03T10:00:00Z'),
      reciprocal('a2', '2026-12-04T10:00:00Z'),
      response('a3', 'approved', 2, '2026-12-04T10:00:00Z'),
      // Declines never enter the denominator.
      response('d1', 'declined', 2, '2026-12-04T10:00:00Z'),
      // Approved 24h before asOf: not yet assessable.
      response('a4', 'approved', 2, '2026-12-14T00:00:00Z'),
      // Approved before the range: ignored even though reciprocal in range.
      response('a5', 'approved', 2, '2026-11-29T10:00:00Z'),
      reciprocal('a5', '2026-12-01T10:00:00Z'),
    ],
    { from, to, asOf: new Date('2026-12-15T00:00:00Z') }
  );

  const metric = report.targets.twoWayConversationsWithin72h;
  assert.equal(metric.numerator, 2);
  assert.equal(metric.denominator, 3);
  assert.equal(metric.rate, 0.6667);
  assert.equal(metric.target, 0.6);
  assert.equal(metric.meetsTarget, true);
  assert.equal(metric.awaitingWindow, 1);
});

test('groups confirming a next step are reported as not computable from recorded events', () => {
  const report = buildFellowshipFunnelReport([], { from, to, asOf });
  const metric = report.targets.groupsConfirmingNextStep;
  assert.equal(metric.status, 'not_computable');
  assert.equal(metric.target, 2);
  assert.equal(metric.value, null);
  assert.match(metric.reason, /no .*event/i);
});

test('an empty range reports insufficient data rather than a zero rate', () => {
  const report = buildFellowshipFunnelReport([], { from, to, asOf });
  for (const key of ['matchedSearches', 'introductionsAnsweredWithin48h', 'twoWayConversationsWithin72h'] as const) {
    assert.equal(report.targets[key].status, 'insufficient_data', key);
    assert.equal(report.targets[key].rate, null, key);
    assert.equal(report.targets[key].meetsTarget, null, key);
  }
});

test('the report carries aggregate counts only and never echoes event identifiers', () => {
  const report = buildFellowshipFunnelReport(
    [
      search('uuid-secret-1', 'matched'),
      intro('64b0000000000000000000aa', '2026-12-02T10:00:00Z'),
      response('64b0000000000000000000aa', 'approved', 1, '2026-12-02T11:00:00Z'),
      reciprocal('64b0000000000000000000aa', '2026-12-02T12:00:00Z'),
    ],
    { from, to, asOf }
  );
  const json = JSON.stringify(report);
  assert.doesNotMatch(json, /uuid-secret|64b0000000000000000000aa|dedupeKey|tripId|userId/);
});

test('report range defaults to the last 30 days ending now', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const range = parseFellowshipReportRange({}, now);
  assert.equal(range.to.toISOString(), '2026-12-24T12:00:00.000Z');
  assert.equal(range.from.toISOString(), '2026-11-24T12:00:00.000Z');
  assert.equal(range.asOf.toISOString(), '2026-12-24T12:00:00.000Z');
});

test('report range accepts ISO dates and treats a bare end date as the whole day', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const range = parseFellowshipReportRange({ from: '2026-12-01', to: '2026-12-15' }, now);
  assert.equal(range.from.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(range.to.toISOString(), '2026-12-15T23:59:59.999Z');
});

test('report range rejects unparseable, reversed or future ranges', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  assert.throws(() => parseFellowshipReportRange({ from: 'yesterday' }, now), /date/i);
  assert.throws(() => parseFellowshipReportRange({ from: '2026-12-10', to: '2026-12-01' }, now), /before/i);
  assert.throws(() => parseFellowshipReportRange({ to: '2027-01-10' }, now), /future/i);
});

test('the report warns when the range starts before the 90-day retention horizon', () => {
  const report = buildFellowshipFunnelReport([], {
    from: new Date('2026-08-01T00:00:00Z'),
    to,
    asOf,
  });
  assert.ok(report.caveats.some((line) => /90 days/.test(line)));
  const recent = buildFellowshipFunnelReport([], { from, to, asOf });
  assert.ok(!recent.caveats.some((line) => /retention/i.test(line)));
});

test('the text summary shows each target with its counts, verdict and the manual fourth target', () => {
  const report = buildFellowshipFunnelReport(
    [search('a', 'matched'), search('b', 'empty'), search('c', 'matched'), search('d', 'matched')],
    { from, to, asOf }
  );
  const text = formatFellowshipFunnelReport(report);
  assert.match(text, /Matched searches\s+3 \/ 4\s+75\.0%\s+target ≥70%\s+MET/);
  assert.match(text, /Introductions answered within 48h\s+0 \/ 0\s+—\s+target ≥80%\s+INSUFFICIENT DATA/);
  assert.match(text, /Two-way conversations within 72h\s+0 \/ 0\s+—\s+target ≥60%\s+INSUFFICIENT DATA/);
  assert.match(text, /Groups confirming a next step\s+NOT COMPUTABLE\s+target ≥2/);
  assert.match(text, /2026-12-01T00:00:00\.000Z → 2026-12-15T00:00:00\.000Z/);
});

test('the admin query accepts only from and to, as strings', async () => {
  const { fellowshipMetricsQuerySchema } = await import('../schemas/platformFellowshipMetrics.schema.js');
  assert.deepEqual(fellowshipMetricsQuerySchema.parse({ from: ' 2026-12-01 ', to: '2026-12-31' }), {
    from: '2026-12-01',
    to: '2026-12-31',
  });
  assert.deepEqual(fellowshipMetricsQuerySchema.parse({}), {});
  assert.equal(fellowshipMetricsQuerySchema.safeParse({ from: ['2026-12-01', '2026-12-02'] }).success, false);
  assert.equal(fellowshipMetricsQuerySchema.safeParse({ userId: 'x' }).success, false);
});
