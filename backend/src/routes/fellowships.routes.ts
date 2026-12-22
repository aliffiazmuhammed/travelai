import User from '../models/User.js';
import { travelStyleSchema } from '../schemas/travelStyle.js';
import { z } from 'zod';
import { blockUser, sentIntroductions } from '../services/gallery/joinRequests.js';
import { invitationForRequest, listInvitations, readInvitation, setRecruitment } from '../services/invitations.js';
import { Router } from 'express';
import { env } from '../config/env.js';
import { attachPersonalIfPresent, protectPersonal } from '../middleware/auth.middleware.js';
import { capacityLimit, createIdea, editIdea, discoveryFilters } from '../schemas/fellowship.schema.js';
import { reviseIdea, saveNewIdea } from '../services/fellowships.js';
import type { AuthenticatedRequest } from '../types/index.js';
import { catchAsync } from '../utils/catchAsync.js';

const router = Router();
const enabled = () => env.ENABLE_FELLOWSHIP_CREATION && capacityLimit >= 2;
router.get('/config', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({
    enabled: enabled(), recruitment: env.ENABLE_FELLOWSHIP_RECRUITMENT,
    navigation: env.ENABLE_FELLOWSHIP_NAVIGATION, capacityLimit,
  });
});
router.get('/me/introductions', protectPersonal, catchAsync(async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'no-store');
  const query = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }).strict().safeParse(req.query);
  if (!query.success) return res.status(400).json({ error: 'Invalid page.' });
  return res.json(await sentIntroductions(String(req.userId), query.data.page));
}));

// Profile preferences remain editable during recruitment rollback.
router.get('/me/style', protectPersonal, catchAsync(async (req: AuthenticatedRequest, res) => {
  const user = await User.findById(req.userId).select('travelStyle').lean();
  const style = travelStyleSchema.safeParse(user?.travelStyle);
  return res.set('Cache-Control', 'no-store').json({ style: style.success ? style.data : null });
}));
router.put('/me/style', protectPersonal, catchAsync(async (req: AuthenticatedRequest, res) => {
  const input = travelStyleSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: input.error.issues[0].message });
  const saved = await User.updateOne({ _id: req.userId, accountType: 'personal', status: 'active' },
    { $set: { travelStyle: input.data } });
  if (!saved.matchedCount) return res.status(404).json({ error: 'Account unavailable.' });
  return res.set('Cache-Control', 'no-store').json({ style: input.data });
}));
const discovery = discoveryFilters.extend({
  q: z.string().trim().max(100).regex(/^[^\x00]*$/).default(''),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
}).strict().refine(f => (!f.from || !f.to || f.from <= f.to)
  && (f.min === undefined || f.max === undefined || f.min <= f.max)
  && (!!f.currency === (f.min !== undefined || f.max !== undefined)));
router.get('/', attachPersonalIfPresent, catchAsync(async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'no-store');
  const input = discovery.safeParse(req.query);
  if (!input.success) return res.status(400).json({ error: 'Invalid search or page.' });
  const { q, page, limit, ...filters } = input.data;
  return res.json(await listInvitations(q, page, limit, req.userId ? String(req.userId) : undefined, filters));
}));
router.get('/:id', attachPersonalIfPresent, catchAsync(async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json(await readInvitation(String(req.params.id), req.userId ? String(req.userId) : undefined));
}));
router.post('/:id/block-host', protectPersonal, catchAsync(async (req: AuthenticatedRequest, res) => {
  const invitation = await invitationForRequest(String(req.params.id));
  const owner = invitation?.members.find(member => member.role === 'owner');
  if (!owner || invitation?.handle !== req.body?.handle) {
    return res.status(404).json({ error: 'Invitation unavailable.' });
  }
  await blockUser(String(req.userId), String(owner.userId));
  return res.json({ success: true });
}));
const baseRev = z.number().int().positive();
const publication = z.union([
  z.object({ baseRev, open: z.boolean() }).strict().transform(input => ({
    baseRev: input.baseRev, action: input.open ? 'open' as const : 'pause' as const,
  })),
  z.object({ baseRev, action: z.enum(['open', 'pause', 'renew', 'close']) }).strict(),
]);
router.post('/:id/recruitment', protectPersonal, catchAsync(async (req: AuthenticatedRequest, res) => {
  const input = publication.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: 'Invalid publication request.' });
  return res.json(await setRecruitment(String(req.params.id), String(req.userId), input.data.baseRev, input.data.action));
}));
router.use((_req, res, next) => {
  if (enabled()) return next();
  res.status(404).json({ error: 'Fellowship creation is paused.' });
});
router.post('/', protectPersonal, catchAsync(async (req: AuthenticatedRequest, res) => {
  const input = createIdea.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: input.error.issues[0].message });
  const { attempt, idea } = input.data;
  return res.json(await saveNewIdea(String(req.userId), attempt, idea));
}));
router.patch('/:id', protectPersonal, catchAsync(async (req: AuthenticatedRequest, res) => {
  const input = editIdea.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: input.error.issues[0].message });
  const { baseRev, idea } = input.data;
  return res.json(await reviseIdea(String(req.params.id), String(req.userId), baseRev, idea));
}));
export default router;
