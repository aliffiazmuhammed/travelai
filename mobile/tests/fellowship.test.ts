import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildFellowshipQuery,
  formatFellowshipBudget,
  formatFellowshipOccupancy,
  resolveJoinReceipt,
} from '../src/lib/fellowship.js';
import {
  buildFellowshipWebUrl,
  formatAgreedDateLabel,
  activeMobileTripDay,
} from '../src/lib/webHandoff.js';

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

test('buildFellowshipWebUrl creates clean credential-free links and rejects invalid ids', () => {
  const id = '64b000000000000000000201';
  assert.equal(
    buildFellowshipWebUrl('https://waytowalk.example/', id, 'plan'),
    `https://waytowalk.example/fellowships/${id}/plan`
  );
  assert.equal(
    buildFellowshipWebUrl('https://waytowalk.example', id, 'chat'),
    `https://waytowalk.example/fellowships/${id}/chat`
  );
  // No query strings, fragments, embedded credentials, or tokens are ever embedded.
  assert.doesNotMatch(buildFellowshipWebUrl('https://waytowalk.example', id, 'plan')!, /[?#]/);
  assert.equal(buildFellowshipWebUrl('https://waytowalk.example', '../admin?token=x', 'plan'), null);
  assert.equal(buildFellowshipWebUrl('javascript:alert(1)', id, 'plan'), null);
  assert.equal(buildFellowshipWebUrl('https://user:secret@waytowalk.example', id, 'plan'), null);
  assert.equal(buildFellowshipWebUrl('https://waytowalk.example?token=leak', id, 'chat'), null);
  assert.equal(buildFellowshipWebUrl('https://waytowalk.example#frag', id, 'chat'), null);
});

test('formatAgreedDateLabel distinguishes confirmed dates from undecided dates', () => {
  assert.equal(formatAgreedDateLabel({}), 'Travel dates still to decide');
  assert.equal(
    formatAgreedDateLabel({ startDate: '2027-04-02T00:00:00Z', endDate: '2027-04-04T00:00:00Z' }),
    'Planned dates: 2027-04-02 to 2027-04-04'
  );
  assert.equal(
    formatAgreedDateLabel({
      startDate: '2027-04-02T00:00:00Z',
      endDate: '2027-04-04T00:00:00Z',
      confirmedDatePolls: ['poll-1'],
    }),
    'Agreed dates: 2027-04-02 to 2027-04-04'
  );
});

test('activeMobileTripDay handles UTC boundaries and missing dates', () => {
  assert.equal(activeMobileTripDay(undefined, undefined, 3, new Date('2027-04-02T00:00:00Z')), null);
  assert.equal(activeMobileTripDay('2027-04-02', '2027-04-04', 3, new Date('2027-04-01T23:59:59Z')), null);
  assert.equal(activeMobileTripDay('2027-04-02', '2027-04-04', 3, new Date('2027-04-02T00:00:00Z')), 1);
  assert.equal(activeMobileTripDay('2027-04-02', '2027-04-04', 3, new Date('2027-04-04T12:00:00Z')), 3);
  assert.equal(activeMobileTripDay('2027-04-02', '2027-04-04', 3, new Date('2027-04-05T00:00:00Z')), null);
});
