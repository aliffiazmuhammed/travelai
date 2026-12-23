import mongoose, { Document, Schema, Types } from 'mongoose';

export type FellowshipMetricEventName =
  | 'discovery_search'
  | 'introduction_submitted'
  | 'host_response'
  | 'reciprocal_conversation';

export interface IFellowshipMetricEvent extends Document {
  event: FellowshipMetricEventName;
  /** Unique deduplication key so retries never double-count. */
  dedupeKey: string;
  /** Coarse ISO cohort (`YYYY-MM`). Never paired with contact details or text. */
  cohort: string;
  tripId?: Types.ObjectId;
  /** Only populated for successful `discovery_search` events. */
  resultCount?: number;
  outcome?: 'matched' | 'empty' | 'approved' | 'declined';
  /** Coarse rounded hours between submission and host decision. */
  responseHours?: number;
  occurredAt: Date;
}

const RETENTION_SECONDS = 90 * 86_400; // 90 days

const fellowshipMetricEventSchema = new Schema<IFellowshipMetricEvent>(
  {
    event: {
      type: String,
      enum: [
        'discovery_search',
        'introduction_submitted',
        'host_response',
        'reciprocal_conversation',
      ],
      required: true,
      index: true,
    },
    dedupeKey: { type: String, required: true, unique: true },
    cohort: { type: String, required: true, index: true },
    tripId: { type: Schema.Types.ObjectId, ref: 'Trip', default: undefined, index: true },
    resultCount: { type: Number, min: 0 },
    outcome: { type: String, enum: ['matched', 'empty', 'approved', 'declined'] },
    responseHours: { type: Number, min: 0 },
    occurredAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: false }
);

fellowshipMetricEventSchema.index({ occurredAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });

export default mongoose.model<IFellowshipMetricEvent>(
  'FellowshipMetricEvent',
  fellowshipMetricEventSchema
);
