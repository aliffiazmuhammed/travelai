import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmptyResultAlternatives,
  FELLOWSHIP_RANKING_WEIGHTS,
  rankEligibleFellowships,
  scoreFellowshipCompatibility,
} from './fellowshipRanking.js';

test('trial compatibility weights sum to 100%', () => {
  const sum = Object.values(FELLOWSHIP_RANKING_WEIGHTS).reduce((acc, w) => acc + w, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test('stronger matches rank above newer weak matches with stable pagination', () => {
  const prefs = {
    from: '2027-03',
    to: '2027-04',
    currency: 'INR',
    min: 10000,
    max: 25000,
    interests: ['trekking', 'photography'],
    origin: 'Bengaluru',
    pace: 'moderate',
  };

  const candidates = [
    {
      id: 'weak-newest',
      month: '2027-11',
      budget: { min: 60000, max: 90000, currency: 'INR' },
      interests: ['nightlife'],
      origin: 'Delhi',
      pace: 'fast',
      responsivenessScore: 0.2,
      createdAt: '2027-01-10T00:00:00.000Z',
    },
    {
      id: 'strong-older',
      month: '2027-03',
      budget: { min: 15000, max: 22000, currency: 'INR' },
      interests: ['trekking', 'photography'],
      origin: 'Bengaluru',
      pace: 'moderate',
      responsivenessScore: 0.9,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'partial-mid',
      month: null, // flexible dates
      budget: { min: 18000, max: 30000, currency: 'USD' }, // incomparable currency -> unknown
      interests: ['trekking'],
      origin: 'Bengaluru',
      pace: null, // unknown
      responsivenessScore: null, // unknown
      createdAt: '2026-12-15T00:00:00.000Z',
    },
  ];

  const page1 = rankEligibleFellowships(candidates, prefs, 1, 2);
  assert.deepEqual(
    page1.items.map((item) => item.id),
    ['strong-older', 'partial-mid']
  );
  assert.equal(page1.hasMore, true);
  assert.equal(page1.total, 3);

  const page2 = rankEligibleFellowships(candidates, prefs, 2, 2);
  assert.deepEqual(
    page2.items.map((item) => item.id),
    ['weak-newest']
  );
  assert.equal(page2.hasMore, false);
});

test('unknowns are scored separately from conflicts and incomparable currencies stay unknown', () => {
  const result = scoreFellowshipCompatibility(
    {
      id: 'unknown-heavy',
      month: null,
      budget: { min: 100, max: 200, currency: 'USD' },
      interests: null,
      origin: null,
      pace: null,
      responsivenessScore: null,
    },
    {
      from: '2027-03',
      to: '2027-04',
      currency: 'INR',
      min: 10000,
      max: 20000,
      interests: ['hiking'],
      origin: 'Kochi',
      pace: 'slow',
    }
  );

  assert.equal(result.breakdown.dateOverlap, 'flexible');
  assert.equal(result.breakdown.budget, 'unknown');
  assert.equal(result.unknowns.includes('budget'), true);
  assert.equal(result.conflicts.length, 0);
  assert.ok(result.score > 40);
  assert.ok(result.reasons.includes('Flexible dates'));
});

test('empty result alternatives suggest relaxing active filters', () => {
  const alts = buildEmptyResultAlternatives({
    q: 'Zanskar',
    from: '2027-05',
    origin: 'Chennai',
    pace: 'slow',
    currency: 'INR',
  });
  assert.ok(alts.length >= 4);
  assert.ok(alts.some((line) => /date/i.test(line)));
  assert.ok(alts.some((line) => /budget/i.test(line)));
});
