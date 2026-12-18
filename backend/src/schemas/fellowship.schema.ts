import { z } from 'zod';
import { env } from '../config/env.js';

export const capacityLimit = Math.min(8, Math.floor(env.TRIP_MAX_MEMBERS));
const text = (limit: number) => z.string().trim().min(1).max(limit);
const amount = z.number().int().min(0).max(100000000);

export const ideaFields = z.object({
  title: text(90),
  destination: text(100),
  introduction: text(600),
  origin: text(80).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  budget: z.object({
    min: amount, max: amount, currency: z.enum(['INR', 'USD', 'EUR', 'GBP']),
  }).strict().refine(b => b.min <= b.max, 'Check your budget range.').optional(),
  pace: z.enum(['relaxed', 'balanced', 'active']).optional(),
  interests: text(120).optional(),
  languages: text(80).optional(),
  flexibleDetails: text(240).optional(),
  capacity: z.number().int().min(2).max(capacityLimit),
}).strict();

export type IdeaFields = z.infer<typeof ideaFields>;
export const createIdea = z.object({ attempt: z.string().uuid(), idea: ideaFields }).strict();
export const editIdea = z.object({ baseRev: z.number().int().positive(), idea: ideaFields }).strict();
