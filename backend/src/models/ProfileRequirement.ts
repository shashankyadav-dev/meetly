import mongoose from 'mongoose'

/**
 * Stores requirements. Their exact shape is checked with Zod whenever they are
 * read, because they are also edited directly in MongoDB.
 */
const profileRequirementSchema = new mongoose.Schema(
  {
    field: { type: String, required: true, unique: true },
    label: { type: String, required: true },
    description: { type: String, required: true },
    dataType: { type: String, required: true },
    isRequired: { type: Boolean, required: true },
    validation: { type: mongoose.Schema.Types.Mixed, required: true },
    inputMethod: { type: String, required: true },
    isActive: { type: Boolean, required: true },
    displayOrder: { type: Number, required: true },
  },
  // Keeps an empty `validation`, which a location has.
  { timestamps: true, minimize: false },
)

export const ProfileRequirementModel = mongoose.model(
  'ProfileRequirement',
  profileRequirementSchema,
)
