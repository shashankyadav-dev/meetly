import type { AbuseControl } from '../../src/services/abuseControl.ts'
import type { ClassifyScope } from '../../src/services/scopeClassifier.ts'

/** For tests of what happens to messages that are permitted. */
export const permitEverything: ClassifyScope = async ({ message }) => ({
  scope: 'meetly_related',
  message,
  staysWithMeetly: false,
  allowedTopics: [],
  isAboutMeetly: true,
})

/** For tests of what Priya does, however often she is asked. */
export const noLimits: AbuseControl = {
  admit: async () => {},
  countUnrelated: async () => ({ isOverDailyLimit: false }),
  resetUnrelated: async () => {},
}
