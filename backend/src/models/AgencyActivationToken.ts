import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * Single-use, time-limited activation token for an approved partner owner
 * account (Phase 31 / Issue #18).
 *
 * The raw token is returned once when issued (on approval or safe resend) and
 * never stored. Only its SHA-256 hash lives in MongoDB. `usedAt` and
 * `revokedAt` guarantee replay and superseded links fail loudly; `expiresAt`
 * has a TTL index and is checked explicitly on every read and claim.
 */
export interface IAgencyActivationToken extends Document {
  agencyId: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date | null;
  revokedAt?: Date | null;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const agencyActivationTokenSchema = new Schema<IAgencyActivationToken>(
  {
    agencyId: {
      type: Schema.Types.ObjectId,
      ref: 'Agency',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

agencyActivationTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
agencyActivationTokenSchema.index({ userId: 1, agencyId: 1, usedAt: 1, revokedAt: 1 });

export default mongoose.model<IAgencyActivationToken>(
  'AgencyActivationToken',
  agencyActivationTokenSchema
);
