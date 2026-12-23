import crypto from 'node:crypto';
import mongoose from 'mongoose';
import AgencyApplication, {
  AGENCY_APPLICATION_LIMITS,
  type AgencyApplicationStatus,
} from '../../models/AgencyApplication.js';
import AgencyEmailVerificationToken from '../../models/AgencyEmailVerificationToken.js';
import User from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import { parsePhoneNumber, PHONE_FORMAT_MESSAGE } from '../../utils/phone.js';
import type {
  CorrectAgencyApplicationInput,
  RequestApplicationCorrectionInput,
} from '../../schemas/agencyApplications.schema.js';
import { appUrl } from '../mail/templates.js';
import { notifyAgencyEmailVerification } from '../mail/notify.js';
import { recordPlatformAudit } from './audit.js';
import type { ProvisionAgencyInput } from './provisioning.js';

/**
 * Private partner-application tracking (Phase 30 / Issue #17) and separate
 * mailbox ownership verification (Phase 34 / Issue #27).
 *
 * The status tracking token is a capability to view status, request a fresh
 * verification email, and submit corrections while pending. It can **never**
 * verify mailbox ownership by itself. Mailbox verification uses a separate
 * short-lived, single-use proof token stored only as a SHA-256 hash and sent
 * exclusively to the submitted email address.
 */

export const APPLICATION_STATUS_TOKEN_BYTES = 24;
export const AGENCY_EMAIL_VERIFICATION_TTL_HOURS = 24;
const VERIFICATION_TTL_MS = AGENCY_EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[a-f0-9]{48,128}$/i;
const PROOF_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const INVALID_VERIFICATION_LINK = 'This email verification link is invalid or has expired.';

export interface ApplicantApplicationStatus {
  name: string;
  email: string;
  phone: string;
  note: string;
  status: AgencyApplicationStatus;
  emailVerified: boolean;
  emailVerifiedAt?: string;
  needsCorrection: boolean;
  correctionNote?: string;
  correctionRequestedAt?: string;
  submittedAt: string;
  decidedAt?: string;
}

export interface ApplicationStatusSource {
  name: string;
  email: string;
  phone: string;
  note?: string;
  status: AgencyApplicationStatus;
  emailVerifiedAt?: Date | null;
  correctionRequestedNote?: string;
  correctionRequestedAt?: Date | null;
  createdAt?: Date;
  decidedAt?: Date | null;
  /** Internal fields — explicitly ignored by `projectApplicantStatus`. */
  _id?: unknown;
  decisionNote?: unknown;
  decidedBy?: unknown;
  agencyId?: unknown;
  ownerUserId?: unknown;
  statusTokenHash?: unknown;
}

export function generateApplicationStatusToken(): string {
  return crypto.randomBytes(APPLICATION_STATUS_TOKEN_BYTES).toString('hex');
}

export function hashApplicationStatusToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim().toLowerCase()).digest('hex');
}

export function mintEmailVerificationToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashEmailVerificationToken(token: string): string {
  return crypto.createHash('sha256').update(String(token || '').trim()).digest('hex');
}

export function normalizeEmailVerificationToken(value: unknown): string {
  const token = typeof value === 'string' ? value.trim() : '';
  if (!PROOF_TOKEN_PATTERN.test(token)) {
    throw new AppError(INVALID_VERIFICATION_LINK, 400);
  }
  return token;
}

export function isEmailVerificationTokenUsable(
  row: { email: string; expiresAt: Date; usedAt?: Date | null; revokedAt?: Date | null },
  currentEmail: string,
  now: Date = new Date()
): boolean {
  if (row.usedAt || row.revokedAt) return false;
  if (row.expiresAt.getTime() <= now.getTime()) return false;
  return row.email.trim().toLowerCase() === currentEmail.trim().toLowerCase();
}

export function canApproveApplication(row: {
  status: AgencyApplicationStatus;
  emailVerifiedAt?: Date | null;
}): boolean {
  return row.status === 'pending' && Boolean(row.emailVerifiedAt);
}

export function normalizeApplicationStatusToken(value: unknown): string {
  const token = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!TOKEN_PATTERN.test(token)) {
    throw new AppError('Application status link not found.', 404);
  }
  return token;
}

