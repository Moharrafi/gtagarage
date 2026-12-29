import webpush from 'web-push'
import { query } from '@/lib/db'

const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  'BLRWIJ369M5fB6AL04Zunmtx9Vv34pgX69az5mY8alA3jfuYsW0FVU6T7rTeDifHLR555rna-Rs0hLZ2WVq79g0'

const VAPID_PRIVATE_KEY =
  process.env.VAPID_PRIVATE_KEY ||
  'vka_Fq0hZeoyUn7CP3Fxfy8oPoAnq01xziYcJAl26Vs'

let isVapidSet = false

export function ensureVapidDetails() {
  if (isVapidSet) return
  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
    try {
      webpush.setVapidDetails(
        'mailto:admin@gtagarage.com',
        VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY
      )
      isVapidSet = true
    } catch (err) {
      console.error('Failed to set VAPID details:', err)
    }
  } else {
    console.warn('VAPID keys are missing. Web Push will not work.')
  }
}

export interface PushBroadcastPayload {
  title: string
  body: string
  url?: string
  icon?: string
  tag?: string
  sound?: string | null
}

export interface PushBroadcastResult {
  deliveredCount: number
  prunedCount: number
  totalTargets: number
}

/**
 * Send a real OS/system Web Push notification to all subscribed devices
 * stored in PostgreSQL `push_subscriptions`.
 */
export async function sendPushToAllSubscribers(
  payload: PushBroadcastPayload,
  options?: {
    fallbackSubscription?: webpush.PushSubscription | null
    ttl?: number
  }
): Promise<PushBroadcastResult> {
  ensureVapidDetails()

  const dbSubsRes = await query('SELECT endpoint, keys FROM push_subscriptions')
  const targets: webpush.PushSubscription[] = dbSubsRes.rows.map((row) => ({
    endpoint: row.endpoint,
    keys: typeof row.keys === 'string' ? JSON.parse(row.keys) : row.keys,
  }))

  const incoming = options?.fallbackSubscription
  if (incoming && incoming.endpoint && incoming.keys) {
    if (!targets.some((s) => s.endpoint === incoming.endpoint)) {
      targets.push(incoming)
      await query(
        `INSERT INTO push_subscriptions (endpoint, keys, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (endpoint) DO UPDATE SET keys = EXCLUDED.keys, updated_at = NOW()`,
        [incoming.endpoint, JSON.stringify(incoming.keys)]
      ).catch((e) => console.error('Failed to persist incoming subscription:', e))
    }
  }

  if (targets.length === 0) {
    return { deliveredCount: 0, prunedCount: 0, totalTargets: 0 }
  }

  const notifPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/',
    icon: payload.icon || '/logo.png',
    tag: payload.tag,
    sound: payload.sound === undefined ? null : payload.sound,
  })

  const ttl = options?.ttl ?? 3600 // Keep push queued up to 1 hour if a phone is briefly offline

  const results = await Promise.allSettled(
    targets.map((sub) =>
      webpush.sendNotification(sub, notifPayload, {
        TTL: ttl,
        timeout: 5000,
      })
    )
  )

  const deadEndpoints: string[] = []
  let deliveredCount = 0

  results.forEach((res, idx) => {
    if (res.status === 'fulfilled') {
      deliveredCount++
    } else {
      const err = res.reason
      const statusCode = err?.statusCode
      if (statusCode === 404 || statusCode === 410) {
        deadEndpoints.push(targets[idx].endpoint)
      } else {
        console.warn('[WebPush] Unexpected subscriber error:', err?.message || err)
      }
    }
  })

  if (deadEndpoints.length > 0) {
    console.log(
      `[WebPush] Automatically pruned ${deadEndpoints.length} expired/revoked subscription(s) from database.`
    )
    await query(
      'DELETE FROM push_subscriptions WHERE endpoint = ANY($1::text[])',
      [deadEndpoints]
    ).catch((e) => console.error('Failed to prune dead subscriptions:', e))
  }

  return {
    deliveredCount,
    prunedCount: deadEndpoints.length,
    totalTargets: targets.length,
  }
}
