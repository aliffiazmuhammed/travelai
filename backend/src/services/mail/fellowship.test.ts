import { test } from 'node:test';
import assert from 'node:assert/strict';
import EmailOutbox from '../../models/EmailOutbox.js';
import Trip from '../../models/Trip.js';
import User from '../../models/User.js';
import UserBlock from '../../models/UserBlock.js';
import TripJoinRequest from '../../models/TripJoinRequest.js';
import FellowshipMetricEvent from '../../models/FellowshipMetricEvent.js';
import {
  approveJoinRequest,
  declineJoinRequest,
  requestToJoin,
} from '../gallery/joinRequests.js';
import TripChatKey from '../../models/TripChatKey.js';
import { chatKeyWaitingCount, requestChatKeyShare } from '../collab/chatKeys.js';
import { env } from '../../config/env.js';
import { notifyIntroductionDecided, notifyIntroductionReceived } from './notify.js';
import { runEmailLifecycle, sendInvitationRenewalReminders } from './lifecycle.js';

/**
 * Fellowship email (issues #39 and #40).
 *
 * Hosts hear about new introductions and lapsing invitations; applicants hear
 * the host's answer. The tests pin who gets mail, when nothing is sent, and
 * that the introduction note never leaves the app. Models are stubbed and the
 * outbox write is captured in memory.
 */

const TRIP_ID = '64f000000000000000000a01';
const HOST_ID = '64f000000000000000000b01';
const APPLICANT_ID = '64f000000000000000000b02';
const REQUEST_ID = '64f000000000000000000c01';

function chain(result: any) {
  const builder: any = {
    select: () => builder,
    lean: async () => result,
  };
  return builder;
}

const originals = {
  tripFindById: Trip.findById,
  tripFind: Trip.find,
  userFindOne: User.findOne,
  blockExists: UserBlock.exists,
  outboxCreate: EmailOutbox.create,
  outboxFindOneAndUpdate: EmailOutbox.findOneAndUpdate,
  emailEnabled: env.EMAIL_ENABLED,
  resendKey: env.RESEND_API_KEY,
};

const created: any[] = [];
let trip: any;
let users: Record<string, any>;
let blocked: boolean;

function setMailOn(value: boolean) {
  (env as any).EMAIL_ENABLED = value;
  (env as any).RESEND_API_KEY = value ? 'test-key' : undefined;
}

function reset(mailOn = true) {
  created.length = 0;
  setMailOn(mailOn);
  blocked = false;
  trip = {
    _id: TRIP_ID,
    title: 'Slow walk through the Picos',
    recruitment: 'open',
    members: [{ userId: HOST_ID, role: 'owner' }],
  };
  users = {
    [HOST_ID]: { _id: HOST_ID, name: 'Hana Host', email: 'hana@example.com' },
    [APPLICANT_ID]: { _id: APPLICANT_ID, name: 'Ari Applicant', email: 'ari@example.com' },
  };
  (Trip as any).findById = () => chain(trip);
  (User as any).findOne = (filter: any) => chain(users[String(filter?._id)] ?? null);
  (UserBlock as any).exists = async () => (blocked ? { _id: 'block' } : null);
  (EmailOutbox as any).create = async (payload: any) => {
    created.push(payload);
    return payload;
  };
  (EmailOutbox as any).findOneAndUpdate = () => chain(null);
}

test.after(() => {
  (Trip as any).findById = originals.tripFindById;
  (Trip as any).find = originals.tripFind;
  (User as any).findOne = originals.userFindOne;
  (UserBlock as any).exists = originals.blockExists;
  (EmailOutbox as any).create = originals.outboxCreate;
  (EmailOutbox as any).findOneAndUpdate = originals.outboxFindOneAndUpdate;
  (env as any).EMAIL_ENABLED = originals.emailEnabled;
  (env as any).RESEND_API_KEY = originals.resendKey;
});

const introduction = {
  tripId: TRIP_ID,
  requestId: REQUEST_ID,
  hostId: HOST_ID,
  requesterId: APPLICANT_ID,
};

function everyText(row: any): string {
  return `${row.subject}\n${row.text}\n${row.html}`;
}

