import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  keepLinkedTravellers,
  markTravellerDeparted,
  mergeMemberTravellers,
  planMemberTraveller,
  splitTravellerIds,
} from './travellers.js';
import { settleUp } from './settlement.js';

const SAM = '64b0000000000000000000c3';

test('an accepted member with no ledger row is added, linked to their account', () => {
  const plan = planMemberTraveller([{ _id: 'p1', name: 'Host', isMe: true }], SAM, 'Sam');

  assert.deepEqual(plan, { kind: 'add', row: { name: 'Sam', userId: SAM } });
});

test('a name the host already typed is linked instead of duplicated', () => {
  const plan = planMemberTraveller(
    [{ _id: 'p1', name: 'Host', isMe: true }, { _id: 'p2', name: '  sam ' }],
    SAM,
    'Sam'
  );

  assert.deepEqual(plan, { kind: 'link', participantId: 'p2' });
});

test('a returning member gets their old row back, not a second one', () => {
  const plan = planMemberTraveller(
    [{ _id: 'p2', name: 'Sam', userId: SAM, departedAt: new Date('2026-01-01') }],
    SAM,
    'Sam'
  );

  assert.deepEqual(plan, { kind: 'rejoin', participantId: 'p2' });
});

test('a member already on the ledger needs nothing', () => {
  const plan = planMemberTraveller([{ _id: 'p2', name: 'Samuel', userId: SAM }], SAM, 'Sam');

  assert.deepEqual(plan, { kind: 'none' });
});

test('a same-named row that belongs to someone else, or has departed, is not taken over', () => {
  const plan = planMemberTraveller(
    [
      { _id: 'p2', name: 'Sam', userId: '64b0000000000000000000d4' },
      { _id: 'p3', name: 'Sam', departedAt: new Date('2026-01-01') },
    ],
    SAM,
    'Sam'
  );

  assert.deepEqual(plan, { kind: 'add', row: { name: 'Sam', userId: SAM } });
});

test('a blank or very long label still yields a valid ledger name', () => {
  const blank = planMemberTraveller([], SAM, '   ');
  assert.deepEqual(blank, { kind: 'add', row: { name: 'Traveller', userId: SAM } });

  const long = planMemberTraveller([], SAM, 'x'.repeat(80));
  assert.equal(long.kind === 'add' && long.row.name.length, 60);
});

const ledger = [
  { _id: 'a', name: 'Host', isMe: true },
  { _id: 'b', name: 'Sam', userId: SAM, departedAt: new Date('2026-02-01') },
  { _id: 'c', name: 'Priya' },
];

test('a new equal split only includes travellers still on the trip', () => {
  assert.deepEqual(splitTravellerIds(ledger), ['a', 'c']);
});

test('re-splitting a past expense keeps a departed traveller who shared it', () => {
  const previous = [
    { participantId: 'a', amount: 50 },
    { participantId: 'b', amount: 50 },
  ];
  assert.deepEqual(splitTravellerIds(ledger, previous), ['a', 'b', 'c']);
});

test('leaving marks the member departed and keeps their row and balance', () => {
  const rows: any[] = [
    { _id: 'a', name: 'Host', isMe: true },
    { _id: 'b', name: 'Sam', userId: SAM },
  ];
  const when = new Date('2026-03-01T10:00:00.000Z');

  assert.equal(markTravellerDeparted(rows, SAM, when), true);
  assert.equal(rows.length, 2);
  assert.equal(String(rows[1].userId), SAM, 'still linked, so a return reuses the row');
  assert.equal(rows[1].departedAt, when);
  assert.equal(markTravellerDeparted(rows, SAM, new Date()), false, 'idempotent');
  assert.equal(rows[1].departedAt, when);

  // Sam paid 90 for a dinner shared three ways before leaving.
  const { balances, transfers } = settleUp(
    [
      {
        amountInBase: 90,
        paidBy: 'b',
        splitMode: 'equal',
        shares: [
          { participantId: 'a', amount: 30 },
          { participantId: 'b', amount: 30 },
          { participantId: 'c', amount: 30 },
        ],
      },
    ],
    [...rows, { _id: 'c', name: 'Priya' }].map((row) => ({ id: row._id, name: row.name }))
  );
  assert.equal(balances.find((b) => b.participantId === 'b')?.net, 60);
  assert.deepEqual(
    transfers.map((t) => [t.from, t.to, t.amount]).sort(),
    [['a', 'b', 30], ['c', 'b', 30]]
  );
});

test('the backfill puts every current member on the ledger exactly once', () => {
  const HOST = '64b0000000000000000000a1';
  const PRIYA = '64b0000000000000000000e5';
  const GONE = '64b0000000000000000000f6';
  const rows: any[] = [
    { _id: 'a', name: 'Host', isMe: true },
    { _id: 'b', name: 'priya' },
    { _id: 'g', name: 'Gone', userId: GONE },
  ];
  let next = 0;
  const when = new Date('2026-03-01T10:00:00.000Z');
  const members = [
    { userId: HOST, label: 'Aisha', role: 'owner' },
    { userId: PRIYA, label: 'Priya' },
    { userId: SAM, label: 'Sam' },
  ];

  const changed = mergeMemberTravellers(rows, members, { makeId: () => `new${++next}`, when });

  assert.equal(changed, true);
  assert.deepEqual(
    rows.map((row) => [row._id, row.name, row.userId && String(row.userId), Boolean(row.departedAt)]),
    [
      ['a', 'Host', HOST, false],
      ['b', 'priya', PRIYA, false],
      ['g', 'Gone', GONE, true],
      ['new1', 'Sam', SAM, false],
    ]
  );
  assert.equal(
    mergeMemberTravellers(rows, members, { makeId: () => 'never', when }),
    false,
    'running it again changes nothing'
  );
});

test('saving the traveller list cannot drop a member or a departed traveller', () => {
  const existing = [
    { _id: 'a', name: 'Host', isMe: true },
    { _id: 'b', name: 'Sam', userId: SAM, departedAt: new Date('2026-02-01') },
    { _id: 'c', name: 'Priya', userId: '64b0000000000000000000e5' },
    { _id: 'd', name: 'Typed friend' },
  ];
  // The client re-sent only the host and renamed nobody else.
  const kept = keepLinkedTravellers(existing, [{ _id: 'a', name: 'Host', isMe: true }]);

  assert.deepEqual(
    kept.map((row) => row._id),
    ['a', 'b', 'c'],
    'a typed name can still be removed; account-linked rows stay'
  );
  assert.ok(kept[1].departedAt, 'departure survives the save');
});

test('the host claims the unlinked "you" row even when its name differs from their account', () => {
  const HOST = '64b0000000000000000000a1';
  const rows = [{ _id: 'a', name: 'Me', isMe: true }, { _id: 'c', name: 'Priya' }];

  assert.deepEqual(planMemberTraveller(rows, HOST, 'Aisha', { claimIsMe: true }), {
    kind: 'link',
    participantId: 'a',
  });
  assert.deepEqual(planMemberTraveller(rows, SAM, 'Sam'), {
    kind: 'add',
    row: { name: 'Sam', userId: SAM },
  }, 'other members never take the "you" row');
});