function assertPendingForWorkspaceCheck(status: AgencyApplicationStatus): boolean {
  return status === 'approved';
}

/**
 * Explicit invariant helper: only an approved application may ever lead to a
 * provisioned workspace. Pending and rejected applications cannot publish or
 * access traveller groups.
 */
export function canApplicationHoldWorkspace(row: {
  status: AgencyApplicationStatus;
  agencyId?: unknown;
}): boolean {
  return assertPendingForWorkspaceCheck(row.status) && Boolean(row.agencyId);
}

/**
 * Strict allowlist projection for the applicant-facing private status page.
 * Internal `decisionNote`, `decidedBy`, `agencyId`, `ownerUserId`, `_id`, and
 * `statusTokenHash` are never included.
 */
export function projectApplicantStatus(
  row: ApplicationStatusSource
): ApplicantApplicationStatus {
  const needsCorrection =
    row.status === 'pending' && Boolean(row.correctionRequestedAt);
  const correctionNote =
    needsCorrection && typeof row.correctionRequestedNote === 'string'
      ? row.correctionRequestedNote.trim()
      : '';

  return {
    name: String(row.name),
    email: String(row.email),
    phone: String(row.phone),
    note: typeof row.note === 'string' ? row.note : '',
    status: row.status,
    emailVerified: Boolean(row.emailVerifiedAt),
    ...(row.emailVerifiedAt
      ? { emailVerifiedAt: row.emailVerifiedAt.toISOString() }
      : {}),
    needsCorrection,
    ...(correctionNote ? { correctionNote } : {}),
    ...(needsCorrection && row.correctionRequestedAt
      ? { correctionRequestedAt: row.correctionRequestedAt.toISOString() }
      : {}),
    submittedAt: (row.createdAt ?? new Date()).toISOString(),
    ...(row.decidedAt ? { decidedAt: row.decidedAt.toISOString() } : {}),
  };
}

const APPLICANT_SELECT =
  'name email phone note status emailVerifiedAt correctionRequestedNote correctionRequestedAt createdAt decidedAt';

export async function readApplicantStatus(
  rawToken: unknown
): Promise<ApplicantApplicationStatus> {
  const token = normalizeApplicationStatusToken(rawToken);
  const hash = hashApplicationStatusToken(token);

  const row = (await AgencyApplication.findOne({ statusTokenHash: hash })
    .select(APPLICANT_SELECT)
    .lean()) as ApplicationStatusSource | null;

  if (!row) {
    throw new AppError('Application status link not found.', 404);
  }

  return projectApplicantStatus(row);
}

