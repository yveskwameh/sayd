import type { Env } from './env'
import { payingSql, revenue, testCol } from './revenue'
import { FREE_WEEKLY_WORDS, type Capacity, type Overview } from '../shared/types'
import { DAY, dayStart, isoWeek, nowSec, weekStart } from './time'
import { checkServices } from './services'
import { foundingPlaces } from './places'

type Num = { n: number }

export async function getOverview(env: Env, name: string, tz: number, local = false): Promise<Overview> {
  const now = nowSec()
  const today = dayStart(now, tz)
  const from14 = today - 13 * DAY
  const monday = weekStart(now, tz)
  const week = isoWeek(now)

  const paying = payingSql(await testCol(env.DB))
  const [total, byDay, lastWeekSame, plans, limit, active, seenByDay, words, services, capacity, mrrHistory] = await Promise.all([
    env.DB.prepare('SELECT count(*) n FROM users').first<Num>(),
    env.DB.prepare('SELECT CAST((created_at - ?1) / 86400 AS INTEGER) d, count(*) n FROM users WHERE created_at >= ?1 GROUP BY d')
      .bind(from14)
      .all<{ d: number; n: number }>(),
    env.DB.prepare('SELECT count(*) n FROM users WHERE created_at >= ? AND created_at < ?').bind(today - 7 * DAY, now - 7 * DAY).first<Num>(),
    env.DB.prepare(
      // Pro and founder counts are paying people only (no test accounts, Pro with a Polar subscription).
      `SELECT plan, billing, (ends_at IS NOT NULL) cancelling, count(*) n FROM users WHERE plan = 'free' OR ${paying} GROUP BY plan, billing, cancelling`,
    ).all<{ plan: string; billing: string | null; cancelling: number; n: number }>(),
    env.DB.prepare(
      `SELECT count(*) n FROM usage w JOIN users u ON u.id = w.user_id WHERE u.plan = 'free' AND w.week = ? AND w.words >= ?`,
    )
      .bind(week, FREE_WEEKLY_WORDS)
      .first<Num>(),
    env.DB.prepare('SELECT count(DISTINCT user_id) n FROM sessions WHERE last_used_at >= ?').bind(monday).first<Num>(),
    env.DB.prepare(
      `SELECT CAST((seen - ?1) / 86400 AS INTEGER) d, count(*) n FROM
         (SELECT max(last_used_at) seen FROM sessions GROUP BY user_id) WHERE seen >= ?1 GROUP BY d`,
    )
      .bind(monday)
      .all<{ d: number; n: number }>(),
    env.DB.prepare('SELECT coalesce(sum(words), 0) n FROM usage WHERE week = ?').bind(week).first<Num>(),
    checkServices(env, local),
    getCapacity(env, now),
    getMrrHistory(env),
  ])

  const joinedByDay = Array(14).fill(0)
  for (const r of byDay.results) if (r.d >= 0 && r.d < 14) joinedByDay[r.d] = r.n

  const daysThisWeek = Math.floor((today - monday) / DAY) + 1
  const lastSeenByDay = Array(daysThisWeek).fill(0)
  for (const r of seenByDay.results) if (r.d >= 0 && r.d < daysThisWeek) lastSeenByDay[r.d] = r.n

  const rev = await revenue(env.DB)
  let proMonthly = 0, proYearly = 0, founders = 0, free = 0, cancelling = 0
  for (const r of plans.results) {
    if (r.plan === 'pro') {
      if (r.billing === 'yearly') proYearly += r.n
      else proMonthly += r.n
      if (r.cancelling) cancelling += r.n
    } else if (r.plan === 'founder') founders += r.n
    else free += r.n
  }

  return {
    users: {
      total: total?.n ?? 0,
      joinedToday: joinedByDay[13],
      joinedSameDayLastWeek: lastWeekSame?.n ?? 0,
      joinedByDay,
    },
    money: {
      mrrCents: rev.mrrCents,
      pro: proMonthly + proYearly,
      proMonthly,
      proYearly,
      cancelling,
    },
    founders: { taken: founders, places: await foundingPlaces(env.DB), revenueCents: rev.foundersCents },
    limit: { hit: limit?.n ?? 0, free },
    active: { week: active?.n ?? 0, lastSeenByDay },
    cloudWords: { week: words?.n ?? 0 },
    capacity,
    mrrHistory,
    services,
  }
}

// Groq's free plan: Whisper turbo allows 28,800 seconds of audio a day (console.groq.com/docs/rate-limits).
const WHISPER_AUDIO_LIMIT = 28_800
const STALE = 36 * 3600

type LimitRow = { provider: string; model: string; limit_requests: number | null; remaining_requests: number | null; requests_reset_at: number | null; updated_at: number }

function toCapacity(r: LimitRow, now: number, audio?: number): Capacity | null {
  if (!r.limit_requests || r.remaining_requests === null || now - r.updated_at > STALE) return null
  // Once the reset time has passed, the count has started again.
  const reset = r.requests_reset_at && r.requests_reset_at <= now
  const used = reset ? 0 : Math.max(0, r.limit_requests - r.remaining_requests)
  const reqPct = (used / r.limit_requests) * 100
  const audioPct = audio === undefined ? 0 : (audio / WHISPER_AUDIO_LIMIT) * 100
  return {
    model: r.model,
    pct: Math.min(100, Math.max(reqPct, audioPct)),
    requestsUsed: used,
    requestsLimit: r.limit_requests,
    ...(audio === undefined ? {} : { audioSeconds: audio, audioLimit: WHISPER_AUDIO_LIMIT }),
    resetAt: reset ? null : r.requests_reset_at,
    checkedAt: r.updated_at,
  }
}

// The backend saves these (migration 0006). Before that migration runs, the tables don't exist: show nothing.
async function getCapacity(env: Env, now: number): Promise<Overview['capacity']> {
  try {
    const day = new Date(now * 1000).toISOString().slice(0, 10)
    const [limits, audio] = await Promise.all([
      env.DB.prepare(`SELECT * FROM provider_limits WHERE provider = 'groq'`).all<LimitRow>(),
      env.DB.prepare(`SELECT coalesce(sum(audio_seconds), 0) n FROM ai_daily WHERE day = ? AND provider = 'groq' AND kind = 'transcribe'`).bind(day).first<Num>(),
    ])
    const whisperRows = limits.results.filter((r) => r.model.startsWith('whisper'))
    const writingRows = limits.results.filter((r) => !r.model.startsWith('whisper'))
    const most = (list: (Capacity | null)[]) => list.filter((c): c is Capacity => c !== null).sort((a, b) => b.pct - a.pct)[0] ?? null
    return {
      whisper: most(whisperRows.map((r) => toCapacity(r, now, audio?.n ?? 0))),
      writing: most(writingRows.map((r) => toCapacity(r, now))),
    }
  } catch {
    return { whisper: null, writing: null }
  }
}

async function getMrrHistory(env: Env): Promise<Overview['mrrHistory']> {
  try {
    const rows = await env.DB.prepare('SELECT day, mrr_cents FROM daily_stats ORDER BY day DESC LIMIT 30').all<{ day: string; mrr_cents: number }>()
    return rows.results.reverse().map((r) => ({ day: r.day, mrrCents: r.mrr_cents }))
  } catch {
    return []
  }
}
