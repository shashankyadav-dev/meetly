import type { PipelineStage } from 'mongoose'
import { requireDatabase } from '../lib/database.ts'
import { HttpError } from '../lib/HttpError.ts'
import { getNextUtcDay, toUtcDay } from '../lib/utcDay.ts'
import { AiGuardModel } from '../models/AiGuard.ts'

export interface AbuseLimits {
  /** In any 60 seconds, not per calendar minute. */
  requestsPerMinute: number
  /** Messages to Priya per UTC day, whatever they are about. */
  requestsPerDay: number
  /** So many unrelated messages in a row start a cooldown. */
  consecutiveUnrelated: number
  /** Beyond these, unrelated messages are declined as over the limit. */
  unrelatedPerDay: number
  cooldownMs: number
}

/** Limits how much one user can ask of Priya. User IDs are from the token. */
export interface AbuseControl {
  /** Counts a request, or throws a 429 if it is over a limit. */
  admit: (userId: string) => Promise<void>
  /** Counts an unrelated message. Throws a 429 if there is a cooldown now. */
  countUnrelated: (userId: string) => Promise<{ isOverDailyLimit: boolean }>
  /** Call for a message about Meetly: only unrelated ones in a row count. */
  resetUnrelated: (userId: string) => Promise<void>
}

const MINUTE_MS = 60_000
const KEEP_MS = 2 * 24 * 60 * MINUTE_MS

const tooMany = (code: string, message: string, now: Date, until: Date) =>
  new HttpError(
    429,
    code,
    message,
    undefined,
    Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 1000)),
  )

const coolingDown = (now: Date, until: Date) =>
  tooMany(
    'assistant_cooldown',
    'Priya is only here for Meetly and your profile. She’s taking a short break and will be happy to help with those again soon.',
    now,
    until,
  )

/**
 * The profile needs the same database, so nothing works without it anyway. No
 * trace is left, so requests pass again as soon as it is back.
 */
async function withStorage<T>(action: () => Promise<T>): Promise<T> {
  try {
    requireDatabase()
    return await action()
  } catch (error) {
    // Only the kind of error: the message can contain the user ID.
    console.error(
      `Limits could not be checked: ${error instanceof Error ? error.name : 'unknown error'}`,
    )
    throw new HttpError(
      503,
      'usage_check_unavailable',
      'Priya can’t reply right now. Please try again in a moment.',
    )
  }
}

type Stage = PipelineStage.Set

/** Fills in a new document, and starts the daily counts again on a new day. */
const prepare = (now: Date, cooldownMs: number): Stage => {
  const day = toUtcDay(now)
  const countToday = (field: string) => ({
    $cond: [{ $eq: ['$day', day] }, { $ifNull: [field, 0] }, 0],
  })
  return {
    $set: {
      recentRequests: {
        $filter: {
          input: { $ifNull: ['$recentRequests', []] },
          cond: { $gt: ['$$this', new Date(now.getTime() - MINUTE_MS)] },
        },
      },
      day,
      requestsToday: countToday('$requestsToday'),
      unrelatedToday: countToday('$unrelatedToday'),
      consecutiveUnrelated: { $ifNull: ['$consecutiveUnrelated', 0] },
      cooldownUntil: { $ifNull: ['$cooldownUntil', null] },
      expiresAt: new Date(now.getTime() + KEEP_MS + cooldownMs),
    },
  }
}

/**
 * Checks and counts in a single update of a single document. MongoDB runs those
 * one after the other, so simultaneous requests cannot see the same count, also
 * not on several servers.
 */
const updateGuard = (userId: string, stages: Stage[]) =>
  withStorage(() =>
    AiGuardModel.findOneAndUpdate({ _id: userId }, stages, {
      upsert: true,
      returnDocument: 'after',
      updatePipeline: true,
      setDefaultsOnInsert: false,
    })
      .lean()
      .orFail(),
  )

