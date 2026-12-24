import { createHash, randomUUID } from 'node:crypto';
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
import travelersRouter from '../src/routes/travelers.routes.js';
import { publishChatKey } from '../src/controllers/auth.controller.js';
import { validate } from '../src/middleware/validate.middleware.js';
import { publishChatKeySchema } from '../src/schemas/chatKey.schema.js';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import TripInvite from '../src/models/TripInvite.js';
import { hashToken, previewInvite, redeemInvite } from '../src/services/collab/invites.js';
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
  const previousNavigation = env.ENABLE_FELLOWSHIP_NAVIGATION;
  t.after(() => { env.ENABLE_FELLOWSHIP_NAVIGATION = previousNavigation; });
  env.ENABLE_FELLOWSHIP_NAVIGATION = true;
  const originalFlag = env.ENABLE_FELLOWSHIP_CREATION;
  t.after(() => { env.ENABLE_FELLOWSHIP_CREATION = originalFlag; });
  const app = express();
  app.use(express.json(), cookieParser(), verifyCsrf);
  app.put('/api/auth/chat-key', protectPersonal, validate(publishChatKeySchema), publishChatKey);
  app.use('/api/fellowships', fellowshipRouter);
  app.use('/api/travelers', travelersRouter);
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
  const emptyResult = await browse('?q=.*') as { items: unknown[]; hasMore: boolean; alternatives?: string[] };
  assert.deepEqual(emptyResult.items, []);
  assert.equal(emptyResult.hasMore, false);
  assert.ok(Array.isArray(emptyResult.alternatives) && emptyResult.alternatives.length > 0);
  assert.deepEqual(await browse('?q=OoR'), { items: [{
    id, title: idea.title, destination: 'Coorg', month: (new Date().getUTCFullYear() + 1) + '-06', capacity: 4,
    introduction: idea.introduction, handle: 'trail_host', occupancy: 1, budget: edit.idea.budget,
    reasons: ['Destination or activity matches'], matchScore: 50,
  }], hasMore: false });
  assert.equal((await fetch(endpoint + '?page=0')).status, 400);
  assert.equal((await fetch(endpoint + '?limit=25')).status, 400);
  const matchPitch = { destination: 'Test valley', introduction: 'Walk together', capacity: 4,
    origin: 'Pune', pace: 'active', budget: { min: 100, max: 300, currency: 'INR' } };
  const matches = await Promise.all([{ interests: 'Hiking, photography' }, { month: '2090-03' }, { month: '2090-04' }, { budget: undefined }]
    .map(extra => Trip.create({ userId: host, title: 'Valley walk', isIdeaDraft: true,
      recruitment: 'open', recruitmentRound: 1, fellowship: { ...matchPitch, ...extra } })));
  const query = '?q=valley&origin=pune&pace=active&from=2090-02&to=2090-03&min=300&max=400&currency=INR';
  const firstMatchPage = await browse(query + '&limit=1');
  const nextPage = await browse(query + '&limit=1&page=2');
  const byInterest = await browse('?q=valley&interests=Photography');
  assert.equal(byInterest.items[0].id, String(matches[0]._id));
  assert.ok(byInterest.items.length > 1, 'shared interests boost matches without hiding other groups');
  assert.ok('pace' in byInterest.items[0] && byInterest.items[0].pace === 'active');
  assert.ok('interests' in byInterest.items[0] && byInterest.items[0].interests === 'Hiking, photography');
  assert.ok('reasons' in byInterest.items[0] && Array.isArray(byInterest.items[0].reasons)
    && byInterest.items[0].reasons.includes('Shared interests: photography'));
  assert.equal(firstMatchPage.hasMore, true);
  assert.equal(nextPage.hasMore, false);
  assert.deepEqual(await browse(query + '&limit=1'), firstMatchPage);
  assert.deepEqual([...firstMatchPage.items, ...nextPage.items].map(i => i.id).sort(),
    matches.slice(0, 2).map(t => String(t._id)).sort());
  for (const [value, mismatch] of [['INR', 'USD'], ['300', '301'], ['active', 'relaxed'], ['pune', 'Mumbai']]) {
    const res = await browse(query.replace(value, mismatch)) as { items: unknown[]; hasMore: boolean; alternatives?: string[] };
    assert.deepEqual(res.items, []);
    assert.equal(res.hasMore, false);
    assert.ok(Array.isArray(res.alternatives) && res.alternatives.length > 0);
  }
  for (const invalid of ['min=10', 'max=1&min=2&currency=USD', 'from=2090-13', 'from=2090-03&to=2090-01']) {
    assert.equal((await fetch(endpoint + '?' + invalid)).status, 400);
  }
  if (process.env.PREVIEW_MATCH === '1') {
    const { previewChat } = await import('./previewFellowshipChat.js');
    await previewChat(app, id, identities, personal);
  }
  await Trip.collection.deleteMany({ _id: { $in: matches.map(t => t._id) } });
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
  assert.deepEqual((await browse('?q=Coorg&page=2&limit=1')).items.map(item => item.id), [id]);
  assert.deepEqual((await browse('?page=2&limit=1')).items.map(item => item.id), [id]);
  const assertEmpty = async (q = '') => {
    const res = await browse(q) as { items: unknown[]; hasMore: boolean; alternatives?: string[] };
    assert.deepEqual(res.items, []);
    assert.equal(res.hasMore, false);
    assert.ok(Array.isArray(res.alternatives) && res.alternatives.length > 0);
  };
  await assertEmpty('?page=3&limit=1');
  await Trip.collection.deleteMany({ _id: { $in: fixtures.map(row => row._id) } });
  await User.collection.updateOne({ _id: host }, { $set: { status: 'disabled' } });
  await assertEmpty();
  assert.equal((await fetch(publicUrl)).status, 404);
  await User.collection.updateOne({ _id: host }, { $set: { status: 'active' } });
  assert.equal((await save({ baseRev: rev + 1, idea }, ownerToken, id)).status, 409);
  assert.equal((await toggle(false, rev)).status, 409);
  await Trip.collection.updateOne(key, { $set: { 'moderation.hiddenAt': new Date() } });
  assert.equal((await fetch(publicUrl)).status, 404);
  await assertEmpty();
  await Trip.collection.updateOne(key, { $unset: { moderation: 1 } });
  env.ENABLE_FELLOWSHIP_RECRUITMENT = false;
  assert.equal((await fetch(publicUrl)).status, 404);
  assert.equal((await fetch(endpoint)).status, 404);
  assert.equal((await toggle(false, rev + 1)).status, 200);
  env.ENABLE_FELLOWSHIP_RECRUITMENT = true;
  assert.equal((await fetch(publicUrl)).status, 404);
  await assertEmpty();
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
  const sentUrl = endpoint + '/me/introductions';
  async function sentBy(who: keyof typeof identities, suffix = '', status = 200) {
    const response = await fetch(sentUrl + suffix, {
      headers: { authorization: 'Bearer ' + personal(String(identities[who])) },
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json() as Promise<{ items: { tripId: string; title: string | null; isMember: boolean; request: { status: string } }[] }>;
  }
  assert.equal((await fetch(sentUrl)).status, 401);
  const pair = await Promise.all([send(), send()]);
  assert.deepEqual(pair.map(r => r.status).sort(), [201, 409]);
  const receipt = (await call('applicant', path, 200)).request;
  assert.equal(receipt.message, introduction.message);
  const sentReceipt = (await sentBy('applicant')).items[0];
  assert.equal(sentReceipt.request.status, 'pending');
  // A public invitation's title is already visible, so the receipt shows it.
  assert.equal(sentReceipt.title, idea.title);
  // Once the invitation leaves public view, the receipt no longer names it.
  await Trip.collection.updateOne(key, { $set: { 'moderation.hiddenAt': new Date() } });
  const hiddenReceipt = (await sentBy('applicant')).items[0];
  assert.equal(hiddenReceipt.title, null);
  assert.equal(hiddenReceipt.request.status, 'pending');
  await Trip.collection.updateOne(key, { $unset: { moderation: 1 } });
  assert.deepEqual(await sentBy('outsider'), empty);
  assert.deepEqual(await sentBy('host'), empty);
  await sentBy('outsider', '?requesterId=' + applicant, 400);
  assert.deepEqual(await sentBy('applicant', '?page=2'), empty);
  assert.equal((await call('host', '?ideas=1', 200)).find((t: { _id: string }) => t._id === id).pendingJoinRequests, 1);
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
  const accepted = await sentBy('applicant');
  assert.equal(accepted.items.length, 1);
  assert.equal(accepted.items[0].isMember, true);
  assert.equal(accepted.items[0].request.status, 'approved');
  assert.equal(accepted.items[0].title, idea.title);
  assert.doesNotMatch(JSON.stringify(accepted), /requesterId|decidedBy|members|travelStyle/);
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

  const makeDateGroup = () => Trip.create({ userId: host, title: 'Date vote', isIdeaDraft: true,
    fellowship: { destination: 'Valley', capacity: 4, introduction: 'Choose a weekend' },
    recruitment: 'open', recruitmentRound: 1,
    members: [{ userId: host, role: 'owner' }, { userId: applicant, role: 'commenter' }] });
  if (process.env.PREVIEW_DATES === '1') {
    const { previewChat } = await import('./previewFellowshipChat.js');
    const preview = await makeDateGroup();
    await previewChat(app, String(preview._id), identities, personal);
    await Trip.collection.deleteOne({ _id: preview._id });
  }
  const dateGroup = await makeDateGroup();
  const datePath = '/' + dateGroup._id;
  const polls = datePath + '/polls';
  const selection = { start: '2091-04-02', end: '2091-04-05', salt: randomUUID(), baseRev: dateGroup.rev };
  const hash = createHash('sha256').update([selection.salt, selection.start, selection.end].join('|')).digest('hex');
  await call('outsider', polls + '?ideas=1', 404);
  await call('host', polls, 404);
  const poll = (await call('applicant', polls + '?ideas=1', 201, {
    body: 'sealed.body', dateOptions: [hash, 'a'.repeat(64)],
  })).poll;
  const pollPath = polls + '/' + poll._id;
  const confirm = pollPath + '/confirm-dates?ideas=1';
  await call('applicant', pollPath + '/votes?ideas=1', 200, { choice: 'AAAAAAAAAAAAAAAA.YQ==' });
  const unchanged = await call('host', datePath + '?ideas=1', 200);
  assert.equal(unchanged.startDate, undefined);
  assert.equal(unchanged.rev, dateGroup.rev);
  await call('host', confirm, 409, selection);
  await call('host', pollPath + '/close?ideas=1', 200, {});
  await call('applicant', confirm, 403, selection);
  await call('outsider', confirm, 404, selection);
  await call('host', confirm, 400, { ...selection, end: '2091-04-06' });
  await call('host', confirm, 400, { ...selection, start: '2091-02-30' });
  const agreed = await call('host', confirm, 200, selection);
  await call('host', confirm, 409, selection);
  await call('host', confirm, 409, { ...selection, baseRev: agreed.rev });
  const memberView = await call('applicant', datePath + '?ideas=1', 200);
  assert.equal(memberView.startDate.slice(0, 10), selection.start);
  assert.equal(memberView.invitationExpiresAt, memberView.startDate);
  assert.deepEqual(memberView.confirmedDatePolls, [poll._id]);
  const publicDates = await (await fetch(endpoint + datePath)).json() as { month: string };
  assert.equal(publicDates.month, '2091-04');
  assert.doesNotMatch(JSON.stringify(publicDates), /2091-04-|confirmedDatePolls|dateOptions/);
  // A later decision by an editor must not revive an expired invitation.
  await Trip.collection.updateOne({ _id: dateGroup._id, 'members.userId': applicant },
    { $set: { 'members.$.role': 'editor', invitationExpiresAt: new Date(0) } });
  const later = (await call('host', polls + '?ideas=1', 201, {
    body: 'sealed.second', dateOptions: [hash, 'b'.repeat(64)],
  })).poll;
  const laterPath = polls + '/' + later._id;
  await call('host', laterPath + '/votes?ideas=1', 200, { choice: 'AAAAAAAAAAAAAAAA.YQ==' });
  await call('host', laterPath + '/close?ideas=1', 200, {});
  await call('applicant', laterPath + '/confirm-dates?ideas=1', 200, { ...selection, baseRev: agreed.rev });
  assert.equal((await call('host', datePath + '?ideas=1', 200)).recruitment, 'paused');
  assert.equal((await fetch(endpoint + datePath)).status, 404);
  await Trip.collection.deleteOne({ _id: dateGroup._id });

  // Phase 20: applying a manual itinerary preserves trip ID, members, chat,
  // decisions, recruitment, and private visibility while preventing stale overwrites.
  const planGroup = await Trip.create({
    userId: host, title: 'Manual plan group', isIdeaDraft: true,
    startDate: new Date('2091-05-10'), endDate: new Date('2091-05-12'),
    confirmedDatePolls: ['poll-agreed-1'],
    fellowship: {
      destination: 'Coorg', capacity: 4, introduction: 'Slow coffee weekend',
      month: '2091-05', pace: 'relaxed', budget: { min: 4000, max: 6000, currency: 'INR' },
    },
    recruitment: 'open', recruitmentRound: 1,
    invitationExpiresAt: new Date('2091-05-10'),
    members: [{ userId: host, role: 'owner' }, { userId: applicant, role: 'commenter' }],
  });
  const planId = String(planGroup._id);
  const planCountBefore = await Trip.countDocuments();
  const planComment = await call('applicant', '/' + planId + '/comments?ideas=1', 201, { body: 'Excited for Coorg!' });
  const putPlan = async (who: keyof typeof identities, body: object, withIdeas = true) => {
    const token = signRealmToken({ userId: String(identities[who]), realm: 'personal', tokenVersion: 0 });
    return fetch(base + '/' + planId + '/plan' + (withIdeas ? '?ideas=1' : ''), {
      method: 'PUT',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  };
  const blankAttempt = randomUUID();
  const blankPayload = {
    baseRev: planGroup.rev,
    attemptId: blankAttempt,
    mode: 'blank',
    title: 'Coorg manual weekend',
    days: [],
  };
  assert.equal((await putPlan('outsider', blankPayload)).status, 404);
  assert.equal((await putPlan('applicant', blankPayload)).status, 403);
  assert.equal((await putPlan('host', { ...blankPayload, baseRev: undefined })).status, 409);

  const blankRes = await putPlan('host', blankPayload);
  assert.equal(blankRes.status, 200);
  const blankSaved = await blankRes.json() as any;
  assert.equal(blankSaved._id, planId);
  assert.equal(blankSaved.isIdeaDraft, undefined);
  assert.equal(blankSaved.visibility, 'private');
  assert.equal(blankSaved.isPublic, false);
  assert.equal(blankSaved.shareId, undefined);
  assert.equal(blankSaved.recruitment, 'open');
  assert.deepEqual(blankSaved.confirmedDatePolls, ['poll-agreed-1']);
  assert.equal(blankSaved.startDate.slice(0, 10), '2091-05-10');
  assert.equal(blankSaved.endDate.slice(0, 10), '2091-05-12');
  assert.equal(blankSaved.members.length, 2);
  assert.deepEqual(blankSaved.tripDetails.day_by_day_itinerary, []);
  assert.equal(await Trip.countDocuments(), planCountBefore);

  // Idempotent retry with the same attemptId & payload returns 200 without bumping rev.
  const replayRes = await putPlan('host', blankPayload);
  assert.equal(replayRes.status, 200);
  const replayed = await replayRes.json() as any;
  assert.equal(replayed.replayed, true);
  assert.equal(replayed.rev, blankSaved.rev);
  // Same attemptId with a modified payload is rejected as a conflict.
  assert.equal((await putPlan('host', { ...blankPayload, title: 'Altered title' })).status, 409);

  // Existing chat, public allowlisted invitation, and gallery protection all stay intact.
  const commentsAfterPlan = await call('applicant', '/' + planId + '/comments', 200);
  assert.ok(commentsAfterPlan.comments.some((c: any) => c._id === planComment.comment._id));
  const publicAfterPlan = await fetch(endpoint + '/' + planId);
  assert.equal(publicAfterPlan.status, 200);
  const publicPlanBody = await publicAfterPlan.json() as any;
  assert.equal(publicPlanBody.month, '2091-05');
  assert.doesNotMatch(JSON.stringify(publicPlanBody), /2091-05-|tripDetails|day_by_day_itinerary|confirmedDatePolls/);
  const publishBlocked = await fetch(base + '/' + planId + '/publish', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ' + ownerToken, 'content-type': 'application/json' },
    body: JSON.stringify({ published: true }),
  });
  assert.equal(publishBlocked.status, 409);

  // Concurrent edits against the same baseRev: exactly one wins, one gets 409.
  const [raceA, raceB] = await Promise.all([
    putPlan('host', { baseRev: blankSaved.rev, mode: 'draft', title: 'Race A', days: [{ title: 'Arrival', activities: ['Check in'] }] }, false),
    putPlan('host', { baseRev: blankSaved.rev, mode: 'draft', title: 'Race B', days: [{ title: 'Arrival', activities: ['Cafe'] }] }, false),
  ]);
  assert.deepEqual([raceA.status, raceB.status].sort(), [200, 409]);
  const winner = await (raceA.status === 200 ? raceA : raceB).json() as any;
  assert.equal(winner.tripDetails.day_by_day_itinerary.length, 1);
  assert.equal(winner.version, blankSaved.version + 1);

  // Host still cannot leave a planned fellowship group; removing a member bumps chatGeneration.
  const leaveRes = await fetch(base + '/' + planId + '/members/me', {
    method: 'DELETE',
    headers: { authorization: 'Bearer ' + ownerToken },
  });
  assert.equal(leaveRes.status, 409);

  // Phase 21: AI preview route enforces editor RBAC, rejects private fields, and leaves the trip untouched.
  const revBeforePreview = (await Trip.findById(planId).orFail()).rev;
  const postPreview = (who: keyof typeof identities, body: object) => {
    const token = signRealmToken({ userId: String(identities[who]), realm: 'personal', tokenVersion: 0 });
    return fetch(base + '/' + planId + '/plan/ai-preview', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  };
  assert.equal((await postPreview('outsider', { destination: 'Coorg', days: 2, interests: ['Nature'] })).status, 404);
  assert.equal((await postPreview('applicant', { destination: 'Coorg', days: 2, interests: ['Nature'] })).status, 403);
  assert.equal((await postPreview('host', { destination: 'Coorg', days: 2, interests: ['Nature'], messages: ['private chat'] })).status, 400);
  assert.equal((await postPreview('host', { destination: 'Coorg', days: 2, interests: ['Nature'], introduction: 'application note' })).status, 400);
  assert.equal((await Trip.findById(planId).orFail()).rev, revBeforePreview);

  const removeRes = await fetch(base + '/' + planId + '/members/' + applicant, {
    method: 'DELETE',
    headers: { authorization: 'Bearer ' + ownerToken },
  });
  assert.equal(removeRes.status, 200);
  assert.equal((await Trip.findById(planId).orFail()).chatGeneration, 1);
  await Trip.collection.deleteOne({ _id: planGroup._id });

  // Phase 22: opt-in recruitment on an existing private planned trip keeps the
  // itinerary private, rejects gallery/shared trips, and copies inherit no recruitment.
  const privatePlan = await Trip.create({
    userId: host, title: 'Private Gokarna Plan', status: 'planned',
    visibility: 'private', isPublic: false,
    startDate: new Date('2091-06-05'), endDate: new Date('2091-06-07'),
    tripDetails: { trip_title: 'Private Gokarna Plan', duration_days: 3, day_by_day_itinerary: [{ day: 1, title: 'Beach walk', activities: ['Om Beach'] }] },
    members: [{ userId: host, role: 'owner' }, { userId: applicant, role: 'commenter' }],
  });
  const ppId = String(privatePlan._id);
  const enableRecruit = (who: keyof typeof identities, body: object) => {
    const token = signRealmToken({ userId: String(identities[who]), realm: 'personal', tokenVersion: 0 });
    return fetch(base + '/' + ppId + '/fellowship/enable', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  };
  const recruitBody = {
    baseRev: privatePlan.rev,
    open: true,
    idea: {
      title: 'Private Gokarna Plan',
      destination: 'Gokarna',
      introduction: 'Two open places for a relaxed beach weekend.',
      month: '2091-06',
      capacity: 4,
    },
  };
  assert.equal((await enableRecruit('outsider', recruitBody)).status, 404);
  assert.equal((await enableRecruit('applicant', recruitBody)).status, 403);
  assert.equal((await enableRecruit('host', { ...recruitBody, idea: { ...recruitBody.idea, capacity: 1 } })).status, 400);

  // Share link blocks recruitment until revoked.
  await Trip.collection.updateOne({ _id: privatePlan._id }, { $set: { visibility: 'unlisted', isPublic: true, shareId: 'legacy-share-check' } });
  assert.equal((await enableRecruit('host', recruitBody)).status, 409);
  await Trip.collection.updateOne({ _id: privatePlan._id }, { $set: { visibility: 'private', isPublic: false }, $unset: { shareId: '' } });

  // Published gallery trip blocks recruitment.
  await Trip.collection.updateOne({ _id: privatePlan._id }, { $set: { visibility: 'public', publishedAt: new Date() } });
  assert.equal((await enableRecruit('host', recruitBody)).status, 409);
  await Trip.collection.updateOne({ _id: privatePlan._id }, { $set: { visibility: 'private' }, $unset: { publishedAt: '' } });

  const enabledRes = await enableRecruit('host', recruitBody);
  assert.equal(enabledRes.status, 200);
  const enabledTrip = await enabledRes.json() as any;
  assert.equal(enabledTrip.visibility, 'private');
  assert.equal(enabledTrip.isPublic, false);
  assert.equal(enabledTrip.recruitment, 'open');
  assert.equal(enabledTrip.status, 'planned');

  // Public fellowship view exposes only allowlisted pitch — never the itinerary.
  const ppPublic = await fetch(endpoint + '/' + ppId);
  assert.equal(ppPublic.status, 200);
  const ppPublicJson = await ppPublic.json() as any;
  assert.equal(ppPublicJson.destination, 'Gokarna');
  assert.doesNotMatch(JSON.stringify(ppPublicJson), /Om Beach|Beach walk|tripDetails|day_by_day_itinerary/);

  // Legacy share link creation is refused on a fellowship trip.
  const shareBlocked = await fetch(base + '/' + ppId + '/share', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + ownerToken },
  });
  assert.equal(shareBlocked.status, 409);

  // Duplicating a recruiting private plan produces a clean private draft with no recruitment or members.
  const dupRes = await fetch(base + '/' + ppId + '/duplicate', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + ownerToken },
  });
  assert.equal(dupRes.status, 201);
  const dupTrip = await dupRes.json() as any;
  assert.equal(dupTrip.fellowship, undefined);
  assert.equal(dupTrip.recruitment, undefined);
  assert.equal(dupTrip.members.length, 1);
  await Trip.collection.deleteOne({ _id: new mongoose.Types.ObjectId(dupTrip._id) });
  await Trip.collection.deleteOne({ _id: privatePlan._id });

  // Phase 26: host cancellation closes recruitment and pending introductions,
  // rejects new requests/reopening, posts a notice, and preserves members/expenses.
  const cancelTripDoc = await Trip.create({
    userId: host, title: 'Monsoon Cancel Group', status: 'planned',
    visibility: 'private', isPublic: false, recruitment: 'open', recruitmentRound: 1,
    fellowship: { destination: 'Agumbe', capacity: 4, introduction: 'Rainforest trip', month: '2091-07' },
    startDate: new Date('2091-07-10'), endDate: new Date('2091-07-12'),
    tripDetails: { trip_title: 'Monsoon Cancel Group', duration_days: 3, day_by_day_itinerary: [] },
    members: [{ userId: host, role: 'owner' }, { userId: applicant, role: 'commenter' }],
    participants: [{ name: 'Host', isMe: true }, { name: 'Alice' }],
    expenses: [{ label: 'Deposit', category: 'accommodation', amount: 1500, currency: 'INR', amountInBase: 1500, exchangeRate: 1, splitMode: 'none', shares: [] }],
  });
  const ctId = String(cancelTripDoc._id);
  const cancelReq = await TripJoinRequest.create({
    tripId: cancelTripDoc._id, requesterId: outsider, message: 'Interested!',
    source: 'fellowship', status: 'pending', recruitmentRound: 1,
  });
  const cancelCall = (who: keyof typeof identities, body: object) => {
    const token = signRealmToken({ userId: String(identities[who]), realm: 'personal', tokenVersion: 0 });
    return fetch(base + '/' + ctId + '/cancel', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  };
  assert.equal((await cancelCall('outsider', { baseRev: cancelTripDoc.rev })).status, 404);
  assert.equal((await cancelCall('applicant', { baseRev: cancelTripDoc.rev })).status, 403);
  const cancelledRes = await cancelCall('host', { baseRev: cancelTripDoc.rev, reason: 'Trail closed for repairs.' });
  assert.equal(cancelledRes.status, 200);
  const cancelled = await cancelledRes.json() as any;
  assert.ok(cancelled.cancelledAt);
  assert.equal(cancelled.cancellationReason, 'Trail closed for repairs.');
  assert.equal(cancelled.recruitment, 'closed');
  assert.equal(cancelled.members.length, 2);
  assert.equal(cancelled.expenses.length, 1);
  // Pending request received terminal closure receipt.
  const closedReceipt = await TripJoinRequest.findById(cancelReq._id).orFail();
  assert.equal(closedReceipt.recruitmentClosed, true);
  // Reopening recruitment is rejected.
  const reopenBlocked = await fetch(endpoint + '/' + ctId + '/recruitment', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + ownerToken, 'content-type': 'application/json' },
    body: JSON.stringify({ baseRev: cancelled.rev, action: 'open' }),
  });
  assert.equal(reopenBlocked.status, 409);
  // Public invitation is gone immediately.
  assert.equal((await fetch(endpoint + '/' + ctId)).status, 404);
  await Trip.collection.deleteOne({ _id: cancelTripDoc._id });

  // Phase 27: voluntary deduplicated journey confirmations + fresh private repeat idea.
  const doneTrip = await Trip.create({
    userId: host, title: 'Coorg Completed', status: 'completed',
    visibility: 'private', isPublic: false,
    fellowship: { destination: 'Coorg', capacity: 4, introduction: 'Completed walk', month: '2026-10' },
    tripDetails: { trip_title: 'Coorg Completed', duration_days: 2, day_by_day_itinerary: [] },
    members: [{ userId: host, role: 'owner' }, { userId: applicant, role: 'commenter' }],
    participants: [{ name: 'Host', isMe: true }, { name: 'Joiner' }],
    expenses: [{ label: 'Cabin', category: 'accommodation', amount: 3000, currency: 'INR', amountInBase: 3000, exchangeRate: 1, splitMode: 'none', shares: [] }],
  });
  const dtId = String(doneTrip._id);
  await TripJoinRequest.create({
    tripId: doneTrip._id, requesterId: applicant, message: 'Joining!',
    source: 'fellowship', status: 'approved',
  });
  const putConfirm = (who: keyof typeof identities, body: object) => {
    const token = signRealmToken({ userId: String(identities[who]), realm: 'personal', tokenVersion: 0 });
    return fetch(base + '/' + dtId + '/journey-confirmation', {
      method: 'PUT',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  };
  assert.equal((await putConfirm('outsider', { confirmed: true })).status, 404);
  const hostConfirm = await (await putConfirm('host', { confirmed: true, note: 'Host private memory' })).json() as any;
  assert.equal(hostConfirm.confirmedCount, 1);
  assert.equal(hostConfirm.qualified, false);
  // Repeating the same member's confirmation updates in place (deduplicated).
  const hostAgain = await (await putConfirm('host', { confirmed: true, note: 'Updated host note' })).json() as any;
  assert.equal(hostAgain.confirmedCount, 1);
  const joinerConfirm = await (await putConfirm('applicant', { confirmed: true, note: 'Joiner private memory' })).json() as any;
  assert.equal(joinerConfirm.confirmedCount, 2);
  assert.equal(joinerConfirm.qualified, true);
  assert.equal(joinerConfirm.mine.note, 'Joiner private memory');
  // Host's private memory is never exposed to the joiner.
  assert.doesNotMatch(JSON.stringify(joinerConfirm), /Updated host note/);
  // Repeat idea creates a brand-new private owner-only draft with zero inherited state.
  const repeatAttempt = randomUUID();
  const repeatRes = await fetch(base + '/' + dtId + '/repeat-idea', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + ownerToken, 'content-type': 'application/json' },
    body: JSON.stringify({ attempt: repeatAttempt }),
  });
  assert.equal(repeatRes.status, 201);
  const repeated = await repeatRes.json() as { id: string; rev: number };
  assert.notEqual(repeated.id, dtId);
  const repeatDoc = await Trip.findById(repeated.id).orFail();
  assert.equal(repeatDoc.isIdeaDraft, true);
  assert.equal(repeatDoc.visibility, 'private');
  assert.equal(repeatDoc.members.length, 1);
  assert.equal(repeatDoc.expenses.length, 0);
  assert.equal(repeatDoc.recruitment, undefined);
  await Trip.collection.deleteOne({ _id: repeatDoc._id });
  await Trip.collection.deleteOne({ _id: doneTrip._id });

  // Phase 28: inspect recorded funnel events — deduplicated and zero sensitive fields.
  const { default: FellowshipMetricEvent } = await import('../src/models/FellowshipMetricEvent.js');
  const { recordIntroductionSubmitted, evaluateTripReciprocalConversations } = await import('../src/services/fellowshipMetrics.js');
  const mTrip = await Trip.create({
    userId: host, title: 'Metrics Fixture', isIdeaDraft: true,
    fellowship: { destination: 'Varkala', capacity: 4, introduction: 'Private secret note 9876543210' },
    members: [{ userId: host, role: 'owner' }, { userId: applicant, role: 'commenter' }],
  });
  const mReq = await TripJoinRequest.create({
    tripId: mTrip._id, requesterId: applicant, message: 'Please let me join host@example.com',
    source: 'fellowship', status: 'approved', decidedAt: new Date(Date.now() - 60_000),
  });
  await recordIntroductionSubmitted({ tripId: String(mTrip._id), requestId: String(mReq._id) });
  await recordIntroductionSubmitted({ tripId: String(mTrip._id), requestId: String(mReq._id) });
  await call('host', '/' + mTrip._id + '/comments?ideas=1', 201, { body: 'Welcome secret text!' });
  await call('applicant', '/' + mTrip._id + '/comments?ideas=1', 201, { body: 'Thanks secret reply!' });
  await evaluateTripReciprocalConversations(String(mTrip._id));
  await evaluateTripReciprocalConversations(String(mTrip._id));
  const introEvents = await FellowshipMetricEvent.find({ tripId: mTrip._id, event: 'introduction_submitted' }).lean();
  const recipEvents = await FellowshipMetricEvent.find({ tripId: mTrip._id, event: 'reciprocal_conversation' }).lean();
  assert.equal(introEvents.length, 1);
  assert.equal(recipEvents.length, 1);
  const serialized = JSON.stringify([...introEvents, ...recipEvents]);
  assert.doesNotMatch(serialized, /secret|9876543210|host@example\.com|Welcome|Thanks|message|body|note/);
  await FellowshipMetricEvent.deleteMany({ tripId: mTrip._id });
  await Trip.collection.deleteOne({ _id: mTrip._id });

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
  if (process.env.PREVIEW_JOURNEYS === '1') {
    const { previewChat } = await import('./previewFellowshipChat.js');
    await previewChat(app, id, identities, personal);
  }
  await call('host', path + 's/' + next._id + '/decline?ideas=1', 200, {});
  await call('host', path + 's/' + next._id + '/approve?ideas=1', 404, {});
  assert.equal((await call('outsider', path, 200)).request.status, 'declined');
  assert.equal((await sentBy('outsider')).items[0].request.status, 'declined');
  await call('outsider', discussion, 404);

  const stale = (await call('outsider', path, 201, { message: 'Another weekend?' })).request;
  // Rehearse an operational rollback without restarting the database or modifying the group.
  const styleUrl = endpoint + '/me/style';
  const preferences = { pace: 'relaxed', languages: 'English, Tamil', interests: 'Hiking',
    origin: 'Mysuru', publicFields: ['pace'], introductionFields: ['languages'] };
  const putStyle = (token: string, style: object) => fetch(styleUrl, { method: 'PUT',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(style) });
  const visitorToken = personal(String(outsider));
  assert.equal((await fetch(styleUrl)).status, 401);
  assert.equal((await putStyle(agencyToken, preferences)).status, 401);
  for (const invalid of [{ publicFields: ['email'] }, { interests: 'me@example.test' },
    { origin: '9876543210' }, { phone: '123' }, { introductionFields: ['phone'] }]) {
    assert.equal((await putStyle(visitorToken, { ...preferences, ...invalid })).status, 400);
  }
  assert.equal((await putStyle(visitorToken, preferences)).status, 200);
  assert.equal((await putStyle(ownerToken, preferences)).status, 200);
  const ownStyle = await fetch(styleUrl, { headers: { authorization: 'Bearer ' + visitorToken } });
  assert.deepEqual((await ownStyle.json()).style, preferences);
  assert.equal((await User.findById(outsider).lean())?.travelStyle, undefined);
  const guestProfile = async () => {
    const response = await fetch(new URL('/api/travelers/trail_outsider', base));
    assert.equal(response.status, 200);
    return (await response.json()).traveler;
  };
  const profile = await guestProfile();
  assert.deepEqual(profile.travelStyle, { pace: 'relaxed' });
  const publicInvite = await (await fetch(publicUrl)).json();
  assert.deepEqual(publicInvite.travelStyle, { pace: 'relaxed' });
  assert.equal(publicInvite.occupancy, 2);
  assert.equal('members' in publicInvite, false);
  const requester = async () => (await call('host', queue, 200)).requests[0].requester;
  const sender = await requester();
  assert.deepEqual(sender.travelStyle, { languages: 'English, Tamil' });
  assert.doesNotMatch(JSON.stringify([profile, publicInvite, sender]), /Mysuru|@example.test|phone|publicFields|introductionFields|Hiking/i);
  await assertEmpty('?q=Mysuru');
  await assertEmpty('?origin=Mysuru');
  if (process.env.PREVIEW_STYLE === '1') {
    const { previewChat } = await import('./previewFellowshipChat.js');
    await previewChat(app, id, identities, personal);
  }
  const hidden = { ...preferences, publicFields: [], introductionFields: [] };
  assert.equal((await putStyle(visitorToken, hidden)).status, 200);
  assert.equal((await putStyle(ownerToken, hidden)).status, 200);
  assert.equal('travelStyle' in await guestProfile(), false);
  assert.equal('travelStyle' in await requester(), false);
  assert.equal('travelStyle' in await (await fetch(publicUrl)).json(), false);
  const beforePause = await Trip.findById(id).orFail();
  const legacy = baseline().privateTrip;
  legacy.userId = host;
  legacy.members[0].userId = host;
  await legacy.save();
  const checkFlags = async (enabled: boolean, recruitment: boolean, navigation: boolean) => {
    const response = await fetch(endpoint + '/config');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const flags = await response.json();
    assert.deepEqual([flags.enabled, flags.recruitment, flags.navigation], [enabled, recruitment, navigation]);
  };
  const previewRelease = async (phase: string) => {
    if (process.env.PREVIEW_ROLLBACK !== '1') return;
    console.log('Rehearsal phase', phase);
    const { previewChat } = await import('./previewFellowshipChat.js');
    await previewChat(app, id, identities, personal);
  };
  await checkFlags(true, true, true);
  await previewRelease('internal');
  env.ENABLE_FELLOWSHIP_NAVIGATION = false;
  await checkFlags(true, true, false);
  assert.equal((await fetch(publicUrl)).status, 200);
  env.ENABLE_FELLOWSHIP_RECRUITMENT = false;
  await checkFlags(true, false, false);
  assert.equal((await fetch(endpoint)).status, 404);
  assert.equal((await fetch(publicUrl)).status, 404);
  assert.equal((await toggle(true, beforePause.rev)).status, 404);
  await call('host', path + 's/' + stale._id + '/approve?ideas=1', 404, {});
  await call('outsider', path, 404, { message: 'Stale page' });
  const rollbackToken = randomUUID();
  const rollbackInvite = await TripInvite.create({ tokenHash: hashToken(rollbackToken),
    tokenHint: rollbackToken.slice(0, 6), tripId: beforePause._id, role: 'commenter', kind: 'link',
    createdBy: host, maxUses: 1, expiresAt: new Date(Date.now() + 60000) });
  await assert.rejects(previewInvite(rollbackToken), { statusCode: 404 });
  await assert.rejects(redeemInvite(rollbackToken, { id: String(outsider) }), { statusCode: 404 });
  assert.equal((await TripInvite.findById(rollbackInvite._id).orFail()).acceptedBy.length, 0);
  env.ENABLE_FELLOWSHIP_CREATION = false;
  await checkFlags(false, false, false);
  assert.equal((await save({ ...creation, attempt: randomUUID() })).status, 404);
  assert.equal((await save(edit, ownerToken, id)).status, 404);
  assert.equal((await call('host', '/' + legacy._id, 200)).title, legacy.title);
  assert.deepEqual((await call('host', '', 200)).map((row: { _id: string }) => row._id), [String(legacy._id)]);
  for (const who of ['host', 'applicant'] as const) {
    assert.equal((await call(who, detail, 200))._id, id);
    assert.equal((await call(who, discussion, 200)).comments.length, 2);
    assert.equal((await call(who, keys, 200)).members.length, 2);
  }
  await call('outsider', discussion, 404);
  const pendingReceipt = await call('outsider', path, 200);
  assert.equal(pendingReceipt.request._id, stale._id);
  assert.equal(pendingReceipt.request.status, 'pending');
  assert.equal(pendingReceipt.joinable, false);
  await previewRelease('rollback');
  await Trip.collection.deleteOne({ _id: legacy._id });
  env.ENABLE_FELLOWSHIP_RECRUITMENT = true;
  await checkFlags(false, true, false);
  assert.equal((await fetch(publicUrl)).status, 200);
  env.ENABLE_FELLOWSHIP_CREATION = true;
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
  const strangerEmpty = await (await fetch(endpoint, signed(stranger))).json() as { items: unknown[]; hasMore: boolean; alternatives?: string[] };
  assert.deepEqual(strangerEmpty.items, []);
  assert.equal(strangerEmpty.hasMore, false);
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
  await assertEmpty();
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

  // Use a separate host so deletion cannot affect the browser preview.
  const departingHost = new mongoose.Types.ObjectId();
  await User.collection.insertOne({ _id: departingHost, accountType: 'personal', name: 'Host',
    status: 'active', tokenVersion: 0, email: String(departingHost) + '@example.test',
    profile: { handle: 'departing_host' } });
  const hostId = String(departingHost);
  const payer = new mongoose.Types.ObjectId();
  const groupTrip = await Trip.create({ userId: departingHost, isIdeaDraft: true, title: 'Departure test',
    recruitment: 'open', recruitmentRound: 1,
    fellowship: { destination: 'Coorg', introduction: 'Walk together this weekend.', capacity: 4 },
    members: [{ userId: departingHost, role: 'owner' }, { userId: reporters[1], role: 'commenter' },
      { userId: reporters[2], role: 'commenter' }],
    participants: [{ _id: payer, name: 'Walker', userId: reporters[1] }],
    expenses: [{ label: 'Bus fare', amount: 50, paidBy: String(payer) }] });
  const groupUrl = base + '/' + groupTrip._id;
  const remove = (actor: string, target: string) => fetch(groupUrl + '/members/' + target + '?ideas=1',
    { ...signed(actor), method: 'DELETE' });
  assert.equal((await remove(hostId, 'me')).status, 409);
  assert.equal((await remove(hostId, hostId)).status, 409);
  assert.equal((await remove(second, third)).status, 403);
  const { default: TripChatKey } = await import('../src/models/TripChatKey.js');
  await TripChatKey.create({ tripId: groupTrip._id, epoch: 1, createdBy: departingHost,
    envelopes: new Map([[second, 'YWJj']]) });
  const stream = await fetch(groupUrl + '/events?ideas=1', { ...signed(second), signal: AbortSignal.timeout(20000) });
  assert.equal(stream.status, 200);
  const endedStream = stream.text();
  assert.equal((await remove(hostId, second)).status, 200);
  assert.match(await endedStream, /:ok/);
  for (const suffix of ['', '/members', '/comments', '/events', '/chat/keys']) {
    const denied = await fetch(groupUrl + suffix + '?ideas=1', signed(second));
    assert.equal(denied.status, 404, suffix);
  }
  const keyState = await (await fetch(groupUrl + '/chat/keys?ideas=1', signed(hostId))).json();
  assert.equal(keyState.rotationRequired, true);
  assert.equal(keyState.members.length, 2);
  assert.equal((await remove(third, 'me')).status, 200);
  assert.equal((await fetch(groupUrl + '/comments?ideas=1', signed(third))).status, 404);
  const ledger = await Trip.findById(groupTrip._id).orFail();
  assert.equal(ledger.members.length, 1);
  // #43: a departed member keeps their ledger row and account link, marked departed.
  assert.equal(String(ledger.participants[0].userId), String(reporters[1]));
  assert.ok(ledger.participants[0].departedAt instanceof Date);
  assert.equal(String(ledger.participants[0]._id), String(payer));
  assert.equal(ledger.expenses[0].paidBy, String(payer));
  assert.equal(ledger.expenses[0].amount, 50);
  const orphanRequest = await TripJoinRequest.create({ tripId: groupTrip._id, requesterId: reporters[0],
    source: 'fellowship', recruitmentRound: 1, message: 'Can I come?' });
  const { requestAccountDeletion } = await import('../src/services/auth/deletionRequests.js');
  await requestAccountDeletion(hostId, 'Test support flow');
  assert.equal((await fetch(endpoint + '/' + groupTrip._id)).status, 200);
  await User.deleteOne({ _id: departingHost });
  assert.equal((await fetch(endpoint + '/' + groupTrip._id)).status, 404);
  assert.equal((await Trip.findById(groupTrip._id).orFail()).recruitment, 'closed');
  assert.equal((await TripJoinRequest.findById(orphanRequest._id).orFail()).recruitmentClosed, true);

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
