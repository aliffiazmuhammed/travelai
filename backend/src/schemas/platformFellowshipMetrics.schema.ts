import { z } from 'zod';

/**
 * Fellowship funnel report query (#41). Shape only: the service decides what
 * a valid range is, because the CLI script shares those rules.
 */
const dateField = z.string().trim().max(40, 'Use a date like 2026-12-01.');

export const fellowshipMetricsQuerySchema = z
  .object({
    from: dateField.optional(),
    to: dateField.optional(),
  })
  .strict();

export type FellowshipMetricsQueryInput = z.infer<typeof fellowshipMetricsQuerySchema>;
