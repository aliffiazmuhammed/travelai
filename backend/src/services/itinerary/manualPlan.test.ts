import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildManualTripDetails, manualPlanDigest, manualPlanSchema } from './manualPlan.js';

test('manualPlanSchema accepts a blank plan with undecided budget and no dates', () => {
  const parsed = manualPlanSchema.parse({
    baseRev: 2,
    mode: 'blank',
    title: 'Western Ghats weekend',
    days: [],
  });
  assert.equal(parsed.mode, 'blank');
  assert.equal(parsed.startDate, undefined);
  assert.equal(parsed.budgetPerPerson, undefined);

  const details = buildManualTripDetails({ trip_title: 'Old title', day_by_day_itinerary: [] }, parsed, 3, null);
  assert.equal(details.trip_title, 'Western Ghats weekend');
  assert.deepEqual(details.day_by_day_itinerary, []);
  assert.equal(details.duration_days, 0);
  assert.equal(details.budget_per_person, 0);
  assert.equal(details.budget_breakdown.total, 0);
  assert.equal(details.group_type, 'Group (3)');
  assert.equal(details.season, '');
});

test('manualPlanSchema accepts a drafted multi-day plan and rejects invalid date windows', () => {
  const parsed = manualPlanSchema.parse({
    baseRev: 4,
    mode: 'draft',
    title: 'Coorg slow weekend',
    startDate: '2027-02-12',
    endDate: '2027-02-14',
    budgetPerPerson: 6000,
    pace: 'relaxed',
    days: [
      { title: 'Arrival & coffee estate', activities: ['Check in', { title: 'Evening walk', time: '17:00' }] },
      { title: 'Ridge trail', activities: ['Easy hike'] },
    ],
  });
  const details = buildManualTripDetails({}, parsed, 2, parsed.startDate);
  assert.equal(details.duration_days, 2);
  assert.equal(details.budget_per_person, 6000);
  assert.equal(details.budget_breakdown.total, 12000);
  assert.equal(details.season, 'Winter');
  assert.equal(details.day_by_day_itinerary[0].day, 1);
  assert.equal(details.day_by_day_itinerary[0].activities[0].title, 'Check in');
  assert.equal(details.day_by_day_itinerary[0].activities[1].time, '17:00');
  assert.equal(details.day_by_day_itinerary[1].day, 2);

  // Reject partial date range, reversed range, invalid calendar date and >30 days
  for (const invalid of [
    { startDate: '2027-02-12' },
    { startDate: '2027-02-14', endDate: '2027-02-12' },
    { startDate: '2027-02-30', endDate: '2027-03-01' },
    { startDate: '2027-01-01', endDate: '2027-02-15' },
  ]) {
    assert.equal(
      manualPlanSchema.safeParse({ baseRev: 1, mode: 'blank', title: 'Bad', days: [], ...invalid }).success,
      false
    );
  }
});

test('manualPlanDigest ignores attemptId and baseRev so retries produce the same digest', () => {
  const first = manualPlanSchema.parse({
    baseRev: 2,
    attemptId: '11111111-1111-4111-8111-111111111111',
    mode: 'blank',
    title: 'Shared plan',
    budgetPerPerson: 4500,
    days: [],
  });
  const retry = manualPlanSchema.parse({
    baseRev: 2,
    attemptId: '22222222-2222-4222-8222-222222222222',
    mode: 'blank',
    title: 'Shared plan',
    budgetPerPerson: 4500,
    days: [],
  });
  const changed = manualPlanSchema.parse({
    baseRev: 2,
    mode: 'blank',
    title: 'Different title',
    budgetPerPerson: 4500,
    days: [],
  });
  assert.equal(manualPlanDigest(first), manualPlanDigest(retry));
  assert.notEqual(manualPlanDigest(first), manualPlanDigest(changed));
});
