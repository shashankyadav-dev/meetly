import mongoose from 'mongoose'

/**
 * Made-up profiles, written by `scripts/demo_profiles/seed.py`. They have their
 * own collection, so nothing that works on user profiles can touch them. Their
 * shape is checked with Zod when they are read.
 */
const demoProfileSchema = new mongoose.Schema(
  {
    demoId: { type: String, required: true, unique: true },
    firstName: { type: String, required: true },
    dateOfBirth: { type: String, required: true },
    location: { type: mongoose.Schema.Types.Mixed, required: true },
    interests: { type: [String], required: true },
    bio: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { collection: 'demoprofiles' },
)

export const DemoProfileModel = mongoose.model('DemoProfile', demoProfileSchema)
