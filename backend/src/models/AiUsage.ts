import mongoose from 'mongoose'

const KEEP_DAYS = 90

const purposeSchema = new mongoose.Schema(
  {
    /** Requests to the provider, including failed ones and retries. */
    requests: { type: Number, default: 0 },
    /** Only what the provider has reported. */
    inputTokens: { type: Number, default: 0 },
    /** Part of inputTokens that Gemini reused, which costs less. */
    cachedInputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    /** Requests whose tokens are not, or not completely, in the sums. */
    withoutUsage: { type: Number, default: 0 },
  },
  { _id: false },
)

/** Gemini requests and tokens of one user on one UTC day, by purpose. */
const aiUsageSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    /** YYYY-MM-DD. */
    day: { type: String, required: true },
    scope: purposeSchema,
    reply: purposeSchema,
    picker: purposeSchema,
    createdAt: {
      type: Date,
      required: true,
      expires: KEEP_DAYS * 24 * 60 * 60,
    },
  },
  { collection: 'aiusages', versionKey: false },
)

aiUsageSchema.index({ userId: 1, day: 1 }, { unique: true })

export const AiUsageModel = mongoose.model('AiUsage', aiUsageSchema)
