import type { Env } from './env'
import { FREE_WEEKLY_WORDS, type FeedbackItem, type Platform, type UserPlatform, type DeletedInfo, type UserDetail, type UserEvent, type UserFilter, type UserRow, type UsersPage, type UserActionRequest } from '../shared/types'
import { isoWeek, lastWeeks, nowSec } from './time'
import { FOUNDER_PAID, phase2Cols, priceCol, testCol } from './revenue'
import { LAUNCH_PRICES } from '../shared/types'
import { feedbackFor } from './feedback'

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
  suspended_at: number | null
  comped: number
  comp_until: number | null
}

type Session = { created_at: number; last_used_at: number; expires_at: number; app_version: string | null; device: string | null }

const select = (col: string, test: string, p2: { suspended: string; comped: string; compUntil: string }) => `SELECT u.id, u.name, u.email, u.method, u.plan, u.billing, u.founder_seat, u.created_at,
  ${p2.suspended} suspended_at, ${p2.comped} comped, ${p2.compUntil} comp_until, ${col} price_cents, ${test} is_test, u.subscription_id, ${test === '0' ? '1' : FOUNDER_PAID('u.')} founder_paid, u.renews_at, u.ends_at, u.welcomed_at, coalesce(w.words, 0) words,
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
  suspended: !!r.suspended_at,
  comped: r.plan === 'pro' && !!r.comped && !r.subscription_id,
  compUntil: r.plan === 'pro' && r.comped && !r.subscription_id ? r.comp_until : null,
})

const filters = (test: string): Record<UserFilter, string> => ({
  all: '1',
  free: `u.plan = 'free'`,
  pro: `u.plan = 'pro'`,
  founder: `u.plan = 'founder'`,
  limit: `u.plan = 'free' AND coalesce(w.words, 0) >= ${FREE_WEEKLY_WORDS}`,
  week: 'u.created_at >= ?2',
  test: `${test} = 1`,
  deleted: '0', // listed from deleted_users instead (listDeleted)
})

export async function listUsers(
  env: Env,
  opts: { filter: UserFilter; q: string; limit: number; offset: number; weekStart: number },
): Promise<UsersPage> {
  const week = isoWeek(nowSec())
  const q = opts.q.trim().toLowerCase()
  const deletedCount = await env.DB.prepare('SELECT count(*) n FROM deleted_users').first<{ n: number }>().catch(() => null)
  // ?2 and ?3 are always referenced so every query takes the same bindings
  const test = await testCol(env.DB, 'u.')
  const FILTERS = filters(test)
  const where = ['(?2 IS NULL OR 1)', '(?3 IS NULL OR 1)', FILTERS[opts.filter] ?? '1']
  if (q) where.push(`(lower(u.name) LIKE ?3 OR u.email LIKE ?3)`)
  const like = `%${q.replace(/[%_]/g, '')}%`
  const sqlWhere = ` WHERE ${where.join(' AND ')}`
  const SELECT = select(await priceCol(env.DB, 'u.'), test, await phase2Cols(env.DB, 'u.'))

  if (opts.filter === 'deleted') {
    const page = await listDeleted(env, q, opts.limit, opts.offset)
    const counts = await listUsers(env, { ...opts, filter: 'all', q: '', limit: 0, offset: 0 })
    return { rows: page.rows, total: page.total, counts: { ...counts.counts, deleted: deletedCount?.n ?? 0 } }
  }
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
      deleted: deletedCount?.n ?? 0,
    },
  }
}

type DeletedRaw = {
  id: string; email: string; name: string; method: string | null; plan: string | null; billing: string | null; is_test: number
  created_at: number | null; last_seen: number | null; words_total: number; deleted_at: number; erase_at: number
  by: string; reason: string | null; note: string | null; usage_json: string | null
}

const deletedInfo = (r: DeletedRaw): DeletedInfo => ({ at: r.deleted_at, eraseAt: r.erase_at, by: r.by, reason: r.reason, note: r.note, wordsTotal: r.words_total })

/** A deleted account shown like a row: its plan when it was deleted, plus when and why. */
const deletedRow = (r: DeletedRaw): UserRow => ({
  id: r.id, name: r.name, email: r.email, method: r.method ?? '', plan: (r.plan as UserRow['plan']) ?? 'free', billing: null, founderSeat: null,
  createdAt: r.created_at ?? r.deleted_at, renewsAt: null, endsAt: null, words: 0, lastSeen: r.last_seen, priceCents: null,
  isTest: !!r.is_test, paying: false, suspended: false, comped: false, compUntil: null, deleted: deletedInfo(r),
})

/** Accounts deleted in the last 30 days, newest first (deleted_users, from migration 0014). */
async function listDeleted(env: Env, q: string, limit: number, offset: number): Promise<{ rows: UserRow[]; total: number }> {
  const like = `%${q.replace(/[%_]/g, '')}%`
  const where = q ? 'WHERE lower(name) LIKE ?1 OR email LIKE ?1' : 'WHERE ?1 IS NOT NULL'
  try {
    const [rows, total] = await Promise.all([
      env.DB.prepare(`SELECT * FROM deleted_users ${where} ORDER BY deleted_at DESC LIMIT ?2 OFFSET ?3`).bind(like, limit, offset).all<DeletedRaw>(),
      env.DB.prepare(`SELECT count(*) n FROM deleted_users ${where}`).bind(like).first<{ n: number }>(),
    ])
    return { rows: rows.results.map(deletedRow), total: total?.n ?? 0 }
  } catch {
    return { rows: [], total: 0 } // before migration 0014
  }
}

export async function getUser(env: Env, id: string): Promise<UserDetail | null> {
  const now = nowSec()
  const weeks = lastWeeks(now, 12)
  const SELECT = select(await priceCol(env.DB, 'u.'), await testCol(env.DB, 'u.'), await phase2Cols(env.DB, 'u.'))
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
  if (!user) return getDeletedUser(env, id, weeks)
  const [history, extra] = await Promise.all([userHistory(env, user.id, user.email), userExtras(env, user.id)])
  const byWeek = new Map(usage.results.map((r) => [r.week, r.words]))
  return {
    ...toRow(user),
    welcomedAt: user.welcomed_at ?? null,
    appVersion: sessions.results.find((s) => s.app_version)?.app_version ?? null,
    sessions: sessions.results.map((s) => ({ createdAt: s.created_at, lastUsedAt: s.last_used_at, expiresAt: s.expires_at, appVersion: s.app_version, device: s.device })),
    weeks: weeks.map((week) => ({ week, words: byWeek.get(week) ?? 0 })),
    suspendedAt: user.suspended_at,
    history,
    ...extra,
  }
}

/**
 * The parts of the user page that come with migrations 0023 and 0024 (20 Nov 2026): how they signed up, where they
 * use Sayd, where they pay, their feedback and the team's note. Each read falls back to empty if the backend that
 * adds its table hasn't been deployed yet, so the page never breaks.
 */
async function userExtras(env: Env, id: string): Promise<Pick<UserDetail, 'signup' | 'platforms' | 'store' | 'feedback' | 'note'>> {
  const [su, pl, pay, fb, note] = await Promise.all([
    env.DB.prepare('SELECT signup_platform, signup_device, signup_version FROM users WHERE id = ?').bind(id)
      .first<{ signup_platform: Platform | null; signup_device: string | null; signup_version: string | null }>().catch(() => null),
    env.DB.prepare('SELECT platform, app_version, device, first_seen, last_seen FROM user_platforms WHERE user_id = ? ORDER BY last_seen DESC').bind(id)
      .all<{ platform: Platform; app_version: string | null; device: string | null; first_seen: number; last_seen: number }>().catch(() => ({ results: [] })),
    env.DB.prepare('SELECT plan, subscription_id, founder_order_id FROM users WHERE id = ?').bind(id)
      .first<{ plan: string; subscription_id: string | null; founder_order_id: string | null }>().catch(() => null),
    feedbackFor(env, id).catch(() => [] as FeedbackItem[]),
    env.DB.prepare('SELECT body, updated_at, updated_by FROM user_notes WHERE user_id = ?').bind(id)
      .first<{ body: string; updated_at: number; updated_by: string }>().catch(() => null),
  ])
  const play = (v: string | null | undefined) => !!v && v.startsWith('play:')
  const store: UserDetail['store'] = !pay ? null
    : pay.plan === 'founder' ? (play(pay.founder_order_id) ? 'play' : pay.founder_order_id ? 'polar' : null)
    : play(pay.subscription_id) ? 'play' : pay.subscription_id ? 'polar' : null
  return {
    signup: su?.signup_platform ? { platform: su.signup_platform, device: su.signup_device, version: su.signup_version } : null,
    platforms: (pl.results ?? []).map((r): UserPlatform => ({ platform: r.platform, appVersion: r.app_version, device: r.device, firstSeen: r.first_seen, lastSeen: r.last_seen })),
    store,
    feedback: fb,
    note: note && note.body ? { body: note.body, updatedAt: note.updated_at, updatedBy: note.updated_by } : null,
  }
}

/** Owners: the team's note about one person (empty clears it). */
export async function saveNote(env: Env, actor: string, id: string, body: string): Promise<{ ok: true } | { error: string }> {
  const text = body.replace(/\r\n/g, '\n').trim().slice(0, 4000)
  const user = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(id).first<{ email: string }>()
  if (!user) return { error: 'This account no longer exists.' }
  try {
    await env.DB.prepare(
      'INSERT INTO user_notes (user_id, body, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (user_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at, updated_by = excluded.updated_by',
    ).bind(id, text, nowSec(), actor).run()
  } catch {
    return { error: "Notes open once Sayd's server is updated (migration 0024)." }
  }
  return { ok: true }
}

/** A deleted account's page: what it was, when and why it was deleted, and its last 12 weeks of words. */
async function getDeletedUser(env: Env, id: string, weeks: string[]): Promise<UserDetail | null> {
  const r = await env.DB.prepare('SELECT * FROM deleted_users WHERE id = ?').bind(id).first<DeletedRaw>().catch(() => null)
  if (!r) return null
  let usage: { week: string; words: number }[] = []
  try {
    usage = r.usage_json ? JSON.parse(r.usage_json) : []
  } catch {
    usage = []
  }
  const byWeek = new Map(usage.map((u) => [u.week, u.words]))
  return {
    ...deletedRow(r),
    welcomedAt: null,
    appVersion: null,
    sessions: [],
    weeks: weeks.map((week) => ({ week, words: byWeek.get(week) ?? 0 })),
    suspendedAt: null,
    history: await userHistory(env, r.id, r.email),
    signup: null,
    platforms: [],
    store: null,
    feedback: [],
    note: null,
  }
}

/**
 * What the team did to this account, from admin_audit. Phase 2 actions carry the user's id in their detail
 * (so the history survives an email change); older entries (test account marks) are matched by email.
 */
async function userHistory(env: Env, id: string, email: string): Promise<UserEvent[]> {
  const rows = await env.DB.prepare(
    `SELECT actor, action, detail, created_at FROM admin_audit WHERE action LIKE 'user.%' AND (detail LIKE ?1 OR (target = ?2 AND detail IS NULL)) ORDER BY created_at DESC LIMIT 50`,
  )
    .bind(`%"userId":"${id.replace(/[%_"]/g, '')}"%`, email)
    .all<{ actor: string; action: string; detail: string | null; created_at: number }>()
    .catch(() => ({ results: [] as { actor: string; action: string; detail: string | null; created_at: number }[] }))
  return rows.results.map((r) => {
    let d: Record<string, unknown> = {}
    try {
      d = r.detail ? JSON.parse(r.detail) : {}
    } catch {
      /* not JSON: no detail */
    }
    const { reason, userId: _u, ...rest } = d as { reason?: string; userId?: string }
    return { action: r.action.slice(5), actor: r.actor, reason: typeof reason === 'string' ? reason : null, detail: rest, createdAt: r.created_at }
  })
}

