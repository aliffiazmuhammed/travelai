import crypto from 'node:crypto';
import mongoose from 'mongoose';
import AgencyApplication, {
  AGENCY_APPLICATION_LIMITS,
  type AgencyApplicationStatus,
} from '../../models/AgencyApplication.js';
import { AppError } from '../../utils/AppError.js';
import { parsePhoneNumber, PHONE_FORMAT_MESSAGE } from '../../utils/phone.js';
import type {
  CorrectAgencyApplicationInput,
  RequestApplicationCorrectionInput,
} from '../../schemas/agencyApplications.schema.js';
import { recordPlatformAudit } from './audit.js';
import type { ProvisionAgencyInput } from './provisioning.js';

/**
 * Private partner-application tracking (Phase 30 / Issue #17).
 *
 * Reuses `AgencyApplication` rows without creating a user account or workspace.
 * Applicants receive a high-entropy capability token; only its SHA-256 hash is
 * persisted (`select: false`). Every applicant-facing response goes through
 * `projectApplicantStatus`, an explicit allowlist that never exposes internal
 * review notes, admin IDs, workspace IDs, or token hashes.
 */

export const APPLICATION_STATUS_TOKEN_BYTES = 24;
const TOKEN_PATTERN = /^[a-f0-9]{48,128}$/i;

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

export async function verifyApplicationEmail(
  rawToken: unknown
): Promise<ApplicantApplicationStatus> {
  const token = normalizeApplicationStatusToken(rawToken);
  const hash = hashApplicationStatusToken(token);

  const existing = (await AgencyApplication.findOne({ statusTokenHash: hash })
    .select(APPLICANT_SELECT)
    .lean()) as ApplicationStatusSource | null;

  if (!existing) {
    throw new AppError('Application status link not found.', 404);
  }

  if (existing.emailVerifiedAt) {
    return projectApplicantStatus(existing);
  }

  const verifiedAt = new Date();
  const updated = (await AgencyApplication.findOneAndUpdate(
    { statusTokenHash: hash, emailVerifiedAt: null },
    { $set: { emailVerifiedAt: verifiedAt } },
    { new: true }
  )
    .select(APPLICANT_SELECT)
    .lean()) as ApplicationStatusSource | null;

  return projectApplicantStatus(updated ?? { ...existing, emailVerifiedAt: verifiedAt });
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
): Promise<ApplicantApplicationStatus> {
  const token = normalizeApplicationStatusToken(rawToken);
  const hash = hashApplicationStatusToken(token);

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

  const updated = (await AgencyApplication.findOneAndUpdate(
    { statusTokenHash: hash, status: 'pending' },
    { $set: updates },
    { new: true }
  )
    .select(APPLICANT_SELECT)
    .lean()) as ApplicationStatusSource | null;

  if (!updated) {
    const exists = await AgencyApplication.findOne({ statusTokenHash: hash })
      .select('status')
      .lean();
    if (!exists) {
      throw new AppError('Application status link not found.', 404);
    }
    throw new AppError(
      'This application has already been decided and can no longer be edited.',
      409
    );
  }

  return projectApplicantStatus(updated);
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