test('a new introduction queues one email to the host, without the note', async () => {
  reset();
  await notifyIntroductionReceived(introduction);

  assert.equal(created.length, 1);
  const [row] = created;
  assert.equal(row.kind, 'fellowship.introduction_received');
  assert.equal(row.recipient, 'hana@example.com');
  assert.equal(row.dedupeKey, `introduction:${REQUEST_ID}:received:hana@example.com`);
  assert.match(row.subject, /Slow walk through the Picos/);
  assert.match(row.text, /\/dashboard/);
  assert.doesNotMatch(everyText(row), /Spanish|long hikes/);
  assert.doesNotMatch(everyText(row), /Ari Applicant|ari@example\.com/);
});

test('nothing is written for a new introduction when email is off', async () => {
  reset(false);
  await notifyIntroductionReceived(introduction);
  assert.equal(created.length, 0);
});

test('paused or closed recruitment sends no introduction email', async () => {
  for (const recruitment of ['paused', 'closed']) {
    reset();
    trip.recruitment = recruitment;
    await notifyIntroductionReceived(introduction);
    assert.equal(created.length, 0, recruitment);
  }
});

test('a block between host and applicant sends no introduction email', async () => {
  reset();
  blocked = true;
  await notifyIntroductionReceived(introduction);
  assert.equal(created.length, 0);
});

test('an accepted introduction emails the applicant a link to the group chat', async () => {
  reset();
  await notifyIntroductionDecided({ ...introduction, decision: 'approved' });

  assert.equal(created.length, 1);
  const [row] = created;
  assert.equal(row.kind, 'fellowship.introduction_approved');
  assert.equal(row.recipient, 'ari@example.com');
  assert.equal(row.dedupeKey, `introduction:${REQUEST_ID}:approved:ari@example.com`);
  assert.match(row.subject, /Slow walk through the Picos/);
  assert.match(row.text, new RegExp(`/fellowships/${TRIP_ID}/chat`));
  assert.doesNotMatch(everyText(row), /Hana Host|hana@example\.com/);
});

test('a declined introduction emails the applicant without naming the host', async () => {
  reset();
  await notifyIntroductionDecided({ ...introduction, decision: 'declined' });

  assert.equal(created.length, 1);
  const [row] = created;
  assert.equal(row.kind, 'fellowship.introduction_declined');
  assert.equal(row.recipient, 'ari@example.com');
  assert.match(row.text, /\/fellowships(?!\/)/);
  assert.doesNotMatch(everyText(row), /Hana Host|hana@example\.com/);
});

test('decision emails are silent when email is off or the pair is blocked', async () => {
  reset(false);
  await notifyIntroductionDecided({ ...introduction, decision: 'approved' });
  assert.equal(created.length, 0);

  reset();
  blocked = true;
  await notifyIntroductionDecided({ ...introduction, decision: 'declined' });
  assert.equal(created.length, 0);
});

/* -------------------------------------------------------------------------- */
/*  Renewal reminders                                                         */
/* -------------------------------------------------------------------------- */

const NOW = new Date('2026-12-20T09:00:00.000Z');

function stubInvitations(rows: any[]) {
  const filters: any[] = [];
  (Trip as any).find = (filter: any) => {
    filters.push(filter);
    return chain(rows);
  };
  return filters;
}

const lapsing = {
  _id: TRIP_ID,
  title: 'Slow walk through the Picos',
  recruitment: 'open',
  members: [
    { userId: HOST_ID, role: 'owner' },
    { userId: APPLICANT_ID, role: 'commenter' },
  ],
  renewalReminderAt: new Date('2026-12-19T00:00:00.000Z'),
  invitationExpiresAt: new Date('2026-12-26T00:00:00.000Z'),
};

