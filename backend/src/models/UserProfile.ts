import mongoose from 'mongoose'

const userProfileSchema = new mongoose.Schema(
  {
    firebaseUid: { type: String, required: true, unique: true },
    /** Valid answers by requirement field. */
    answers: { type: Map, of: mongoose.Schema.Types.Mixed },
    bio: {
      /** Approved or written by the user. */
      text: { type: String, default: null },
      approvedAt: { type: Date, default: null },
      /** Generated, waiting for the user's decision. */
      suggestion: { type: String, default: null },
    },
    // Copies for database queries, as of the last change or completion check.
    isComplete: { type: Boolean, default: false, index: true },
    missingRequiredFields: { type: [String], default: [] },
    /** When the profile was first completed, with its photo files checked. */
    completedAt: { type: Date, default: null },
    /** Counts changes, so a slow request cannot store an outdated copy. */
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
)

export const UserProfileModel = mongoose.model('UserProfile', userProfileSchema)
