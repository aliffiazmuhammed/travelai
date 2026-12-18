import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import mongoose from 'mongoose';
import { protectPersonal } from '../src/middleware/auth.middleware.js';
import { publishChatKey } from '../src/controllers/auth.controller.js';
import { validate } from '../src/middleware/validate.middleware.js';
import { publishChatKeySchema } from '../src/schemas/chatKey.schema.js';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import TripInvite from '../src/models/TripInvite.js';
import { hashToken, redeemInvite } from '../src/services/collab/invites.js';
import { approveJoinRequest, getJoinRequestState } from '../src/services/gallery/joinRequests.js';
import TripJoinRequest from '../src/models/TripJoinRequest.js';
import { errorHandler } from '../src/middleware/error.middleware.js';
import { verifyCsrf } from '../src/middleware/csrf.middleware.js';
import { setTripPublication } from '../src/services/gallery/publish.js';
import reportsRouter from '../src/routes/reports.routes.js';
import blocksRouter from '../src/routes/blocks.routes.js';
import { listReportedContent } from '../src/services/platform/moderation.js';
import TripReport from '../src/models/TripReport.js';
import itineraryRouter from '../src/routes/itinerary.routes.js';
import fellowshipRouter from '../src/routes/fellowships.routes.js';
import { env } from '../src/config/env.js';
import { randomUUID } from 'node:crypto';
import { signRealmToken } from '../src/services/auth/realm.js';
import { findPublicSharedTrip } from '../src/services/collab/publicTrip.js';
import { cloneGalleryTrip } from '../src/services/gallery/clone.js';
import { listGalleryTrips, loadGalleryTrip } from '../src/services/gallery/explore.js';
import { loadTravelerProfile } from '../src/services/gallery/traveler.js';
import { baseline } from './fellowshipFixtures.js';

// Never use the app's configured database. Verify the server owns our temporary
// directory before registering Mongoose models or allowing fixture writes.
async function isolatedMongo(t: TestContext) {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((done) => probe.close(() => done()));
  const dir = await mkdtemp(join(tmpdir(), 'waytowalk-journey-'));
  const child = spawn('mongod', [
    '--bind_ip', '127.0.0.1', '--port', String(port), '--dbpath', dir,
    '--wiredTigerCacheSizeGB', '0.25', '--logpath', join(dir, 'mongod.log'),
  ], { windowsHide: true, stdio: 'ignore' });
  const closed = new Promise<void>((done) => child.once('close', () => done()));
  t.after(async () => {
    await mongoose.disconnect();
    if (child.pid && child.exitCode === null) child.kill();
    await closed;
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  await once(child, 'spawn');
  const uri = `mongodb://127.0.0.1:${port}/fellowship_journey?directConnection=true`;
  const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 60000 });
  try {
    const options = await client.db('admin').command({ getCmdLineOpts: 1 });
    assert.equal(resolve(options.parsed.storage.dbPath), resolve(dir));
    mongoose.connection.setClient(client);
  } catch (error) {
    await client.close();
    const log = await readFile(join(dir, 'mongod.log'), 'utf8').catch(() => '');
    t.diagnostic(log.slice(-1200));
    throw error;
  }
  await TripJoinRequest.init();
  await TripReport.init();
}

