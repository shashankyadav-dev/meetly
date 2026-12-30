import { addProfilePhoto, updateProfile } from '../../src/services/profile.ts'

/** A valid answer for every required field except the bio. */
export const requiredAnswers = {
  firstName: 'Asha',
  dateOfBirth: '1996-04-12',
  gender: 'woman',
  partnerGenderPreference: ['men'],
  location: {
    name: 'Mumbai',
    region: 'Maharashtra, India',
    latitude: 19.08,
    longitude: 72.88,
  },
  whyDateNow: 'I feel ready.',
  relationshipIntention: 'long_term',
  drinkingAndSmoking: 'neither',
  dealBreakers: ['smoking'],
  photos: ['photo-1'],
}

/** Photos are added one by one, the rest is saved as answers. */
export async function saveRequiredAnswers(userId: string): Promise<void> {
  const { photos, ...answers } = requiredAnswers
  await updateProfile(userId, answers)
  for (const photoId of photos) await addProfilePhoto(userId, photoId)
}
