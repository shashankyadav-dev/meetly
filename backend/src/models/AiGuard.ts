import mongoose from 'mongoose'

/**
 * What one user has asked of Priya lately, for the limits. Written only by
 * `services/abuseControl.ts`, always in one atomic update. No message content.
 */
const aiGuardSchema = new mongoose.Schema(
  {
    /** The Firebase user ID, so there can only be one document per user. */
    _id: { type: String, required: true },
    /** Times of the requests admitted within the last minute. */
    recentRequests: { type: [mongoose.Schema.Types.Date], required: true },
    /** UTC day, YYYY-MM-DD, that the daily counts are about. */
    day: { type: String, required: true },
    requestsToday: { type: Number, required: true },
    unrelatedToday: { type: Number, required: true },
    consecutiveUnrelated: { type: Number, required: true },
    cooldownUntil: { type: Date, default: null },
    /** What the latest update decided. */
    outcome: { type: String, required: true },
    /** Deleted by MongoDB after this. Nothing in here matters for long. */
    expiresAt: { type: Date, required: true },
  },
  { collection: 'aiguards', versionKey: false },
)

aiGuardSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const AiGuardModel = mongoose.model('AiGuard', aiGuardSchema)