test('the host gets one reminder once the renewal date is reached', async () => {
  reset();
  const filters = stubInvitations([lapsing]);

  const queued = await sendInvitationRenewalReminders(NOW);

  assert.equal(queued, 1);
  const [row] = created;
  assert.equal(row.kind, 'fellowship.renewal_reminder');
  assert.equal(row.recipient, 'hana@example.com');
  assert.equal(row.dedupeKey, `fellowship-renewal:${TRIP_ID}:2026-12-19:hana@example.com`);
  assert.match(row.text, /26 Dec 2026/);
  assert.match(row.text, /\/dashboard/);
  assert.doesNotMatch(everyText(row), /Ari Applicant|ari@example\.com/);

  const [filter] = filters;
  assert.equal(filter.recruitment, 'open');
  assert.deepEqual(filter.renewalReminderAt, { $lte: NOW });
  assert.deepEqual(filter.invitationExpiresAt, { $gt: NOW });
});

test('the renewal reminder writes nothing when email is off', async () => {
  reset(false);
  stubInvitations([lapsing]);
  const off = await runEmailLifecycle(NOW);
  assert.equal(off.invitationReminders, 0);
  assert.equal(await sendInvitationRenewalReminders(NOW), 0);
  assert.equal(created.length, 0);
});

/* -------------------------------------------------------------------------- */
/*  Triggers in the introduction flow                                         */
/* -------------------------------------------------------------------------- */

function tick() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** A live fellowship invitation as `invitationForRequest` reads it. */
function stubLiveInvitation(t: any) {
  const recruitmentFlag = env.ENABLE_FELLOWSHIP_RECRUITMENT;
  (env as any).ENABLE_FELLOWSHIP_RECRUITMENT = true;
  t.after(() => {
    (env as any).ENABLE_FELLOWSHIP_RECRUITMENT = recruitmentFlag;
  });
  t.mock.method(Trip, 'findOne', () => chain(null));
  t.mock.method(Trip, 'aggregate', async () => [
    {
      _id: TRIP_ID,
      title: 'Slow walk through the Picos',
      fellowship: { destination: 'Picos de Europa', introduction: 'Easy days, early nights.', capacity: 4 },
      rev: 3,
      recruitmentRound: 3,
      members: [{ userId: HOST_ID, role: 'owner' }],
      occupancy: 1,
      handle: 'hana',
    },
  ]);
  t.mock.method(Trip, 'updateOne', async () => ({ modifiedCount: 1 }));
  t.mock.method(FellowshipMetricEvent, 'updateOne', async () => ({}));
  t.mock.method(User, 'find', () => chain([]));
}

function pendingIntroduction() {
  return {
    _id: REQUEST_ID,
    tripId: TRIP_ID,
    requesterId: APPLICANT_ID,
    source: 'fellowship',
    recruitmentRound: 3,
    message: 'I speak Spanish and love long hikes',
    status: 'pending',
    createdAt: new Date('2026-12-18T00:00:00.000Z'),
  };
}

function stubPendingRow(t: any) {
  const row: any = pendingIntroduction();
  t.mock.method(TripJoinRequest, 'findOne', async () => row);
  t.mock.method(TripJoinRequest, 'findOneAndUpdate', async (_filter: any, update: any) =>
    Object.assign(row, update?.$set ?? {})
  );
  t.mock.method(TripJoinRequest, 'updateOne', async () => ({ modifiedCount: 1 }));
  return row;
}

test('sending an introduction emails the host once, without the note', async (t) => {
  reset();
  stubLiveInvitation(t);
  t.mock.method(TripJoinRequest, 'create', async (doc: any) => ({
    _id: REQUEST_ID,
    createdAt: new Date(),
    ...doc,
  }));

  await requestToJoin(TRIP_ID, APPLICANT_ID, 'I speak Spanish and love long hikes');
  await tick();

  assert.equal(created.length, 1);
  assert.equal(created[0].kind, 'fellowship.introduction_received');
  assert.equal(created[0].recipient, 'hana@example.com');
  assert.doesNotMatch(everyText(created[0]), /Spanish|long hikes/);
});

test('accepting an introduction emails the applicant', async (t) => {
  reset();
  stubLiveInvitation(t);
  stubPendingRow(t);

  await approveJoinRequest({ _id: TRIP_ID, members: [{ userId: HOST_ID, role: 'owner' }] }, REQUEST_ID, HOST_ID);
  await tick();

  assert.equal(created.length, 1);
  assert.equal(created[0].kind, 'fellowship.introduction_approved');
  assert.equal(created[0].recipient, 'ari@example.com');
});

