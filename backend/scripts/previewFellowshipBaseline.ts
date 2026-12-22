// Local preview only. No real authentication, database, or outbound API requests.
import express from 'express';
import { resolve } from 'node:path';
import { baseline } from './fellowshipFixtures.js';
import { projectPublicTrip } from '../src/services/collab/publicTrip.js';
import Trip from '../src/models/Trip.js';
import { sanitizeTripFor } from '../src/utils/sanitizeTrip.js';
import { createIdea, editIdea } from '../src/schemas/fellowship.schema.js';
import { createHash } from 'node:crypto';

const app = express();
const dist = resolve('../frontend/dist');
const { shared, host, applicant } = baseline();
const user = process.env.PREVIEW_APPLICANT === '1'
  ? { _id: String(applicant), name: 'Fixture Walker', label: 'Fixture Walker', email: 'walker@example.test' }
  : { _id: String(host), name: 'Fixture Host', label: 'Fixture Host', email: 'host@example.test' };
const draft = new Trip({
  _id: '000000000000000000000002', userId: host, isIdeaDraft: true, title: 'Open weekend',
  fellowship: { destination: 'Coorg', introduction: 'Easy walks and coffee', capacity: 4 },
  recruitment: process.env.PREVIEW_OPEN === '1' ? 'open' : undefined,
  createdAt: new Date('2026-01-01'),
});
await draft.validate();
const detail = { ...sanitizeTripFor(Trip.hydrate(draft.toObject()), 'owner'), role: 'owner' };
const ideas = new Map<string, Record<string, unknown>>([[draft.id as string, detail]]);
app.use('/api', (_req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'X-Client, Authorization, Content-Type');
  if (_req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});
app.get('/api/auth/me', (req, res) => {
  if (process.env.PREVIEW_GUEST === '1' && !req.headers.cookie?.includes('fixture=' + user._id) && !req.headers.authorization) {
    res.status(401).json({ success: false });
    return;
  }
  res.json({ success: true, user });
});
// Expo web needs a synthetic session before its private routes can mount.
app.post('/api/auth/signin', (_req, res) => {
  res.cookie('fixture', user._id, { httpOnly: true, sameSite: 'strict' }).json({ success: true, user, token: 'preview-only' });
});
// Memory-only UI preview. The separate integration suite exercises actual writes.
app.get('/api/fellowships/config', (_req, res) => { res.json({ enabled: true, recruitment: true, navigation: true, capacityLimit: 8 }); });
app.post('/api/fellowships/:id/recruitment', express.json(), (req, res) => {
  const row = ideas.get(req.params.id);
  if (!row || row.rev !== req.body.baseRev) { res.sendStatus(409); return; }
  const action = req.body.action ?? (req.body.open ? 'open' : 'pause');
  const patch = { rev: req.body.baseRev + 1,
    recruitment: action === 'close' ? 'closed' : action === 'pause' ? 'paused' : 'open' };
  Object.assign(row, patch);
  res.json(patch);
});
app.get('/api/fellowships', (req, res) => {
  const q = String(req.query.q ?? '').toLowerCase();
  const items = [...ideas.entries()].flatMap(([id, row]) => {
    const pitch = row.fellowship as { destination: string; introduction: string; capacity: number };
    if (row.recruitment !== 'open' || !pitch.destination.toLowerCase().includes(q)) return [];
    return [{ id, title: row.title, ...pitch, handle: 'trail_host', occupancy: 1 }];
  });
  res.json({ items, hasMore: false });
});
app.get('/api/fellowships/:id', (req, res) => {
  const row = ideas.get(req.params.id);
  if (row?.recruitment !== 'open') { res.sendStatus(404); return; }
  res.json({ ...row.fellowship as object, title: row.title, handle: 'trail_host', occupancy: 1 });
});
app.post('/api/fellowships', express.json(), async (req, res) => {
  const { idea: { title, ...fellowship }, attempt } = createIdea.parse(req.body);
  const id = createHash('sha256').update(attempt).digest('hex').slice(0, 24);
  const row = new Trip({ _id: id, userId: host, title, fellowship, isIdeaDraft: true, createdAt: new Date() });
  await row.validate();
  if (!ideas.has(id)) ideas.set(id, { ...sanitizeTripFor(row, 'owner'), role: 'owner' });
  res.json({ id, rev: row.rev });
});
app.patch('/api/fellowships/:id', express.json(), (req, res) => {
  const { idea: { title, ...fellowship }, baseRev } = editIdea.parse(req.body);
  const row = ideas.get(req.params.id);
  if (!row || row.rev !== baseRev) { res.sendStatus(409); return; }
  Object.assign(row, { title, fellowship, rev: baseRev + 1 });
  res.json({ id: req.params.id, rev: row.rev });
});
const introductions = process.env.PREVIEW_QUEUE === '1' ? [
  { _id: 'first', requester: { label: 'Mira Rao', handle: 'mira_walks' }, message: 'I love quiet trails and can join on Saturday.' },
  { _id: 'second', requester: { label: 'Dev Roy', handle: 'dev_roams' }, message: 'I’m free on Sunday and would love to explore Coorg.' },
] : [];
app.get('/api/itinerary/:id/join-requests', (_req, res) => {
  res.json({ success: true, requests: introductions });
});
app.post('/api/itinerary/:id/join-requests/:requestId/:decision', (req, res) => {
  const index = introductions.findIndex(item => item._id === req.params.requestId);
  const trip = ideas.get(req.params.id);
  if (!trip || index < 0 || req.query.ideas !== '1') { res.sendStatus(404); return; }
  const [request] = introductions.splice(index, 1);
  if (req.params.decision === 'approve') {
    trip.members = [...trip.members as object[], { userId: request._id, role: 'commenter' }];
    trip.rev = Number(trip.rev) + 1;
  }
  res.json({ success: true, request });
});
const receipts = new Map<string, { _id: string; message: string; status: string; createdAt: string }>();
app.get('/api/itinerary/:id/join-request', (req, res) => {
  res.json({ success: true, request: receipts.get(req.params.id) ?? null,
    isMember: user._id === String(host), isOwner: user._id === String(host), joinable: true });
});
app.post('/api/itinerary/:id/join-request', express.json(), (req, res) => {
  if (receipts.get(req.params.id)?.status === 'pending') { res.sendStatus(409); return; }
  const request = { _id: 'preview', message: req.body.message, status: 'pending', createdAt: new Date().toISOString() };
  receipts.set(req.params.id, request);
  res.status(201).json({ success: true, request });
});
app.delete('/api/itinerary/:id/join-request', (req, res) => {
  const request = receipts.get(req.params.id);
  if (!request) { res.sendStatus(404); return; }
  request.status = 'withdrawn';
  res.json({ success: true, request });
});
app.get('/api/itinerary', (req, res) => {
  res.json(req.query.ideas === '1' ? [...ideas.values()] : []);
});
app.get('/api/itinerary/:id', (req, res) => {
  if (req.query.ideas === '1' && ideas.has(req.params.id)) res.json(ideas.get(req.params.id));
  else res.sendStatus(404);
});
app.get('/api/itinerary/shared/fixture-link', (_req, res) => {
  res.json({ success: true, ...projectPublicTrip(shared) });
});
app.use('/api', (_req, res) => { res.sendStatus(404); });
app.use(express.static(dist));
app.use((_req, res) => { res.sendFile(resolve(dist, 'index.html')); });
app.listen(5058, '127.0.0.1', () => {
  console.log('Fixture preview at http://127.0.0.1:5058/shared/fixture-link');
});
