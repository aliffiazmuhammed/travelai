import mongoose, { Document, Schema, Types } from 'mongoose';

/**
 * Voluntary, private per-member confirmation that a journey actually happened
 * (Phase 27). Kept completely separate from public ratings and gallery recaps.
 * One record per `(tripId, userId)` so duplicate submissions never inflate
 * confirmed-journey metrics.
 */
export interface IJourneyConfirmation extends Document {
  tripId: Types.ObjectId;
  userId: Types.ObjectId;
  confirmed: boolean;
  /** Derived server-side from an approved fellowship join request. */
  joinedViaDiscovery: boolean;
  /** Private reflection/memory visible only to its author. */
  note?: string;
  confirmedAt: Date;
}

const journeyConfirmationSchema = new Schema<IJourneyConfirmation>(
  {
    tripId: { type: Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    confirmed: { type: Boolean, required: true },
    joinedViaDiscovery: { type: Boolean, required: true, default: false },
    note: { type: String, trim: true, maxlength: 500 },
    confirmedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true }
);

journeyConfirmationSchema.index({ tripId: 1, userId: 1 }, { unique: true });

export default mongoose.model<IJourneyConfirmation>(
  'JourneyConfirmation',
  journeyConfirmationSchema
);