test('declining an introduction emails the applicant', async (t) => {
  reset();
  stubLiveInvitation(t);
  stubPendingRow(t);

  await declineJoinRequest({ _id: TRIP_ID, members: [{ userId: HOST_ID, role: 'owner' }] }, REQUEST_ID, HOST_ID);
  await tick();

  assert.equal(created.length, 1);
  assert.equal(created[0].kind, 'fellowship.introduction_declined');
  assert.equal(created[0].recipient, 'ari@example.com');
});

test('declining because of a block sends nothing', async (t) => {
  reset();
  blocked = true;
  stubLiveInvitation(t);
  stubPendingRow(t);

  await assert.rejects(
    approveJoinRequest({ _id: TRIP_ID, members: [{ userId: HOST_ID, role: 'owner' }] }, REQUEST_ID, HOST_ID),
    /blocked/
  );
  await tick();

  assert.equal(created.length, 0);
});

/* -------------------------------------------------------------------------- */
/*  Waiting for the group key (#40)                                           */
/* -------------------------------------------------------------------------- */

const groupTrip = {
  _id: TRIP_ID,
  title: 'Slow walk through the Picos',
  fellowship: { destination: 'Picos de Europa' },
  chatGeneration: 0,
  members: [
    { userId: HOST_ID, role: 'owner' },
    { userId: APPLICANT_ID, role: 'commenter' },
  ],
};

const WRAPPED = 'QS0xMjM0NTY3ODk=';

/** The host holds the key; the applicant has published a device key only. */
function stubKeys(t: any, envelopes: Record<string, string> = { 'host-pub': WRAPPED }) {
  t.mock.method(TripChatKey, 'findOne', () => ({
    sort: async () => ({ epoch: 2, generation: 0, envelopes: new Map(Object.entries(envelopes)) }),
  }));
  t.mock.method(User, 'find', () =>
    chain([
      { _id: HOST_ID, name: 'Hana Host', chatPubKey: 'host-pub' },
      { _id: APPLICANT_ID, name: 'Ari Applicant', chatPubKey: 'ari-pub' },
    ])
  );
}

test('a member waiting for the group key nudges the host by email', async (t) => {
  reset();
  stubKeys(t);

  const result = await requestChatKeyShare(groupTrip, APPLICANT_ID);
  await tick();

  assert.deepEqual(result, { waiting: true, hostEmailed: true });
  assert.equal(created.length, 1);
  const [row] = created;
  assert.equal(row.kind, 'fellowship.chat_key_waiting');
  assert.equal(row.recipient, 'hana@example.com');
  assert.equal(row.dedupeKey, `chat-key:${TRIP_ID}:2:${APPLICANT_ID}:hana@example.com`);
  assert.match(row.text, new RegExp(`/fellowships/${TRIP_ID}/chat`));
  assert.doesNotMatch(everyText(row), /Ari Applicant|ari@example\.com/);
});

test('a member who can already read the chat sends no nudge', async (t) => {
  reset();
  stubKeys(t, { 'host-pub': WRAPPED, 'ari-pub': WRAPPED });

  const result = await requestChatKeyShare(groupTrip, APPLICANT_ID);
  await tick();

  assert.deepEqual(result, { waiting: false, hostEmailed: false });
  assert.equal(created.length, 0);
});

test('the key nudge is silent when email is off or the pair is blocked', async (t) => {
  reset(false);
  stubKeys(t);
  assert.deepEqual(await requestChatKeyShare(groupTrip, APPLICANT_ID), { waiting: true, hostEmailed: false });
  await tick();
  assert.equal(created.length, 0);

  reset();
  blocked = true;
  assert.deepEqual(await requestChatKeyShare(groupTrip, APPLICANT_ID), { waiting: true, hostEmailed: false });
  await tick();
  assert.equal(created.length, 0);
});

test('the host sees how many members are waiting for the key', async (t) => {
  reset();
  stubKeys(t);
  assert.equal(await chatKeyWaitingCount(groupTrip, HOST_ID), 1);
});