export function createAbuseControl(
  limits: AbuseLimits,
  getNow: () => Date = () => new Date(),
): AbuseControl {
  return {
    async admit(userId) {
      const now = getNow()
      const isAdmitted = { $eq: ['$outcome', 'admitted'] }
      const guard = await updateGuard(userId, [
        prepare(now, limits.cooldownMs),
        {
          $set: {
            outcome: {
              $switch: {
                branches: [
                  { case: { $gt: ['$cooldownUntil', now] }, then: 'cooldown' },
                  {
                    case: {
                      $gte: [
                        { $size: '$recentRequests' },
                        limits.requestsPerMinute,
                      ],
                    },
                    then: 'rate_limited',
                  },
                  {
                    case: { $gte: ['$requestsToday', limits.requestsPerDay] },
                    then: 'over_budget',
                  },
                ],
                default: 'admitted',
              },
            },
          },
        },
        {
          // Refused requests are not counted, so they do not extend the wait.
          $set: {
            recentRequests: {
              $cond: [
                isAdmitted,
                { $concatArrays: ['$recentRequests', [now]] },
                '$recentRequests',
              ],
            },
            requestsToday: {
              $add: ['$requestsToday', { $cond: [isAdmitted, 1, 0] }],
            },
          },
        },
      ])

      if (guard.outcome === 'admitted') return
      if (guard.outcome === 'cooldown') {
        throw coolingDown(now, guard.cooldownUntil ?? now)
      }
      if (guard.outcome === 'over_budget') {
        throw tooMany(
          'daily_budget_reached',
          'You’ve reached today’s limit for messages to Priya. She’ll be back tomorrow.',
          now,
          getNextUtcDay(now),
        )
      }
      // Servers may differ slightly in time, so they are not always in order.
      const times = guard.recentRequests
        .map((time) => time.getTime())
        .sort((a, b) => a - b)
      const next = times.at(-limits.requestsPerMinute) ?? now.getTime()
      throw tooMany(
        'rate_limited',
        'That was a lot of messages at once. Please wait a moment.',
        now,
        new Date(next + MINUTE_MS),
      )
    },

    async countUnrelated(userId) {
      const now = getNow()
      const isStarting = { $eq: ['$outcome', 'cooldown_started'] }
      const guard = await updateGuard(userId, [
        prepare(now, limits.cooldownMs),
        {
          $set: {
            unrelatedToday: { $add: ['$unrelatedToday', 1] },
            // Messages already on their way must not prepare the next cooldown.
            consecutiveUnrelated: {
              $cond: [
                { $gt: ['$cooldownUntil', now] },
                0,
                { $add: ['$consecutiveUnrelated', 1] },
              ],
            },
          },
        },
        {
          $set: {
            outcome: {
              $switch: {
                branches: [
                  { case: { $gt: ['$cooldownUntil', now] }, then: 'cooldown' },
                  {
                    case: {
                      $gte: [
                        '$consecutiveUnrelated',
                        limits.consecutiveUnrelated,
                      ],
                    },
                    then: 'cooldown_started',
                  },
                ],
                default: 'counted',
              },
            },
          },
        },
        {
          $set: {
            cooldownUntil: {
              $cond: [
                isStarting,
                new Date(now.getTime() + limits.cooldownMs),
                '$cooldownUntil',
              ],
            },
            consecutiveUnrelated: {
              $cond: [isStarting, 0, '$consecutiveUnrelated'],
            },
          },
        },
      ])

      if (guard.outcome !== 'counted') {
        throw coolingDown(now, guard.cooldownUntil ?? now)
      }
      return { isOverDailyLimit: guard.unrelatedToday > limits.unrelatedPerDay }
    },

    async resetUnrelated(userId) {
      // Leaves a cooldown alone, which another request may have started.
      await withStorage(() =>
        AiGuardModel.updateOne(
          { _id: userId, consecutiveUnrelated: { $gt: 0 } },
          { $set: { consecutiveUnrelated: 0 } },
        ),
      )
    },
  }
}
