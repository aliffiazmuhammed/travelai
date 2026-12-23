import { z } from 'zod';
import { env } from '../config/env.js';

export const capacityLimit = Math.min(8, Math.floor(env.TRIP_MAX_MEMBERS));
const text = (limit: number) => z.string().trim().min(1).max(limit);
const amount = z.number().int().min(0).max(100000000);

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const pace = z.enum(['relaxed', 'balanced', 'active']);
const currency = z.enum(['INR', 'USD', 'EUR', 'GBP']);
const price = z.string().regex(/^\d{1,9}$/).transform(Number).pipe(amount);
export const discoveryFilters = z.object({
  from: month.optional(), to: month.optional(), origin: text(80).regex(/^[^\x00]+$/).optional(),
  interests: text(120).optional(),
  pace: pace.optional(), min: price.optional(), max: price.optional(), currency: currency.optional(),
});
export type DiscoveryFilters = z.infer<typeof discoveryFilters>;

export const ideaFields = z.object({
  title: text(90),
  destination: text(100),
  introduction: text(600),
  origin: text(80).optional(),
  month: month.optional(),
  budget: z.object({
    min: amount, max: amount, currency,
  }).strict().refine(b => b.min <= b.max, 'Check your budget range.').optional(),
  pace: pace.optional(),
  interests: text(120).optional(),
  languages: text(80).optional(),
  flexibleDetails: text(240).optional(),
  capacity: z.number().int().min(2).max(capacityLimit),
}).strict();

export type IdeaFields = z.infer<typeof ideaFields>;
export const createIdea = z.object({ attempt: z.string().uuid(), idea: ideaFields }).strict();
export const editIdea = z.object({ baseRev: z.number().int().positive(), idea: ideaFields }).strict();
