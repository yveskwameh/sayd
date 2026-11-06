import type { Env } from './env'
import { FREE_WEEKLY_WORDS, type UserDetail, type UserFilter, type UserRow, type UsersPage } from '../shared/types'
import { isoWeek, lastWeeks, nowSec } from './time'
import { FOUNDER_PAID, priceCol, testCol } from './revenue'
import { LAUNCH_PRICES } from '../shared/types'

type Raw = {
  id: string
  name: string
  email: string
  method: string
  plan: UserRow['plan']
  billing: UserRow['billing']
  founder_seat: number | null
  created_at: number
  renews_at: number | null
  ends_at: number | null
  words: number
  last_seen: number | null
  welcomed_at?: number | null
  price_cents: number | null
  is_test: number
  subscription_id: string | null
  founder_paid: number
}

type Session = { created_at: number; last_used_at: number; expires_at: number; app_version: string | null; device: string | null }

const select = (col: string, test: string) => `SELECT u.id, u.name, u.email, u.method, u.plan, u.billing, u.founder_seat, u.created_at,
  ${col} price_cents, ${test} is_test, u.subscription_id, ${test === '0' ? '1' : FOUNDER_PAID('u.')} founder_paid, u.renews_at, u.ends_at, u.welcomed_at, coalesce(w.words, 0) words,
  (SELECT max(s.last_used_at) FROM sessions s WHERE s.user_id = u.id) last_seen
  FROM users u LEFT JOIN usage w ON w.user_id = u.id AND w.week = ?1`

const toRow = (r: Raw): UserRow => ({
  id: r.id,
  name: r.name,
  email: r.email,
  method: r.method,
  plan: r.plan,
  // billing stays filled in after a Pro plan ends, so only show it for Pro
  billing: r.plan === 'pro' ? r.billing : null,
  founderSeat: r.founder_seat,
  createdAt: r.created_at,
  renewsAt: r.plan === 'pro' ? r.renews_at : null,
  endsAt: r.plan === 'pro' ? r.ends_at : null,
  words: r.words,
  lastSeen: r.last_seen,
  // People from before Sayd kept each price paid the launch prices.
  priceCents:
    r.plan === 'founder' ? r.price_cents ?? LAUNCH_PRICES.founder
    : r.plan === 'pro' ? r.price_cents ?? (r.billing === 'yearly' ? LAUNCH_PRICES.proYearly : LAUNCH_PRICES.proMonthly)
    : null,
  isTest: !!r.is_test,
  paying: !r.is_test && ((r.plan === 'founder' && !!r.founder_paid) || (r.plan === 'pro' && !!r.subscription_id)),
})

const filters = (test: string): Record<UserFilter, string> => ({
  all: '1',
  free: `u.plan = 'free'`,
  pro: `u.plan = 'pro'`,
  founder: `u.plan = 'founder'`,
  limit: `u.plan = 'free' AND coalesce(w.words, 0) >= ${FREE_WEEKLY_WORDS}`,
  week: 'u.created_at >= ?2',
  test: `${test} = 1`,
})

export async function listUsers(
  env: Env,
  opts: { filter: UserFilter; q: string; limit: number; offset: number; weekStart: number },
): Promise<UsersPage> {
  const week = isoWeek(nowSec())
  const q = opts.q.trim().toLowerCase()
  // ?2 and ?3 are always referenced so every query takes the same bindings
  const test = await testCol(env.DB, 'u.')
  const FILTERS = filters(test)
  const where = ['(?2 IS NULL OR 1)', '(?3 IS NULL OR 1)', FILTERS[opts.filter] ?? '1']
  if (q) where.push(`(lower(u.name) LIKE ?3 OR u.email LIKE ?3)`)
  const like = `%${q.replace(/[%_]/g, '')}%`
  const sqlWhere = ` WHERE ${where.join(' AND ')}`
  const SELECT = select(await priceCol(env.DB, 'u.'), test)

  const [rows, total, counts] = await Promise.all([
    env.DB.prepare(`${SELECT}${sqlWhere} ORDER BY u.created_at DESC LIMIT ?4 OFFSET ?5`)
      .bind(week, opts.weekStart, like, opts.limit, opts.offset)
      .all<Raw>(),
    env.DB.prepare(`SELECT count(*) n FROM users u LEFT JOIN usage w ON w.user_id = u.id AND w.week = ?1${sqlWhere}`)
      .bind(week, opts.weekStart, like)
      .first<{ n: number }>(),
    env.DB.prepare(
      `SELECT count(*) a, sum(u.plan = 'free') f, sum(u.plan = 'pro') p, sum(u.plan = 'founder') fo,
        sum(u.plan = 'free' AND coalesce(w.words, 0) >= ${FREE_WEEKLY_WORDS}) l, sum(u.created_at >= ?2) wk, sum(${test} = 1) t
        FROM users u LEFT JOIN usage w ON w.user_id = u.id AND w.week = ?1`,
    )
      .bind(week, opts.weekStart)
      .first<Record<'a' | 'f' | 'p' | 'fo' | 'l' | 'wk' | 't', number | null>>(),
  ])

  return {
    rows: rows.results.map(toRow),
    total: total?.n ?? 0,
    counts: {
      all: counts?.a ?? 0,
      free: counts?.f ?? 0,
      pro: counts?.p ?? 0,
      founder: counts?.fo ?? 0,
      limit: counts?.l ?? 0,
      week: counts?.wk ?? 0,
      test: counts?.t ?? 0,
    },
  }
}

export async function getUser(env: Env, id: string): Promise<UserDetail | null> {
  const now = nowSec()
  const weeks = lastWeeks(now, 12)
  const SELECT = select(await priceCol(env.DB, 'u.'), await testCol(env.DB, 'u.'))
  const [user, sessions, usage] = await Promise.all([
    env.DB.prepare(`${SELECT} WHERE u.id = ?2`).bind(isoWeek(now), id).first<Raw>(),
    // app_version and device arrive with migration 0006; before it, fall back to the older columns.
    env.DB.prepare('SELECT created_at, last_used_at, expires_at, app_version, device FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_used_at DESC')
      .bind(id, now)
      .all<Session>()
      .catch(() =>
        env.DB.prepare('SELECT created_at, last_used_at, expires_at, NULL app_version, NULL device FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_used_at DESC')
          .bind(id, now)
          .all<Session>(),
      ),
    env.DB.prepare(`SELECT week, words FROM usage WHERE user_id = ? AND week >= ?`).bind(id, weeks[0]).all<{ week: string; words: number }>(),
  ])
  if (!user) return null
  const byWeek = new Map(usage.results.map((r) => [r.week, r.words]))
  return {
    ...toRow(user),
    welcomedAt: user.welcomed_at ?? null,
    appVersion: sessions.results.find((s) => s.app_version)?.app_version ?? null,
    sessions: sessions.results.map((s) => ({ createdAt: s.created_at, lastUsedAt: s.last_used_at, expiresAt: s.expires_at, appVersion: s.app_version, device: s.device })),
    weeks: weeks.map((week) => ({ week, words: byWeek.get(week) ?? 0 })),
  }
}


/** Owners only: mark an account as a test account (no income in the money figures, no public founding place). */
export async function setTestAccount(env: Env, id: string, on: boolean): Promise<{ email: string } | null> {
  const user = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(id).first<{ email: string }>()
  if (!user) return null
  await env.DB.prepare('UPDATE users SET is_test = ? WHERE id = ?').bind(on ? 1 : 0, id).run()
  return user
}
