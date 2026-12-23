import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildFellowshipQuery,
  formatFellowshipBudget,
  formatFellowshipOccupancy,
  resolveJoinReceipt,
} from '../src/lib/fellowship.js';

test('buildFellowshipQuery keeps currency paired with budget bounds and validates months', () => {
  assert.equal(buildFellowshipQuery({}), '');
  assert.equal(
    buildFellowshipQuery({
      q: 'Coorg',
      origin: 'Bengaluru',
      pace: 'relaxed',
      from: '2027-04',
      to: 'invalid',
      currency: 'INR',
      min: '2000',
      max: '6000',
      page: 2,
      limit: 12,
    }),
    '?q=Coorg&origin=Bengaluru&pace=relaxed&from=2027-04&currency=INR&min=2000&max=6000&page=2&limit=12'
  );
  // Currency without min/max is omitted to avoid invalid server queries.
  assert.equal(buildFellowshipQuery({ currency: 'INR' }), '');
});

test('formatFellowshipBudget and formatFellowshipOccupancy never fabricate free costs', () => {
  assert.equal(formatFellowshipBudget(undefined), 'Budget undecided');
  assert.equal(
    formatFellowshipBudget({ min: 4000, max: 6000, currency: 'INR' }),
    'INR 4,000–6,000 pp'
  );
  assert.equal(formatFellowshipOccupancy(2, 4), '2/4 · 2 spots open');
  assert.equal(formatFellowshipOccupancy(3, 4), '3/4 · 1 spot open');
  assert.equal(formatFellowshipOccupancy(4, 4), '4/4 · Full');
});

test('resolveJoinReceipt distinguishes recruitment closure from host decline', () => {
  assert.deepEqual(resolveJoinReceipt(null), { kind: 'none', label: '' });
  assert.deepEqual(resolveJoinReceipt({ status: 'pending' }), {
    kind: 'pending',
    label: 'Waiting for a reply',
  });
  assert.deepEqual(resolveJoinReceipt({ status: 'declined', recruitmentClosed: true }), {
    kind: 'closed',
    label: 'Recruitment closed',
  });
  assert.deepEqual(resolveJoinReceipt({ status: 'declined', recruitmentClosed: false }), {
    kind: 'declined',
    label: 'Declined',
  });
  assert.deepEqual(resolveJoinReceipt({ status: 'approved' }), {
    kind: 'approved',
    label: 'Accepted',
  });
  assert.deepEqual(resolveJoinReceipt({ status: 'withdrawn' }), {
    kind: 'withdrawn',
    label: 'Withdrawn',
  });
});
