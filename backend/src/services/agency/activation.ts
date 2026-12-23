import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Agency, { type IAgency } from '../../models/Agency.js';
import AgencyActivationToken from '../../models/AgencyActivationToken.js';
import AgencyApplication from '../../models/AgencyApplication.js';
import AgencyMember from '../../models/AgencyMember.js';
import User, { type IUser } from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import { assertPasswordPolicy } from '../auth/passwordPolicy.js';
import { signSessionForAccount } from '../auth/realm.js';
import { recordPlatformAudit } from '../platform/audit.js';
import type { ProvisionAgencyInput } from '../platform/provisioning.js';
import type { AgencyRole } from './access.js';
import { recordAgencyAudit } from './audit.js';
import type { AgencySigninResult } from './auth.js';

/**
 * Approved partner activation links (Phase 31 / Issue #18).
 *
 * Replaces reusable temporary passwords for self-applied partners with a
 * single-use, time-limited capability link. Existing agency tenants keep
 * signing in via `/agency/login` with no behavioral change.
 */

export const AGENCY_ACTIVATION_TTL_HOURS = 48;
const TTL_MS = AGENCY_ACTIVATION_TTL_HOURS * 60 * 60 * 1000;
const INVALID_ACTIVATION_LINK = 'This activation link is invalid or has expired.';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export interface IssuedAgencyActivation {
  rawToken: string;
  activationPath: string;
  expiresAt: Date;
}

export interface AgencyActivationPreview {
  agencyName: string;
  workspace: string;
  email: string;
  expiresAt: string;
}

export function mintActivationToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashActivationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(String(rawToken || '').trim()).digest('hex');
}

export function buildActivationPath(rawToken: string): string {
  return `/agency/activate/${encodeURIComponent(rawToken)}`;
}

export function isActivationTokenUsable(
  row: { expiresAt: Date; usedAt?: Date | null; revokedAt?: Date | null },
  now: Date = new Date()
): boolean {
  if (row.usedAt) return false;
  if (row.revokedAt) return false;
  return row.expiresAt.getTime() > now.getTime();
}

export function projectActivationPreview(input: {
  agency: { name: string; slug: string };
  user: { email: string };
  expiresAt: Date;
}): AgencyActivationPreview {
  return {
    agencyName: String(input.agency.name),
    workspace: String(input.agency.slug),
    email: String(input.user.email),
    expiresAt: input.expiresAt.toISOString(),
  };
}

function normalizeToken(rawToken: unknown): string {
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!TOKEN_PATTERN.test(token)) {
    throw new AppError(INVALID_ACTIVATION_LINK, 400);
  }
  return token;
}

/**
 * Revokes any prior unused activation link for this owner/tenant and issues a
 * fresh 48-hour single-use link. Safe to call on initial approval and resend.
 */
export async function issueAgencyActivationToken(input: {
  agencyId: string;
  userId: string;
  createdBy?: string;
}): Promise<IssuedAgencyActivation> {
  const now = new Date();
  await AgencyActivationToken.updateMany(
    {
      agencyId: input.agencyId,
      userId: input.userId,
      usedAt: null,
      revokedAt: null,
    },
    { $set: { revokedAt: now } }
  );

  const rawToken = mintActivationToken();
  const expiresAt = new Date(now.getTime() + TTL_MS);

  await AgencyActivationToken.create({
    agencyId: input.agencyId,
    userId: input.userId,
    tokenHash: hashActivationToken(rawToken),
    expiresAt,
    createdBy: input.createdBy ?? null,
  });

  return {
    rawToken,
    activationPath: buildActivationPath(rawToken),
    expiresAt,
  };
}

async function resolveActivationTarget(tokenRow: {
  agencyId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
}): Promise<{ agency: IAgency; user: IUser; role: AgencyRole }> {
  const [agency, user, membership] = await Promise.all([
    Agency.findById(tokenRow.agencyId),
    User.findById(tokenRow.userId),
    AgencyMember.findOne({ agencyId: tokenRow.agencyId, userId: tokenRow.userId })
      .select('role')
      .lean(),
  ]);

  if (!agency || agency.status !== 'active') {
    throw new AppError(INVALID_ACTIVATION_LINK, 400);
  }
  if (
    !user ||
    user.accountType !== 'agency' ||
    user.status !== 'active' ||
    String(user.agencyId) !== String(agency._id)
  ) {
    throw new AppError(INVALID_ACTIVATION_LINK, 400);
  }
  if (!membership) {
    throw new AppError(INVALID_ACTIVATION_LINK, 400);
  }

  return { agency, user, role: membership.role as AgencyRole };
}

/**
 * Read-only preflight for `/agency/activate/:token`. Never consumes the token
 * so page reloads or link previews cannot burn it.
 */
