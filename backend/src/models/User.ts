import type { TravelStyle } from '../schemas/travelStyle.js';
import mongoose, { Schema, Document, Types } from 'mongoose';
import { isCanonicalBase64url, type AccountKeyBackup } from '../schemas/keyBackup.schema.js';

/**
 * Account realms (PA0). One `User` collection holds three kinds of identity:
 * personal, agency, and platform. The realm is fixed at creation because every
 * authorization decision keys off it; `accountType` is never edited.
 *
 * Email uniqueness is scoped by realm/tenant through partial indexes below:
 * the same address may own a personal account, one agency account per tenant,
 * and (in PA1) a platform account. Sign-in must always filter by realm too.
 */
export const ACCOUNT_TYPES = ['personal', 'agency', 'platform'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_STATUSES = ['active', 'disabled'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const PLATFORM_ROLES = ['super_admin'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export interface IUserProfile {
  /** Public traveler handle (Milestone 8 G1): lowercase, 3–24 `[a-z0-9_]`. */
  handle?: string;
  /** Short public bio shown on `/travelers/:handle` (≤280 chars). */
  bio?: string;
}

export interface IUser extends Document {
  email: string;
  password: string;
  googleId?: string;
  /** Realm of this identity. Immutable after creation. */
  accountType: AccountType;
  /** Required for agency accounts; must stay absent on other realms. */
  agencyId?: Types.ObjectId;
  /** Platform accounts only (PA1). */
  platformRole?: PlatformRole;
  /** Disabled accounts keep their data but cannot sign in or use sessions. */
  status: AccountStatus;
  /** Forces the password-change gate on every route except me/password/logout. */
  mustChangePassword: boolean;
  lastLoginAt?: Date;
  passwordChangedAt?: Date;
  /**
   * Phase 1B consent evidence: the exact policy versions accepted at sign-up
   * and the server time the record was written. Absent for accounts created
   * before consent shipped, which is expected, not an error.
   */
  acceptedTermsVersion?: string;
  acceptedPrivacyVersion?: string;
  acceptedAt?: Date;
  /** Optional marketing permission, deliberately separate from legal consent. */
  marketingOptIn?: boolean;
  /** Bumped on password change/disable; stale JWTs fail on the next request. */
  tokenVersion: number;
  /** Personal-only encrypted recovery metadata; never part of publicUser. */
  keyBackup?: AccountKeyBackup;
  /** Platform admin or agency owner that provisioned this account. */
  createdBy?: Types.ObjectId;
  /**
   * Display name (Milestone 7, F14). Optional: a member who has never set one is
   * shown by the email local part, exactly as before F14. Stored trimmed and
   * length-capped by the schema layer; never an identity for authorization.
   */
  name?: string;
  /**
   * Profile photo URL (F14) — always a URL this server manages (Cloudinary CDN
   * or `/uploads/avatar-*`), never a client-supplied foreign URL. Removed with
   * the file behind it; see `services/user/avatar.ts`.
   */
  avatarUrl?: string;
  /**
   * Public traveler identity (Milestone 8 G1). Personal accounts only — the
   * handle is a URL key for the gallery, never an authorization identity.
   */
  profile?: IUserProfile;
  travelStyle?: TravelStyle;
  /**
   * Chat identity public key (base64 SPKI, ECDH P-256) — Milestone 7, F10.
   * Published by the browser right after it mints the keypair; the matching
   * private key NEVER leaves the device (localStorage + a backup code). The
   * server only ever sees this half, which is what lets any member's browser
   * envelope the conversation key for every member.
   *
   * This is the NEWEST published device key (roster display + compatibility);
   * `chatPubKeys` keeps the rest so a second browser of the same account keeps
   * its own envelope slot (F10d multi-device).
   */
  chatPubKey?: string;
  /** Every device this account has published from, newest first, capped. */
  chatPubKeys?: string[];
  createdAt: Date;
  updatedAt: Date;
}

const userProfileSchema = new Schema<IUserProfile>(
  {
    handle: { type: String, trim: true, lowercase: true, maxlength: 24 },
    bio: { type: String, trim: true, maxlength: 280 },
  },
  { _id: false }
);

const backupBinary = (bytes: number) => ({
  type: String, required: true,
  validate: (value: string) => isCanonicalBase64url(value, bytes),
});
const sealedKeySchema = new Schema({ iv: backupBinary(12), ct: backupBinary(48) }, { _id: false });
const passwordWrapSchema = new Schema({
  salt: backupBinary(16), iv: backupBinary(12), ct: backupBinary(48),
}, { _id: false });
const keyBackupSchema = new Schema<AccountKeyBackup>({
  v: { type: Number, required: true, enum: [1] },
  generation: { ...backupBinary(16), immutable: true },
  revision: { type: Number, required: true, min: 1, max: Number.MAX_SAFE_INTEGER, validate: Number.isSafeInteger },
  password: { type: passwordWrapSchema, default: null },
  recovery: { type: sealedKeySchema, required: true },
}, { _id: false });

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
    },
    googleId: {
      type: String,
    },
    accountType: {
      type: String,
      enum: [...ACCOUNT_TYPES],
      default: 'personal',
      required: true,
      immutable: true,
    },
    agencyId: {
      type: Schema.Types.ObjectId,
      ref: 'Agency',
      immutable: true,
    },
    platformRole: {
      type: String,
      enum: [...PLATFORM_ROLES],
    },
    status: {
      type: String,
      enum: [...ACCOUNT_STATUSES],
      default: 'active',
      required: true,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    lastLoginAt: { type: Date },
    passwordChangedAt: { type: Date },
    // Phase 1B: versioned consent, written once at sign-up. Never select these
    // into a public projection — they are account evidence, not profile data.
    acceptedTermsVersion: { type: String, maxlength: 40 },
    acceptedPrivacyVersion: { type: String, maxlength: 40 },
    acceptedAt: { type: Date },
    marketingOptIn: { type: Boolean, default: undefined },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    keyBackup: { type: keyBackupSchema, default: undefined, select: false },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    // F14 display name: optional, trimmed, 1..40 chars (validated downstream).
    name: {
      type: String,
      trim: true,
      maxlength: 40,
    },
    // F14 profile photo: a URL this server wrote (Cloudinary or local uploads).
    avatarUrl: {
      type: String,
    },
    // Milestone 8 G1: public traveler identity (personal accounts only).
    // Keep consent separate from legacy handle/bio replacements and default account reads.
    travelStyle: {
      type: new Schema<TravelStyle>({
        pace: String, languages: String, interests: String, origin: String,
        publicFields: [String], introductionFields: [String],
      }, { _id: false }),
      select: false, default: undefined,
    },
    profile: {
      type: userProfileSchema,
      default: undefined,
    },
    // Filled by PUT .../chat-key; validated there (base64, ≤512 chars).
    chatPubKey: {
      type: String,
    },
    // F10d: one slot per device (browser) of this account, newest first.
    chatPubKeys: {
      type: [String],
      default: undefined,
    },
  },
  { timestamps: true }
);

// Realm-scoped uniqueness. The old global `email_1` index is dropped by the
// PA0 migration; these partial indexes are the target state.
userSchema.index(
  { email: 1 },
  {
    unique: true,
    name: 'personal_email_unique',
    partialFilterExpression: { accountType: 'personal' },
  }
);
userSchema.index(
  { email: 1 },
  {
    unique: true,
    name: 'platform_email_unique',
    partialFilterExpression: { accountType: 'platform' },
  }
);
userSchema.index(
  { agencyId: 1, email: 1 },
  {
    unique: true,
    name: 'agency_email_unique',
    partialFilterExpression: { accountType: 'agency' },
  }
);
userSchema.index({ accountType: 1, status: 1 }, { name: 'account_type_status' });
// Public traveler handles are globally unique across personal accounts. The
// partial filter keeps agency/platform rows out of the namespace entirely.
userSchema.index(
  { 'profile.handle': 1 },
  {
    unique: true,
    name: 'personal_profile_handle_unique',
    partialFilterExpression: { accountType: 'personal', 'profile.handle': { $exists: true } },
  }
);
// Stable newest-first pagination for the platform account directory.
userSchema.index(
  { createdAt: -1, _id: -1 },
  { name: 'createdAt_-1__id_-1' }
);
userSchema.index(
  { platformRole: 1 },
  {
    name: 'platform_super_admin',
    partialFilterExpression: { platformRole: 'super_admin' },
  }
);

/**
 * Realm invariants that must hold for every write path (signup, invite
 * activation, provisioning, migration). Immutability is enforced by the path
 * options above, so a loaded document cannot move tenants or realms.
 */
userSchema.pre('validate', function (next) {
  const accountType = (this.accountType ?? 'personal') as AccountType;

  if (accountType === 'agency' && !this.agencyId) {
    this.invalidate('agencyId', 'Agency accounts require an agencyId.');
  }
  if (accountType !== 'agency' && this.agencyId) {
    this.invalidate('agencyId', 'Only agency accounts may have an agencyId.');
  }

  if (accountType !== 'platform' && this.platformRole) {
    this.invalidate('platformRole', 'Only platform accounts may have a platformRole.');
  }
  if (accountType === 'platform' && !this.platformRole) {
    this.invalidate('platformRole', 'Platform accounts require a platformRole.');
  }

  if (accountType !== 'personal' && this.profile?.handle) {
    this.invalidate('profile.handle', 'Only personal accounts may hold a public handle.');
  }

  if (accountType !== 'personal' && this.keyBackup !== undefined) {
    this.invalidate('keyBackup', 'Only personal accounts may enroll key backups.');
  }

  next();
});

// Support processes personal deletions by account id. A pending request alone
// does not end membership or publish a change to the group. Completing a
// deletion request (#38) anonymises rather than deletes, so it calls this too.
export async function closeHostedInvitations(id: unknown) {
  if (!id || !mongoose.isObjectIdOrHexString(id)) return;
  const { default: Trip } = await import('./Trip.js');
  const { closeIntroductions } = await import('../services/invitationWindow.js');
  const hosted = { workspace: 'personal', fellowship: { $exists: true },
    members: { $elemMatch: { userId: id, role: 'owner' } } };
  await Trip.updateMany({ ...hosted, recruitment: { $in: ['open', 'paused'] } },
    { $set: { recruitment: 'closed' } });
  const groups = await Trip.find({ ...hosted, recruitment: 'closed' }).select('_id rev').lean();
  for (const group of groups) await closeIntroductions(String(group._id), group.rev);
}

userSchema.post('findOneAndDelete', async function (user) {
  if (user) await closeHostedInvitations(user._id);
});
userSchema.post('deleteOne', { query: true, document: false }, async function (result) {
  if (result.deletedCount) await closeHostedInvitations(this.getFilter()._id);
});

export default mongoose.model<IUser>('User', userSchema);
