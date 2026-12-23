import { z } from 'zod';
import {
  AGENCY_APPLICATION_LIMITS,
  AGENCY_APPLICATION_STATUSES,
} from '../models/AgencyApplication.js';
import { isPhoneNumber, PHONE_FORMAT_MESSAGE } from '../utils/phone.js';

/**
 * Public agency-application walls.
 *
 * The form is an anonymous write, so `.strict()` is deliberate: an unknown key
 * is a client bug, not something to silently drop. `website` is the honeypot —
 * present so a bot can fill it, invisible in the real form, and quietly
 * accepted by the service without writing anything.
 *
 * Phone must be E.164 with a country code the shared phone table knows; the
 * service canonicalises it before the write.
 */
export const submitAgencyApplicationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Tell us the agency name.')
      .max(
        AGENCY_APPLICATION_LIMITS.name,
        `Keep the agency name under ${AGENCY_APPLICATION_LIMITS.name} characters.`
      ),
    phone: z
      .string()
      .trim()
      .min(1, 'Enter a phone number we can reach you on.')
      .max(20)
      .refine(isPhoneNumber, PHONE_FORMAT_MESSAGE),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Enter an email address we can reply to.')
      .max(
        AGENCY_APPLICATION_LIMITS.email,
        `Keep the email under ${AGENCY_APPLICATION_LIMITS.email} characters.`
      ),
    note: z
      .string()
      .trim()
      .max(
        AGENCY_APPLICATION_LIMITS.note,
        `Keep the note under ${AGENCY_APPLICATION_LIMITS.note} characters.`
      )
      .optional(),
    website: z.string().max(200).optional(),
  })
  .strict();

export type SubmitAgencyApplicationInput = z.infer<
  typeof submitAgencyApplicationSchema
>;

export const AGENCY_APPLICATION_FILTERS = ['pending', 'approved', 'rejected', 'all'] as const;

/**
 * Admin queue query. `status` defaults to `pending`: the queue exists to be
 * emptied, and the history tabs are one click away.
 */
export const agencyApplicationListQuerySchema = z
  .object({
    status: z.enum(AGENCY_APPLICATION_FILTERS).optional().default('pending'),
    q: z.string().trim().max(120, 'Search is limited to 120 characters.').optional().default(''),
    page: z.coerce.number().int().min(1).max(10000).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  })
  .strict();

export type AgencyApplicationListQuery = z.infer<
  typeof agencyApplicationListQuerySchema
>;

export const rejectAgencyApplicationSchema = z
  .object({
    note: z
      .string()
      .trim()
      .max(
        AGENCY_APPLICATION_LIMITS.decisionNote,
        `Keep the note under ${AGENCY_APPLICATION_LIMITS.decisionNote} characters.`
      )
      .optional()
      .default(''),
  })
  .strict();

export type RejectAgencyApplicationInput = z.infer<
  typeof rejectAgencyApplicationSchema
>;

export const requestApplicationCorrectionSchema = z
  .object({
    note: z
      .string()
      .trim()
      .min(5, 'Describe what the applicant should update.')
      .max(
        AGENCY_APPLICATION_LIMITS.correctionNote,
        `Keep the correction note under ${AGENCY_APPLICATION_LIMITS.correctionNote} characters.`
      ),
  })
  .strict();

export type RequestApplicationCorrectionInput = z.infer<
  typeof requestApplicationCorrectionSchema
>;

export const applicationStatusTokenParamSchema = z
  .object({
    token: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-f0-9]{48,128}$/, 'Invalid application status link.'),
  })
  .strict();

export const emailVerificationTokenParamSchema = z
  .object({
    token: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{32,128}$/, 'Invalid verification link.'),
  })
  .strict();

export const correctAgencyApplicationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Tell us the agency name.')
      .max(
        AGENCY_APPLICATION_LIMITS.name,
        `Keep the agency name under ${AGENCY_APPLICATION_LIMITS.name} characters.`
      )
      .optional(),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Enter an email address we can reply to.')
      .max(
        AGENCY_APPLICATION_LIMITS.email,
        `Keep the email under ${AGENCY_APPLICATION_LIMITS.email} characters.`
      )
      .optional(),
    phone: z
      .string()
      .trim()
      .min(1, 'Enter a phone number we can reach you on.')
      .max(20)
      .refine(isPhoneNumber, PHONE_FORMAT_MESSAGE)
      .optional(),
    note: z
      .string()
      .trim()
      .max(
        AGENCY_APPLICATION_LIMITS.note,
        `Keep the note under ${AGENCY_APPLICATION_LIMITS.note} characters.`
      )
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.email !== undefined ||
      value.phone !== undefined ||
      value.note !== undefined,
    { message: 'Provide at least one field to update.' }
  );

export type CorrectAgencyApplicationInput = z.infer<
  typeof correctAgencyApplicationSchema
>;

/** Re-exported so the admin schema consumers share one status vocabulary. */
export { AGENCY_APPLICATION_STATUSES };