export async function inspectAgencyActivationToken(
  rawToken: unknown
): Promise<AgencyActivationPreview> {
  const token = normalizeToken(rawToken);
  const now = new Date();
  const tokenRow = await AgencyActivationToken.findOne({
    tokenHash: hashActivationToken(token),
    usedAt: null,
    revokedAt: null,
    expiresAt: { $gt: now },
  }).select('agencyId userId expiresAt usedAt revokedAt');

  if (!tokenRow || !isActivationTokenUsable(tokenRow, now)) {
    throw new AppError(INVALID_ACTIVATION_LINK, 400);
  }

  const { agency, user } = await resolveActivationTarget(tokenRow);
  return projectActivationPreview({
    agency,
    user,
    expiresAt: tokenRow.expiresAt,
  });
}

/**
 * Consumes a single-use activation link, sets the owner's chosen password,
 * clears `mustChangePassword`, bumps `tokenVersion`, and returns an agency
 * realm session. Password policy errors run *before* claiming the token so a
 * weak password typo never burns the link.
 */
export async function activateAgencyAccount(input: {
  rawToken: unknown;
  password: unknown;
  name?: unknown;
}): Promise<AgencySigninResult> {
  const token = normalizeToken(input.rawToken);
  const password = String(input.password ?? '');
  assertPasswordPolicy(password);

  const now = new Date();
  const tokenRow = await AgencyActivationToken.findOne({
    tokenHash: hashActivationToken(token),
    usedAt: null,
    revokedAt: null,
    expiresAt: { $gt: now },
  }).select('_id agencyId userId expiresAt usedAt revokedAt');

  if (!tokenRow || !isActivationTokenUsable(tokenRow, now)) {
    throw new AppError(INVALID_ACTIVATION_LINK, 400);
  }

  const { agency, user, role } = await resolveActivationTarget(tokenRow);
  const displayName =
    typeof input.name === 'string' && input.name.trim()
      ? input.name.trim().slice(0, 40)
      : undefined;

  assertPasswordPolicy(password, {
    email: user.email,
    name: displayName ?? user.name,
  });

  const claimed = await AgencyActivationToken.findOneAndUpdate(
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
    throw new AppError(INVALID_ACTIVATION_LINK, 400);
  }

  const hashedPassword = await bcrypt.hash(password, 12);
  const updatedUser = await User.findOneAndUpdate(
    {
      _id: user._id,
      accountType: 'agency',
      agencyId: agency._id,
      status: 'active',
    },
    {
      $set: {
        password: hashedPassword,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
        lastLoginAt: new Date(),
        ...(displayName ? { name: displayName } : {}),
      },
      $inc: { tokenVersion: 1 },
    },
    { new: true }
  );

  if (!updatedUser) {
    throw new AppError(INVALID_ACTIVATION_LINK, 400);
  }

  await recordAgencyAudit({
    agencyId: String(agency._id),
    actorId: String(updatedUser._id),
    action: 'agency.owner_activated',
    targetType: 'User',
    targetId: String(updatedUser._id),
    metadata: { role },
  });

  return {
    user: updatedUser,
    agency,
    role,
    token: signSessionForAccount(updatedUser, 'agency'),
  };
}

export interface ResendActivationResult {
  activationPath: string;
  expiresAt: string;
  workspace: string;
  email: string;
}

/**
 * Safe admin resend for an approved application. Revokes previous unused links
 * and issues a new 48-hour single-use link without ever exposing or creating a
 * reusable password.
 */
export async function resendAgencyApplicationActivation(
  applicationId: unknown,
  actorId: string,
  client?: ProvisionAgencyInput['client']
): Promise<ResendActivationResult> {
  const id = String(applicationId ?? '').trim();
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError('Application not found.', 404);
  }

  const application = await AgencyApplication.findById(id)
    .select('status agencyId ownerUserId email name')
    .lean();
  if (!application) {
    throw new AppError('That application no longer exists.', 404);
  }
  if (application.status !== 'approved' || !application.agencyId || !application.ownerUserId) {
    throw new AppError('Only approved applications can receive an activation link.', 409);
  }

  const { agency, user } = await resolveActivationTarget({
    agencyId: application.agencyId,
    userId: application.ownerUserId,
  });

  const issued = await issueAgencyActivationToken({
    agencyId: String(agency._id),
    userId: String(user._id),
    createdBy: actorId,
  });

  await recordPlatformAudit({
    actorId,
    action: 'agency.activation_resent',
    targetType: 'agency_application',
    targetId: id,
    metadata: {
      workspace: agency.slug,
      email: user.email,
      expiresAt: issued.expiresAt.toISOString(),
    },
    ...client,
  });

  return {
    activationPath: issued.activationPath,
    expiresAt: issued.expiresAt.toISOString(),
    workspace: String(agency.slug),
    email: String(user.email),
  };
}
