import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeTripDayIndex, hasDepartedOrEnded } from './tripLifecycle.js';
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
