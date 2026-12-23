import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  activeTripDayIndex,
  assertTripCanCancel,
  assertTripMutableForDates,
  assertTripStatusTransition,
  hasDepartedOrEnded,
  reconcileDateSpanWithItinerary,
} from './tripLifecycle.js';
import { assertPlanCanRecruit } from '../invitations.js';
import { computeBalances, minimizeTransfers } from '../finance/settlement.js';

test('activeTripDayIndex handles missing dates, ongoing days, completion and UTC boundaries', () => {
  assert.equal(activeTripDayIndex(undefined, undefined, 3, new Date('2027-04-02T10:00:00Z')), null);
  assert.equal(activeTripDayIndex('2027-04-02', '2027-04-04', 3, new Date('2027-04-01T23:59:59Z')), null);
  assert.equal(activeTripDayIndex('2027-04-02', '2027-04-04', 3, new Date('2027-04-02T00:00:00Z')), 1);
  assert.equal(activeTripDayIndex('2027-04-02', '2027-04-04', 3, new Date('2027-04-03T18:30:00Z')), 2);
  assert.equal(activeTripDayIndex('2027-04-02', '2027-04-04', 3, new Date('2027-04-04T23:59:59Z')), 3);
  assert.equal(activeTripDayIndex('2027-04-02', '2027-04-04', 3, new Date('2027-04-05T00:00:00Z')), null);
});

test('hasDepartedOrEnded closes recruitment on departure, ongoing, completed, or cancellation', () => {
  assert.equal(hasDepartedOrEnded({ status: 'draft' }, new Date('2027-04-02T10:00:00Z')), false);
  assert.equal(hasDepartedOrEnded({ status: 'planned', startDate: '2027-04-03' }, new Date('2027-04-02T23:59:59Z')), false);
  assert.equal(hasDepartedOrEnded({ status: 'planned', startDate: '2027-04-02' }, new Date('2027-04-02T00:00:01Z')), true);
  assert.equal(hasDepartedOrEnded({ status: 'ongoing' }, new Date('2027-04-02T10:00:00Z')), true);
  assert.equal(hasDepartedOrEnded({ status: 'completed' }, new Date('2027-04-02T10:00:00Z')), true);
  assert.equal(hasDepartedOrEnded({ status: 'planned', cancelledAt: new Date() }, new Date('2027-04-02T10:00:00Z')), true);
});

test('cancelled trips cannot open recruitment', () => {
  assert.throws(() =>
    assertPlanCanRecruit(
      {
        workspace: 'personal',
        visibility: 'private',
        isPublic: false,
        shareId: null,
        status: 'planned',
        cancelledAt: new Date(),
        members: [{ userId: 'u1', role: 'owner' }],
      },
      3
    )
  );
});

test('a new member owes nothing automatically and historic debts survive completion', () => {
  const expenses = [
    {
      amountInBase: 2000,
      paidBy: 'host',
      splitMode: 'equal' as const,
      shares: [
        { participantId: 'host', amount: 1000 },
        { participantId: 'alice', amount: 1000 },
      ],
    },
  ];
  // New member 'bob' joins after expenses were recorded.
  const balances = computeBalances(expenses, [
    { id: 'host', name: 'Host' },
    { id: 'alice', name: 'Alice' },
    { id: 'bob', name: 'Bob' },
  ]);
  const bob = balances.find((b) => b.participantId === 'bob');
  const alice = balances.find((b) => b.participantId === 'alice');
  const host = balances.find((b) => b.participantId === 'host');
  assert.equal(bob?.paid, 0);
  assert.equal(bob?.share, 0);
  assert.equal(bob?.net, 0);
  assert.equal(alice?.net, -1000);
  assert.equal(host?.net, 1000);
  const transfers = minimizeTransfers(balances);
  assert.deepEqual(transfers, [{ from: 'alice', to: 'host', amount: 1000 }]);
});

test('status transitions enforce forward lifecycle and lock cancelled or completed groups', () => {
  assert.doesNotThrow(() => assertTripStatusTransition('draft', 'planned'));
  assert.doesNotThrow(() => assertTripStatusTransition('planned', 'ongoing'));
  assert.doesNotThrow(() => assertTripStatusTransition('ongoing', 'completed'));
  assert.doesNotThrow(() => assertTripStatusTransition('completed', 'completed'));

  assert.throws(() => assertTripStatusTransition('ongoing', 'draft'), /Cannot move/);
  assert.throws(() => assertTripStatusTransition('ongoing', 'planned'), /Cannot move/);
  assert.throws(() => assertTripStatusTransition('completed', 'planned'), /Cannot move/);
  assert.throws(() => assertTripStatusTransition('completed', 'ongoing'), /Cannot move/);
  assert.throws(
    () => assertTripStatusTransition('planned', 'ongoing', new Date()),
    /cancelled/
  );
});

test('cancelled and completed groups reject date mutations and invalid cancellations', () => {
  assert.doesNotThrow(() => assertTripMutableForDates({ status: 'draft' }));
  assert.doesNotThrow(() => assertTripMutableForDates({ status: 'planned' }));
  assert.throws(() => assertTripMutableForDates({ status: 'completed' }), /completed/);
  assert.throws(() => assertTripMutableForDates({ status: 'planned', cancelledAt: new Date() }), /cancelled/);

  assert.doesNotThrow(() => assertTripCanCancel({ status: 'planned' }));
  assert.throws(() => assertTripCanCancel({ status: 'completed' }), /Completed/);
  assert.throws(() => assertTripCanCancel({ status: 'planned', cancelledAt: new Date() }), /already cancelled/);
});

test('reconcileDateSpanWithItinerary detects matches, mismatches, and missing inputs', () => {
  assert.deepEqual(
    reconcileDateSpanWithItinerary('2027-04-02', '2027-04-04', 3),
    { dateSpanDays: 3, itineraryDays: 3, deltaDays: 0, status: 'matched' }
  );
  assert.deepEqual(
    reconcileDateSpanWithItinerary('2027-04-02', '2027-04-03', 4),
    { dateSpanDays: 2, itineraryDays: 4, deltaDays: -2, status: 'shorter_dates' }
  );
  assert.deepEqual(
    reconcileDateSpanWithItinerary('2027-04-02', '2027-04-06', 3),
    { dateSpanDays: 5, itineraryDays: 3, deltaDays: 2, status: 'longer_dates' }
  );
  assert.equal(reconcileDateSpanWithItinerary(undefined, undefined, 3).status, 'missing_dates');
  assert.equal(reconcileDateSpanWithItinerary('2027-04-02', '2027-04-04', 0).status, 'missing_itinerary');
});