/** Owners only: one action on one account through the backend (which holds Polar and email). Returns the audit detail. */
export async function runUserAction(
  env: Env,
  actor: string,
  id: string,
  body: UserActionRequest,
): Promise<{ ok: true } | { error: string; status?: number }> {
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : ''
  if (reason.length < 3) return { error: 'Write a short reason. It goes into the history.' }
  if (!ACTIONS.includes(body.action)) return { error: 'Unknown action.' }
  if (!env.ADMIN_RPC) return { error: "The dashboard can't reach Sayd's server right now. Try again in a moment.", status: 503 }
  if (body.action === 'delete') {
    const user = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(id).first<{ email: string }>()
    if (!user) return { error: 'This account no longer exists.', status: 404 }
    if ((body.confirm ?? '').trim().toLowerCase() !== user.email) return { error: "Type the person's email exactly to confirm." }
  }
  const { reason: _r, ...action } = body as UserActionRequest & { confirm?: string }
  delete (action as { confirm?: string }).confirm
  // A delete keeps who did it and why with the account, so its page can show it for 30 days.
  if (body.action === 'delete') Object.assign(action, { reason, by: actor })
  const res = await env.ADMIN_RPC.userAction(id, action)
  if ('error' in res) return { error: res.error }
  await env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(actor, `user.${body.action}`, res.email, JSON.stringify({ userId: id, reason, ...res.detail }), nowSec())
    .run()
  return { ok: true }
}

const ACTIONS: UserActionRequest['action'][] = ['comp', 'uncomp', 'words', 'edit', 'signout', 'suspend', 'unsuspend', 'delete', 'restore', 'billing_cancel', 'billing_refund', 'billing_extend']


/** Owners only: mark an account as a test account (no income in the money figures, no public founding place). */
export async function setTestAccount(env: Env, id: string, on: boolean): Promise<{ email: string } | null> {
  const user = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(id).first<{ email: string }>()
  if (!user) return null
  await env.DB.prepare('UPDATE users SET is_test = ? WHERE id = ?').bind(on ? 1 : 0, id).run()
  return user
}