test('a private idea becomes a two-person discussion without publishing a trip', async (t) => {
  await isolatedMongo(t);
  const { host, applicant, outsider, agency } = baseline();
  const identities = { host, applicant, outsider };
  for (const [name, _id] of Object.entries(identities)) {
    await User.collection.insertOne({
      _id, name, email: name + '@example.test', accountType: 'personal',
      status: 'active', tokenVersion: 0, profile: { handle: 'trail_' + name },
    });
  }
  const originalFlag = env.ENABLE_FELLOWSHIP_CREATION;
  t.after(() => { env.ENABLE_FELLOWSHIP_CREATION = originalFlag; });
  const app = express();
  app.use(express.json(), cookieParser(), verifyCsrf);
  app.put('/api/auth/chat-key', protectPersonal, validate(publishChatKeySchema), publishChatKey);
  app.use('/api/fellowships', fellowshipRouter);
  app.use('/api/itinerary', itineraryRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/blocks', blocksRouter);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((done) => server.close(() => done())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/itinerary`;
  const endpoint = new URL('/api/fellowships', base).href;
  const personal = (userId: string) => signRealmToken({ userId, realm: 'personal', tokenVersion: 0 });
  const ownerToken = personal(String(host));
  const agencyToken = signRealmToken({ userId: String(agency.userId), realm: 'agency',
    agencyId: String(agency.agencyId), tokenVersion: 0 });
  async function save(input: object, token = ownerToken, tripId?: string) {
    return fetch(tripId ? endpoint + '/' + tripId : endpoint, {
      method: tripId ? 'PATCH' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    });
  }
  const idea = { title: 'Open weekend', introduction: 'Easy walks and coffee', destination: 'Coorg', capacity: 4 };
  const creation = { attempt: randomUUID(), idea };
  env.ENABLE_FELLOWSHIP_CREATION = false;
  assert.equal((await save(creation)).status, 404);
  env.ENABLE_FELLOWSHIP_CREATION = true;
  assert.equal((await save(creation, agencyToken)).status, 401);
  for (const invalid of [{ capacity: 1 }, { capacity: 9 }, { capacity: 2.5 }, { visibility: 'public' },
    { month: '2027-13' }, { budget: { min: 9, max: 1, currency: 'INR' } }]) {
    assert.equal((await save({ ...creation, idea: { ...idea, ...invalid } })).status, 400);
  }
  assert.equal(await Trip.countDocuments(), 0);
  const [first, retry] = await Promise.all([save(creation), save(creation)]);
  assert.equal(first.status, 200);
  assert.equal(retry.status, 200);
  const created = await first.json() as { id: string; rev: number };
  assert.deepEqual(await retry.json(), created);
  const id = created.id;
  const initial = await Trip.findById(id).orFail();
  assert.equal(initial.fellowship?.month, undefined);
  assert.equal(initial.fellowship?.budget, undefined);
  const edit = { baseRev: created.rev, idea: { ...idea, origin: 'Bengaluru', month: (new Date().getUTCFullYear() + 1) + '-06',
    budget: { min: 2000, max: 4500, currency: 'INR' } } };
  assert.equal((await save(edit, personal(String(outsider)), id)).status, 404);
  const updated = await save(edit, ownerToken, id);
  assert.equal(updated.status, 200);
  assert.deepEqual(await updated.json(), { id, rev: created.rev + 1 });
  assert.deepEqual(await (await save(edit, ownerToken, id)).json(), { id, rev: created.rev + 1 });
  assert.equal((await save({ ...edit, idea }, ownerToken, id)).status, 409);
  assert.equal((await save(creation)).status, 409);
  async function call(who: keyof typeof identities, path: string, status: number, body?: object) {
    const token = signRealmToken({ userId: String(identities[who]), realm: 'personal', tokenVersion: 0 });
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json() as any;
    assert.equal(response.status, status, `${who} ${path}: ${response.status} ${JSON.stringify(data)}`);
    return data;
  }

  const detail = '/' + id + '?ideas=1';
  const discussion = '/' + id + '/comments?ideas=1';
  const assertPrivate = async (open = false) => {
    assert.equal(await findPublicSharedTrip(id), null);
    assert.equal((await listGalleryTrips()).total, 0);
    assert.equal((await listGalleryTrips({ when: 'past' })).total, 0);
    assert.deepEqual((await loadTravelerProfile('trail_host')).trips, []);
    await assert.rejects(loadGalleryTrip(id), { statusCode: 404 });
    await assert.rejects(cloneGalleryTrip(id, String(outsider)), { statusCode: 404 });
    if (!open) {
      await call('outsider', '/' + id + '/join-request', 404);
      await call('outsider', '/' + id + '/join-request', 404, {});
    }
    await call('outsider', detail, 404);
    await call('outsider', discussion, 404);
    await call('outsider', discussion, 404, { body: 'Uninvited' });
    await call('outsider', '/' + id + '/comments/read-state?ideas=1', 404);
    assert.deepEqual(await call('outsider', '?ideas=1', 200), []);
    assert.deepEqual(await call('host', '', 200), []);
  };
  await assertPrivate();
  const previousRecruitment = env.ENABLE_FELLOWSHIP_RECRUITMENT;
  t.after(() => { env.ENABLE_FELLOWSHIP_RECRUITMENT = previousRecruitment; });
  const publicUrl = endpoint + '/' + id;
  const toggle = (open: boolean, baseRev: number, token = ownerToken) =>
    fetch(publicUrl + '/recruitment', { method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ open, baseRev }) });
  const rev = created.rev + 1;
  env.ENABLE_FELLOWSHIP_RECRUITMENT = false;
  assert.equal((await toggle(true, rev)).status, 404);
  env.ENABLE_FELLOWSHIP_RECRUITMENT = true;
  assert.equal((await fetch(publicUrl)).status, 404);
  assert.equal((await toggle(true, rev, agencyToken)).status, 401);
  assert.equal((await toggle(true, rev, personal(String(outsider)))).status, 404);
  assert.equal((await toggle(true, rev - 1)).status, 409);
  await User.collection.updateOne({ _id: host }, { $unset: { 'profile.handle': 1 } });
  assert.equal((await toggle(true, rev)).status, 400);
  await User.collection.updateOne({ _id: host }, { $set: { 'profile.handle': 'trail_host' } });
  const key = { _id: new mongoose.Types.ObjectId(id) };
  await Trip.collection.updateOne(key, { $set: { visibility: 'public' } });
  assert.equal((await toggle(true, rev)).status, 409);
  await Trip.collection.updateOne(key, { $set: { visibility: 'private' } });
  assert.equal((await toggle(true, rev)).status, 200);
  await assert.rejects(setTripPublication(String(host), { tripId: id, published: true }), { statusCode: 409 });
  await assertPrivate(true);
  const guest = await fetch(publicUrl);
  assert.equal(guest.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await guest.json(), { ...edit.idea, handle: 'trail_host', occupancy: 1 });
  const browse = async (query = '') => {
    const response = await fetch(endpoint + query);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json() as Promise<{ items: { id: string }[]; hasMore: boolean }>;
  };
  const empty = { items: [], hasMore: false };
  assert.deepEqual(await browse('?q=OoR'), { items: [{
    id, title: idea.title, destination: 'Coorg', month: (new Date().getUTCFullYear() + 1) + '-06', capacity: 4,
    introduction: idea.introduction, handle: 'trail_host', occupancy: 1,
  }], hasMore: false });
  assert.deepEqual(await browse('?q=.*'), empty);
  assert.equal((await fetch(endpoint + '?page=0')).status, 400);
  assert.equal((await fetch(endpoint + '?limit=25')).status, 400);
  const source = await Trip.collection.findOne(key);
  assert.ok(source);
  const fixtures = [
    { workspace: 'agency' }, { agencyId: agency.agencyId }, { isDeleted: true },
    { 'fellowship': { ...source.fellowship, capacity: 1 } },
    { members: [...source.members, { userId: outsider, role: 'viewer' }], fellowship: { ...source.fellowship, capacity: 2 } },
    { title: 'Second invitation' },
  ].map(fields => ({ ...source, ...fields, _id: new mongoose.Types.ObjectId(), createdAt: new Date(Date.now() + 10000) }));
  await Trip.collection.insertMany(fixtures);
  const firstPage = await browse('?limit=1');
  assert.equal(firstPage.hasMore, true);
  assert.deepEqual(firstPage.items.map(item => item.id), [String(fixtures.at(-1)!._id)]);
  assert.deepEqual(await browse('?page=2&limit=1'), await browse('?q=Coorg&page=2&limit=1'));
  assert.deepEqual((await browse('?page=2&limit=1')).items.map(item => item.id), [id]);
  assert.deepEqual(await browse('?page=3&limit=1'), empty);
  await Trip.collection.deleteMany({ _id: { $in: fixtures.map(row => row._id) } });
  await User.collection.updateOne({ _id: host }, { $set: { status: 'disabled' } });
  assert.deepEqual(await browse(), empty);
  assert.equal((await fetch(publicUrl)).status, 404);
  await User.collection.updateOne({ _id: host }, { $set: { status: 'active' } });
  assert.equal((await save({ baseRev: rev + 1, idea }, ownerToken, id)).status, 409);
  assert.equal((await toggle(false, rev)).status, 409);
  await Trip.collection.updateOne(key, { $set: { 'moderation.hiddenAt': new Date() } });
  assert.equal((await fetch(publicUrl)).status, 404);
  assert.deepEqual(await browse(), empty);
  await Trip.collection.updateOne(key, { $unset: { moderation: 1 } });
  env.ENABLE_FELLOWSHIP_RECRUITMENT = false;
  assert.equal((await fetch(publicUrl)).status, 404);
  assert.equal((await fetch(endpoint)).status, 404);
  assert.equal((await toggle(false, rev + 1)).status, 200);
  env.ENABLE_FELLOWSHIP_RECRUITMENT = true;
  assert.equal((await fetch(publicUrl)).status, 404);
  assert.deepEqual(await browse(), empty);
  const ownerView = await call('host', detail, 200);
  assert.equal(ownerView.fellowship.origin, 'Bengaluru');
  assert.deepEqual(ownerView.fellowship.budget, edit.idea.budget);
  assert.equal(ownerView.role, 'owner');
  const path = '/' + id + '/join-request';
  const queue = path + 's?ideas=1';
  const introduction = { message: 'Free on Saturday', role: 'owner', source: 'gallery' };
  await call('applicant', path, 404, introduction);
  assert.equal((await toggle(true, rev + 2)).status, 200);
  await call('outsider', path, 400, { message: '   ' });
  const send = () => fetch(base + path, {
    method: 'POST', headers: { authorization: 'Bearer ' + personal(String(applicant)), 'content-type': 'application/json' },
    body: JSON.stringify(introduction),
  });
  const pair = await Promise.all([send(), send()]);
  assert.deepEqual(pair.map(r => r.status).sort(), [201, 409]);
  const receipt = (await call('applicant', path, 200)).request;
  assert.equal(receipt.message, introduction.message);
  assert.equal(receipt.status, 'pending');
  assert.equal(await TripJoinRequest.countDocuments({ source: 'fellowship', status: 'pending' }), 1);
  assert.equal((await call('outsider', path, 200)).request, null);
  assert.equal((await call('host', queue, 200)).requests[0].message, introduction.message);
  await call('outsider', queue, 404);
  await call('applicant', queue, 404);
  await call('applicant', discussion, 404);
  assert.equal((await toggle(false, rev + 3)).status, 200);
  assert.equal((await call('applicant', path, 200)).request._id, receipt._id);
  const withdraw = (user: string) => fetch(base + path, { method: 'DELETE', headers: { authorization: 'Bearer ' + personal(user) } });
  assert.equal((await withdraw(String(outsider))).status, 404);
  assert.equal((await withdraw(String(applicant))).status, 200);
  assert.equal((await call('applicant', path, 200)).request.status, 'withdrawn');
  assert.equal((await toggle(true, rev + 4)).status, 200);
  await call('host', path + 's/' + receipt._id + '/approve?ideas=1', 404, {});
  await call('applicant', discussion, 404);
  const pending = (await call('applicant', path, 201, introduction)).request;
  const approve = '/' + id + '/join-requests/' + pending._id + '/approve?ideas=1';
  await call('applicant', discussion, 404);
  await call('applicant', approve, 404, {});
  await call('outsider', approve, 404, {});
  const keys = '/' + id + '/chat/keys?ideas=1';
  const events = '/' + id + '/events?ideas=1';
  for (const who of ['applicant', 'outsider'] as const) {
    await call(who, keys, 404);
    await call(who, events, 404);
    await call(who, '/' + id + '/events/heartbeat?ideas=1', 404, {});
  }
  const result = await call('host', approve, 200, {});
  assert.equal(result.request.status, 'approved');
  assert.equal((await call('applicant', detail, 200)).role, 'commenter');
  await call('applicant', approve, 403, {});
  await call('host', approve, 404, {});
  await call('applicant', '/' + id + '/comments', 404);
  await call('applicant', '/' + id + '/comments/read-state?ideas=1', 200);
  await call('outsider', keys, 404);
  await call('outsider', events, 404);
  await call('outsider', '/' + id + '/chat/envelopes?ideas=1', 404, {});
  for (const who of ['host', 'applicant'] as const) {
    assert.equal((await call(who, keys, 200)).members.length, 2);
    const stream = await fetch(base + events, {
      headers: { authorization: 'Bearer ' + personal(String(identities[who])) },
    });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get('content-type') ?? '', /text\/event-stream/);
    await stream.body?.cancel();
    assert.deepEqual((await call(who, discussion, 200)).comments, []);
  }
  for (const who of ['host', 'applicant'] as const) {
    const sent = await call(who, discussion, 201, { body: 'Hello from ' + who });
    assert.equal(sent.comment.tripId, id);
  }
  for (const who of ['host', 'applicant'] as const) {
    const { comments } = await call(who, discussion, 200);
    assert.deepEqual(comments.map((row: { body: string }) => row.body).sort(),
      ['Hello from applicant', 'Hello from host']);
    assert.equal(comments.find((row: { isYou: boolean }) => row.isYou).body, 'Hello from ' + who);
  }
  await assertPrivate(true);
  const read = await call('applicant', '/' + id + '/comments/read?ideas=1', 200, {});
  assert.equal(read.unread, 0);
  const saved = await Trip.findById(id).orFail();
  assert.equal(saved.visibility, 'private');
  assert.equal(saved.isPublic, false);
  assert.equal(saved.shareId, undefined);
  assert.deepEqual(saved.tripDetails.day_by_day_itinerary, []);
  assert.deepEqual(saved.members.map(m => [String(m.userId), m.role]),
    [[String(host), 'owner'], [String(applicant), 'commenter']]);
  assert.equal(await Trip.countDocuments(), 1);

  if (process.env.PREVIEW_CHAT === '1') {
    const { previewChat } = await import('./previewFellowshipChat.js');
    await previewChat(app, id, identities, personal);
  }

  // Simulate a crash after adding the member but before confirming the receipt.
  const old = new Date(Date.now() - 60_000);
  await TripJoinRequest.collection.updateOne({ _id: new mongoose.Types.ObjectId(pending._id) },
    { $set: { status: 'pending', approvalRev: saved.rev - 1, updatedAt: old } });
  assert.equal((await call('applicant', path, 200)).request.status, 'approved');
  const next = (await call('outsider', path, 201, { message: 'Can I join?' })).request;
  await TripJoinRequest.collection.updateOne({ _id: new mongoose.Types.ObjectId(next._id) },
    { $set: { approvalRev: saved.rev, decidedBy: host, updatedAt: old } });
  assert.equal((await call('host', queue, 200)).requests[0]._id, next._id);
  assert.ok((await Trip.findById(id).orFail()).rev > saved.rev);
  await call('host', path + 's/' + next._id + '/decline?ideas=1', 200, {});
  await call('host', path + 's/' + next._id + '/approve?ideas=1', 404, {});
  assert.equal((await call('outsider', path, 200)).request.status, 'declined');
  await call('outsider', discussion, 404);

  const stale = (await call('outsider', path, 201, { message: 'Another weekend?' })).request;
  const beforePause = await Trip.findById(id).orFail();
  assert.equal((await toggle(false, beforePause.rev)).status, 200);
  await call('host', path + 's/' + stale._id + '/approve?ideas=1', 409, {});
  assert.equal((await toggle(true, beforePause.rev + 1)).status, 200);
  await call('host', path + 's/' + stale._id + '/approve?ideas=1', 404, {});
  assert.equal((await call('outsider', path, 200)).request.status, 'declined');
  await call('outsider', discussion, 404);

  const race = await Trip.create({ userId: host, title: 'Last seat', isIdeaDraft: true,
    fellowship: { destination: 'Coorg', introduction: 'One place left', capacity: 2 },
    recruitment: 'open', recruitmentRound: 1 });
  const requests = await Promise.all([applicant, outsider].map(requesterId => TripJoinRequest.create({
    tripId: race._id, requesterId, source: 'fellowship', recruitmentRound: 1, message: 'Interested',
  })));
  const token = randomUUID();
  const invited = new mongoose.Types.ObjectId();
  await TripInvite.create({ tokenHash: hashToken(token), tokenHint: token.slice(0, 6), tripId: race._id,
    role: 'commenter', kind: 'link', createdBy: host, maxUses: 1, expiresAt: new Date(Date.now() + 60000) });
  const outcomes = await Promise.allSettled([
    ...requests.map(row => approveJoinRequest(race, String(row._id), String(host))),
    redeemInvite(token, { id: String(invited) }),
  ]);
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  for (const result of outcomes) if (result.status === 'rejected') assert.equal(result.reason.statusCode, 409);
  const roster = (await Trip.findById(race._id).orFail()).members;
  assert.equal(roster.length, 2);
  assert.equal(roster[1].role, 'commenter');
  for (const row of requests) {
    const receipt = await TripJoinRequest.findById(row._id).orFail();
    assert.equal(receipt.approvalRev, undefined);
    assert.equal(receipt.status, String(roster[1].userId) === String(row.requesterId) ? 'approved' : 'pending');
  }

  const safetyPost = (actor: string, url: string, body: object) => fetch(new URL(url, base), {
    method: 'POST', headers: { authorization: 'Bearer ' + personal(actor), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const reporters = [0, 1, 2].map(() => new mongoose.Types.ObjectId());
  for (const _id of reporters) await User.collection.insertOne({
    _id, name: 'Walker', email: String(_id) + '@example.test', accountType: 'personal',
    status: 'active', tokenVersion: 0,
  });
  const [stranger, second, third] = reporters.map(String);
  const join = (who: string) => safetyPost(who, base + path, { message: 'Review this introduction' });
  const submitted = await join(stranger);
  assert.equal(submitted.status, 201);
  const submittedId = (await submitted.json() as any).request._id;
  const requestReport = { targetType: 'profile', targetId: stranger, requestId: submittedId, reason: 'spam' };
  assert.equal((await safetyPost(second, '/api/reports', requestReport)).status, 404);
  assert.equal((await safetyPost(String(host), '/api/reports', requestReport)).status, 201);
  await call('host', path + 's/' + submittedId + '/block?ideas=1', 200, {});
  assert.equal((await join(stranger)).status, 403);
  assert.equal((await getJoinRequestState(id, stranger)).joinable, false);
  await call('host', path + 's/' + submittedId + '/approve?ideas=1', 404, {});
  const signed = (who: string) => ({ headers: { authorization: 'Bearer ' + personal(who) } });
  assert.equal((await fetch(publicUrl, signed(stranger))).status, 404);
  assert.deepEqual(await (await fetch(endpoint, signed(stranger))).json(), empty);
  assert.equal((await fetch(publicUrl)).status, 200);
  assert.equal((await safetyPost(second, publicUrl + '/block-host', { handle: 'trail_host' })).status, 200);
  assert.equal((await join(second)).status, 403);
  assert.equal((await fetch(publicUrl, signed(second))).status, 404);
  const waiting = (await (await join(third)).json() as any).request;
  const flag = { targetType: 'trip', targetId: id, reason: 'scam', note: 'Please review' };
  assert.equal((await safetyPost(String(host), '/api/reports', flag)).status, 400);
  for (const [index, who] of reporters.entries()) {
    const response = await safetyPost(String(who), '/api/reports', flag);
    assert.equal(response.status, 201);
    const result = await response.json() as any;
    assert.equal(result.hidden, index === 2);
    assert.equal(result.report.evidence, undefined);
  }
  assert.equal((await fetch(publicUrl)).status, 404);
  assert.deepEqual(await browse(), empty);
  assert.deepEqual((await loadTravelerProfile('trail_host')).trips, []);
  assert.equal((await join(String(applicant))).status, 404);
  await call('host', path + 's/' + waiting._id + '/approve?ideas=1', 409, {});
  assert.equal((await safetyPost(String(host), '/api/blocks/' + applicant, {})).status, 201);
  assert.equal((await call('applicant', detail, 200)).role, 'commenter');
  await call('applicant', discussion, 200);
  await Trip.collection.updateOne(key, { $set: { 'fellowship.introduction': 'Changed after report' } });
  const review = await listReportedContent({ status: 'open', limit: 50 });
  const evidence = review.groups.flatMap(group => group.reports.map(report => report.evidence));
  assert.ok(evidence.some(value => value?.includes(idea.introduction)));
  assert.ok(evidence.some(value => value?.includes('Review this introduction')));
  assert.ok(!evidence.some(value => value?.includes('Hello from host')));

  const { publicationDates, expired } = await import('../src/services/invitationWindow.js');
  const feb = { fellowship: { month: '2028-02' } };
  const cutoff = publicationDates(feb, new Date('2028-01-01')).invitationExpiresAt;
  assert.equal(cutoff.toISOString(), '2028-03-01T00:00:00.000Z');
  assert.equal(expired(feb, new Date('2028-03-01T05:29:59.999+05:30')), false);
  assert.equal(expired(feb, cutoff), true);

  const cycle = await Trip.create({ userId: reporters[0], title: 'Coorg walk', isIdeaDraft: true,
    fellowship: { destination: 'Coorg', introduction: 'Join us for a quiet weekend.', capacity: 4 },
    members: [{ userId: reporters[0], role: 'owner' }, { userId: reporters[1], role: 'commenter' },
      { userId: new mongoose.Types.ObjectId(), role: 'commenter' }] });
  const owner = String(reporters[0]);
  await User.collection.updateOne({ _id: reporters[0] }, { $set: { 'profile.handle': 'forest_host' } });
  const url = endpoint + '/' + cycle._id;
  const change = async (action: string, baseRev: number, expected = 200) => {
    const response = await safetyPost(owner, url + '/recruitment', { baseRev, action });
    const json = await response.json();
    assert.equal(response.status, expected, JSON.stringify(json));
    return json;
  };
  const opened = await change('open', cycle.rev);
  assert.ok(Date.parse(opened.renewalReminderAt) < Date.parse(opened.invitationExpiresAt));
  const introduce = (round: number) => TripJoinRequest.create({ tripId: cycle._id,
    requesterId: reporters[2], source: 'fellowship', recruitmentRound: round, message: 'Interested in walking' });
  const initialRequest = await introduce(opened.rev);
  const renewed = await change('renew', opened.rev);
  assert.equal((await TripJoinRequest.findById(initialRequest._id).orFail()).status, 'pending');
  await change('close', opened.rev, 409);
  const ended = await change('close', renewed.rev);
  const reopened = await change('open', ended.rev);
  const receiptForWalk = async () => (await getJoinRequestState(String(cycle._id), String(reporters[2]))).request;
  assert.equal((await receiptForWalk())?.status, 'declined');
  assert.equal((await receiptForWalk())?.recruitmentClosed, true);
  const lateRequest = await introduce(reopened.rev);
  const staleTrip = await Trip.findById(cycle._id).orFail();
  await Trip.collection.updateOne({ _id: cycle._id }, { $set: { invitationExpiresAt: new Date(Date.now() - 1) } });
  assert.equal((await fetch(url)).status, 404);
  await assert.rejects(approveJoinRequest(staleTrip, String(lateRequest._id), owner));
  await change('renew', reopened.rev, 409);
  assert.equal((await receiptForWalk())?.recruitmentClosed, true);
  const active = await change('open', reopened.rev);
  await Trip.collection.updateOne({ _id: cycle._id }, { $set: { startDate: new Date(Date.now() - 1) } });
  assert.equal((await fetch(url)).status, 404);
  await change('open', active.rev, 400);
  const paused = await change('pause', active.rev);
  const { reviseIdea } = await import('../src/services/fellowships.js');
  const edits = await Promise.allSettled([2, 3].map(capacity =>
    reviseIdea(String(cycle._id), owner, paused.rev, { ...idea, capacity })));
  assert.deepEqual(edits.map(result => result.status), ['rejected', 'fulfilled']);
  assert.equal((await Trip.findById(cycle._id).orFail()).members.length, 3);

  if (process.env.PREVIEW_SAFETY === '1') {
    const { previewChat } = await import('./previewFellowshipChat.js');
    const group = await Trip.create({ userId: reporters[0], title: 'Forest walks', isIdeaDraft: true,
      renewalReminderAt: new Date(Date.now() - 1000), invitationExpiresAt: new Date(Date.now() + 604800000),
      fellowship: { destination: 'Coorg', introduction: 'Join us for a quiet weekend.', capacity: 4 },
      members: [{ userId: reporters[0], role: 'owner' }, { userId: reporters[1], role: 'commenter' }],
      recruitment: 'open', recruitmentRound: 1 });
    await User.collection.updateOne({ _id: reporters[0] }, { $set: { 'profile.handle': 'forest_host', name: 'Forest Host' } });
    await TripJoinRequest.create({ tripId: group._id, requesterId: reporters[2], source: 'fellowship',
      recruitmentRound: 1, message: 'I would like to join the walk.' });
    await previewChat(app, String(group._id), { host: reporters[0], member: reporters[1], visitor: reporters[2] }, personal);
  }
});
