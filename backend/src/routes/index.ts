import { Router } from 'express'
import { postConversation } from '../controllers/conversation.ts'
import { showDiscovery } from '../controllers/discovery.ts'
import { showHealth } from '../controllers/health.ts'
import { showCurrentUser } from '../controllers/me.ts'
import { deletePhoto, postPhoto, showPhoto } from '../controllers/photos.ts'
import {
  patchProfile,
  postBioApproval,
  postCompletion,
  putBio,
  showProfile,
} from '../controllers/profile.ts'
import type { VerifyToken } from '../lib/firebase.ts'
import type { PhotoStorage } from '../lib/photoStorage.ts'
import type { RatePhoto } from '../lib/vision.ts'
import { readImage } from '../middleware/readImage.ts'
import { requireAuth } from '../middleware/requireAuth.ts'
import type { GenerateReply } from '../services/conversation.ts'

export interface ApiDependencies {
  verifyToken: VerifyToken
  generateReply: GenerateReply
  photoStorage: PhotoStorage
  ratePhoto: RatePhoto
  /** Of a message to Priya, in characters. */
  maxMessageLength?: number
}

export function createApiRouter({
  verifyToken,
  generateReply,
  photoStorage,
  ratePhoto,
  maxMessageLength,
}: ApiDependencies): Router {
  const router = Router()

  router.get('/health', showHealth)

  // Every route added below this line needs a signed-in user.
  router.use(requireAuth(verifyToken))
  router.get('/me', showCurrentUser)
  router.get('/profile', showProfile)
  router.patch('/profile', patchProfile)
  router.put('/profile/bio', putBio)
  router.post('/profile/bio/approval', postBioApproval)
  router.post('/profile/completion', postCompletion(photoStorage))
  router.post(
    '/profile/photos',
    readImage,
    postPhoto(photoStorage, ratePhoto),
  )
  router.delete('/profile/photos/:photoId', deletePhoto(photoStorage))
  router.get('/profiles', showDiscovery)
  router.get('/photos/:photoId', showPhoto(photoStorage))
  router.post(
    '/conversation',
    postConversation(generateReply, maxMessageLength),
  )

  return router
}
