import type { Env } from './env'
import { FOUNDING_PLACES, FREE_WEEKLY_WORDS, PRICES, type Overview } from '../shared/types'
import { DAY, dayStart, isoWeek, nowSec, weekStart } from './time'
import { checkServices } from './services'

type Num = { n: number }

export async function getOverview(env: Env, email: string, tz: number, local = false): Promise<Overview> {
  const now = nowSec()
  const today = dayStart(now, tz)
  const from14 = today - 13 * DAY
  const monday = weekStart(now, tz)
  const week = isoWeek(now)

  const [admin, total, byDay, lastWeekSame, plans, limit, active, seenByDay, words, services] = await Promise.all([
    env.DB.prepare('SELECT name FROM users WHERE email = ?').bind(email).first<{ name: string }>(),
    env.DB.prepare('SELECT count(*) n FROM users').first<Num>(),
    env.DB.prepare('SELECT CAST((created_at - ?1) / 86400 AS INTEGER) d, count(*) n FROM users WHERE created_at >= ?1 GROUP BY d')
      .bind(from14)
      .all<{ d: number; n: number }>(),
    env.DB.prepare('SELECT count(*) n FROM users WHERE created_at >= ? AND created_at < ?').bind(today - 7 * DAY, now - 7 * DAY).first<Num>(),
    env.DB.prepare(
      `SELECT plan, billing, (ends_at IS NOT NULL) cancelling, count(*) n FROM users GROUP BY plan, billing, cancelling`,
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
  ])

  const joinedByDay = Array(14).fill(0)
  for (const r of byDay.results) if (r.d >= 0 && r.d < 14) joinedByDay[r.d] = r.n

  const daysThisWeek = Math.floor((today - monday) / DAY) + 1
  const lastSeenByDay = Array(daysThisWeek).fill(0)
  for (const r of seenByDay.results) if (r.d >= 0 && r.d < daysThisWeek) lastSeenByDay[r.d] = r.n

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
    admin: { name: admin?.name || email.split('@')[0], email },
    users: {
      total: total?.n ?? 0,
      joinedToday: joinedByDay[13],
      joinedSameDayLastWeek: lastWeekSame?.n ?? 0,
      joinedByDay,
    },
    money: {
      mrrCents: proMonthly * PRICES.proMonthly + Math.round((proYearly * PRICES.proYearly) / 12),
      pro: proMonthly + proYearly,
      proMonthly,
      proYearly,
      cancelling,
    },
    founders: { taken: founders, places: FOUNDING_PLACES, revenueCents: founders * PRICES.founder },
    limit: { hit: limit?.n ?? 0, free },
    active: { week: active?.n ?? 0, lastSeenByDay },
    cloudWords: { week: words?.n ?? 0 },
    capacity: null,
    services,
  }
}
