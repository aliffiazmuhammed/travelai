import { z } from 'zod';

/**
 * Account deletion queue walls (#38). Shape only: the service decides whether
 * a request can still be decided and what completion does to the account.
 */

export const DELETION_REQUEST_FILTERS = ['all', 'pending', 'completed', 'rejected'] as const;

export const deletionRequestQuerySchema = z
  .object({
    status: z.enum(DELETION_REQUEST_FILTERS).optional().default('all'),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  })
  .strict();

export type DeletionRequestQueryInput = z.infer<typeof deletionRequestQuerySchema>;

const noteField = z.string().trim().max(1000, 'Keep the note under 1000 characters.');

/** Completing may carry an internal note; nothing else is accepted. */
export const completeDeletionRequestSchema = z
  .object({ note: noteField.optional() })
  .strict();

/** Rejecting must say why, so the next operator and the reply agree. */
export const rejectDeletionRequestSchema = z
  .object({ note: noteField.min(1, 'Add a note that explains the rejection.') })
  .strict();