export async function revokeApplicationEmailVerifications(
  applicationId: string | mongoose.Types.ObjectId
): Promise<void> {
  await AgencyEmailVerificationToken.updateMany(
    { applicationId, usedAt: null, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

/**
 * Revokes prior unused proofs and sends a fresh single-use mailbox proof ONLY
 * to the submitted email address. Never returns the raw token to HTTP callers.
 */
export async function issueApplicationEmailVerification(input: {
  applicationId: string | mongoose.Types.ObjectId;
  agencyName: string;
  email: string;
}): Promise<{ expiresAt: Date; sent: boolean }> {
  const email = input.email.trim().toLowerCase();
  const now = new Date();
  await revokeApplicationEmailVerifications(input.applicationId);

  const rawToken = mintEmailVerificationToken();
  const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);
  const record = await AgencyEmailVerificationToken.create({
    applicationId: input.applicationId,
    email,
    tokenHash: hashEmailVerificationToken(rawToken),
    expiresAt,
  });

  const sent = await notifyAgencyEmailVerification({
    applicationId: String(input.applicationId),
    tokenId: String(record._id),
    agencyName: input.agencyName,
    email,
    verifyUrl: appUrl(`/agencies/verify-email/${encodeURIComponent(rawToken)}`),
    expiresHours: AGENCY_EMAIL_VERIFICATION_TTL_HOURS,
  });

  return { expiresAt, sent };
}

/**
 * Triggered from the private status page: sends a fresh verification proof
 * strictly to the email address on file. Tracking alone never verifies email.
 */
export async function resendApplicationEmailVerification(
  rawStatusToken: unknown
): Promise<{ sent: boolean; email: string; expiresAt: string }> {
  const token = normalizeApplicationStatusToken(rawStatusToken);
  const hash = hashApplicationStatusToken(token);

  const existing = (await AgencyApplication.findOne({ statusTokenHash: hash })
    .select(`_id name ${APPLICANT_SELECT}`)
    .lean()) as (ApplicationStatusSource & { _id: mongoose.Types.ObjectId }) | null;

  if (!existing) {
    throw new AppError('Application status link not found.', 404);
  }
  if (existing.status !== 'pending') {
    throw new AppError(
      'This application has already been decided and no longer accepts email verification.',
      409
    );
  }
  if (existing.emailVerifiedAt) {
    throw new AppError('This email address is already verified.', 409);
  }

  const issued = await issueApplicationEmailVerification({
    applicationId: existing._id,
    agencyName: String(existing.name),
    email: String(existing.email),
  });

  return {
    sent: issued.sent,
    email: String(existing.email),
    expiresAt: issued.expiresAt.toISOString(),
  };
}

/**
 * Consumes a separate single-use mailbox proof token to mark `emailVerifiedAt`.
 * Fails on expired, replayed, revoked, rejected, approved, or email-changed rows.
 */
export async function verifyApplicationEmailByProof(
  rawProofToken: unknown
): Promise<ApplicantApplicationStatus> {
  const proofToken = normalizeEmailVerificationToken(rawProofToken);
  const now = new Date();
  const tokenRow = await AgencyEmailVerificationToken.findOne({
    tokenHash: hashEmailVerificationToken(proofToken),
    usedAt: null,
    revokedAt: null,
    expiresAt: { $gt: now },
  }).select('_id applicationId email expiresAt usedAt revokedAt');

  if (!tokenRow) {
    throw new AppError(INVALID_VERIFICATION_LINK, 400);
  }

  const application = (await AgencyApplication.findById(tokenRow.applicationId)
    .select(`_id ${APPLICANT_SELECT}`)
    .lean()) as (ApplicationStatusSource & { _id: mongoose.Types.ObjectId }) | null;

  if (
    !application ||
    application.status !== 'pending' ||
    !isEmailVerificationTokenUsable(tokenRow, String(application.email), now)
  ) {
    throw new AppError(INVALID_VERIFICATION_LINK, 400);
  }

  const claimed = await AgencyEmailVerificationToken.findOneAndUpdate(
    {
      _id: tokenRow._id,
      usedAt: null,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { usedAt: new Date() } },
    { new: true }
  );
  if (!claimed) {
    throw new AppError(INVALID_VERIFICATION_LINK, 400);
  }

  const verifiedAt = new Date();
  const updated = (await AgencyApplication.findOneAndUpdate(
    {
      _id: application._id,
      status: 'pending',
      email: String(application.email).trim().toLowerCase(),
    },
    { $set: { emailVerifiedAt: verifiedAt } },
    { new: true }
  )
    .select(APPLICANT_SELECT)
    .lean()) as ApplicationStatusSource | null;

  if (!updated) {
    throw new AppError(INVALID_VERIFICATION_LINK, 400);
  }

  return projectApplicantStatus(updated);
}

function normalizeNamePatch(value: string): string {
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > AGENCY_APPLICATION_LIMITS.name) {
    throw new AppError(
      `Agency name must be 2 to ${AGENCY_APPLICATION_LIMITS.name} characters.`,
      400
    );
  }
  return name;
}

function normalizePhonePatch(value: string): string {
  const parsed = parsePhoneNumber(value.trim());
  if (!parsed) throw new AppError(PHONE_FORMAT_MESSAGE, 400);
  return parsed.e164;
}

export async function submitApplicantCorrection(
  rawToken: unknown,
  input: CorrectAgencyApplicationInput
): Promise<ApplicantApplicationStatus & { verificationResent?: boolean }> {
  const token = normalizeApplicationStatusToken(rawToken);
  const hash = hashApplicationStatusToken(token);

  const existing = (await AgencyApplication.findOne({ statusTokenHash: hash })
    .select(`_id ${APPLICANT_SELECT}`)
    .lean()) as (ApplicationStatusSource & { _id: mongoose.Types.ObjectId }) | null;

  if (!existing) {
    throw new AppError('Application status link not found.', 404);
  }
  if (existing.status !== 'pending') {
    throw new AppError(
      'This application has already been decided and can no longer be edited.',
      409
    );
  }

  const updates: Record<string, unknown> = {
    correctionRequestedAt: null,
    correctionRequestedNote: '',
  };

  if (input.name !== undefined) {
    updates.name = normalizeNamePatch(input.name);
  }
  if (input.phone !== undefined) {
    updates.phone = normalizePhonePatch(input.phone);
  }
  if (input.note !== undefined) {
    updates.note = input.note.trim().slice(0, AGENCY_APPLICATION_LIMITS.note);
  }

  let emailChanged = false;
  if (input.email !== undefined) {
    const nextEmail = input.email.trim().toLowerCase();
    if (nextEmail !== String(existing.email).trim().toLowerCase()) {
      if (await User.exists({ email: nextEmail, accountType: 'agency' })) {
        throw new AppError(
          'This email already has an agency workspace. Sign in instead, or use a different email.',
          409
        );
      }
      updates.email = nextEmail;
      updates.emailVerifiedAt = null;
      emailChanged = true;
    }
  }

  let updated: (ApplicationStatusSource & { _id: mongoose.Types.ObjectId }) | null;
  try {
    updated = (await AgencyApplication.findOneAndUpdate(
      { _id: existing._id, status: 'pending' },
      { $set: updates },
      { new: true }
    )
      .select(`_id ${APPLICANT_SELECT}`)
      .lean()) as (ApplicationStatusSource & { _id: mongoose.Types.ObjectId }) | null;
  } catch (error: any) {
    if (error?.code === 11000) {
      throw new AppError(
        'Another pending application already uses this email address.',
        409
      );
    }
    throw error;
  }

  if (!updated) {
    throw new AppError(
      'This application has already been decided and can no longer be edited.',
      409
    );
  }

  let verificationResent = false;
  if (emailChanged) {
    const issued = await issueApplicationEmailVerification({
      applicationId: updated._id,
      agencyName: String(updated.name),
      email: String(updated.email),
    });
    verificationResent = issued.sent;
  }

  return {
    ...projectApplicantStatus(updated),
    ...(emailChanged ? { verificationResent } : {}),
  };
}

/**
 * Platform admin asks a pending applicant for changes without declining the
 * application or exposing internal reviewer notes.
 */
export async function requestApplicationCorrection(
  id: unknown,
  actorId: string,
  input: RequestApplicationCorrectionInput,
  client?: ProvisionAgencyInput['client']
): Promise<ApplicantApplicationStatus & { _id: string }> {
  const applicationId = String(id ?? '').trim();
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new AppError('Application not found.', 404);
  }

  const note = input.note.trim().slice(0, AGENCY_APPLICATION_LIMITS.correctionNote);
  if (note.length < 5) {
    throw new AppError('Describe what the applicant should update.', 400);
  }

  const requestedAt = new Date();
  const updated = (await AgencyApplication.findOneAndUpdate(
    { _id: applicationId, status: 'pending' },
    {
      $set: {
        correctionRequestedNote: note,
        correctionRequestedAt: requestedAt,
      },
    },
    { new: true }
  )
    .select(`${APPLICANT_SELECT}`)
    .lean()) as (ApplicationStatusSource & { _id: mongoose.Types.ObjectId }) | null;

  if (!updated) {
    if (!(await AgencyApplication.exists({ _id: applicationId }))) {
      throw new AppError('That application no longer exists.', 404);
    }
    throw new AppError('Only pending applications can request corrections.', 409);
  }

  await recordPlatformAudit({
    actorId,
    action: 'agency.application_correction_requested',
    targetType: 'agency_application',
    targetId: applicationId,
    metadata: {
      name: updated.name,
      email: updated.email,
      correctionRequested: true,
    },
    ...client,
  });

  return {
    _id: String(updated._id),
    ...projectApplicantStatus(updated),
  };
}
