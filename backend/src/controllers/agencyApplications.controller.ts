import { Request, Response } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import {
  applicationStatusTokenParamSchema,
  correctAgencyApplicationSchema,
  emailVerificationTokenParamSchema,
  submitAgencyApplicationSchema,
} from '../schemas/agencyApplications.schema.js';
import { submitAgencyApplication } from '../services/platform/applications.js';
import {
  readApplicantStatus,
  resendApplicationEmailVerification,
  submitApplicantCorrection,
  verifyApplicationEmailByProof,
} from '../services/platform/applicationTracking.js';

/**
 * Public "join as an agency" write (PA6), private token-scoped status tracking
 * (Phase 30 / Issue #17), and separate mailbox proof verification (Phase 34 /
 * Issue #27).
 *
 * The tracking token can inspect status, request a fresh verification email,
 * and submit corrections while pending. It can NEVER mark an email verified —
 * only the single-use proof token sent to the mailbox can do that.
 */
export const submitAgencyApplicationHandler = catchAsync(
  async (req: Request, res: Response) => {
    const body = submitAgencyApplicationSchema.parse(req.body);
    const receipt = await submitAgencyApplication(body);
    res.status(201).json({
      success: true,
      message: 'Application received. Check your email to verify your address.',
      ...receipt,
    });
  }
);

export const getAgencyApplicationStatusHandler = catchAsync(
  async (req: Request, res: Response) => {
    const { token } = applicationStatusTokenParamSchema.parse(req.params);
    const application = await readApplicantStatus(token);
    res.status(200).json({ success: true, application });
  }
);

export const resendAgencyEmailVerificationHandler = catchAsync(
  async (req: Request, res: Response) => {
    const { token } = applicationStatusTokenParamSchema.parse(req.params);
    const result = await resendApplicationEmailVerification(token);
    res.status(200).json({
      success: true,
      message: result.sent
        ? `A fresh verification link was sent to ${result.email}.`
        : 'Verification link generated; email delivery is not configured in this environment.',
      ...result,
    });
  }
);

export const confirmAgencyEmailVerificationHandler = catchAsync(
  async (req: Request, res: Response) => {
    const { token } = emailVerificationTokenParamSchema.parse(req.params);
    const application = await verifyApplicationEmailByProof(token);
    res.status(200).json({
      success: true,
      message: 'Email address verified.',
      application,
    });
  }
);

export const updateAgencyApplicationHandler = catchAsync(
  async (req: Request, res: Response) => {
    const { token } = applicationStatusTokenParamSchema.parse(req.params);
    const body = correctAgencyApplicationSchema.parse(req.body ?? {});
    const application = await submitApplicantCorrection(token, body);
    res.status(200).json({
      success: true,
      message: application.verificationResent !== undefined
        ? 'Your updates were saved. Please verify your new email address.'
        : 'Your application updates have been saved.',
      application,
    });
  }
);
