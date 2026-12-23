import { Request, Response } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import {
  applicationStatusTokenParamSchema,
  correctAgencyApplicationSchema,
  submitAgencyApplicationSchema,
} from '../schemas/agencyApplications.schema.js';
import { submitAgencyApplication } from '../services/platform/applications.js';
import {
  readApplicantStatus,
  submitApplicantCorrection,
  verifyApplicationEmail,
} from '../services/platform/applicationTracking.js';

/**
 * Public "join as an agency" write (PA6) and private token-scoped status
 * tracking (Phase 30 / Issue #17).
 *
 * Anonymous by design: no session, no account, no tenant. The applicant gets a
 * receipt containing a high-entropy status link token so they can verify their
 * email, check review status, and submit corrections while pending. Nothing is
 * ever listed publicly.
 */
export const submitAgencyApplicationHandler = catchAsync(
  async (req: Request, res: Response) => {
    const body = submitAgencyApplicationSchema.parse(req.body);
    const receipt = await submitAgencyApplication(body);
    res.status(201).json({
      success: true,
      message: 'Application received. A real person reads every one.',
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

export const verifyAgencyApplicationEmailHandler = catchAsync(
  async (req: Request, res: Response) => {
    const { token } = applicationStatusTokenParamSchema.parse(req.params);
    const application = await verifyApplicationEmail(token);
    res.status(200).json({
      success: true,
      message: 'Email verified.',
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
      message: 'Your application updates have been saved.',
      application,
    });
  }
);
