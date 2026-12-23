import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * Single-use, short-lived mailbox ownership proof for an agency application
 * (Phase 34 / Issue #27).
 *
 * Strictly separate from the private status tracking token (`statusTokenHash`
 * on `AgencyApplication`). The raw proof token is sent ONLY to the submitted
 * email address and never returned in an HTTP response. `email` binds the proof
 * to the exact address at issue time so changing the email invalidates old links.
 */
export interface IAgencyEmailVerificationToken extends Document {
  applicationId: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date | null;
  revokedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const agencyEmailVerificationTokenSchema =
  new Schema<IAgencyEmailVerificationToken>(
    {
      applicationId: {
        type: Schema.Types.ObjectId,
        ref: 'AgencyApplication',
        required: true,
        index: true,
      },
      email: {
        type: String,
        trim: true,
        lowercase: true,
        required: true,
      },
      tokenHash: { type: String, required: true, unique: true },
      expiresAt: { type: Date, required: true },
      usedAt: { type: Date, default: null },
      revokedAt: { type: Date, default: null },
    },
    { timestamps: true }
  );

agencyEmailVerificationTokenSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);
agencyEmailVerificationTokenSchema.index({
  applicationId: 1,
  usedAt: 1,
  revokedAt: 1,
});

export default mongoose.model<IAgencyEmailVerificationToken>(
  'AgencyEmailVerificationToken',
  agencyEmailVerificationTokenSchema
);
