import type { Context } from 'hono'
import type { App } from './env'
import { FOUNDER_PAID, payingSql, priceCol, revenue, testCol } from './revenue'
import { listCost, type Usage as Usage4Cost } from '../shared/costs'
import { FREE_WEEKLY_WORDS, LAUNCH_PRICES, type AiDay, type AppUsage, type Count, type AiRoute, type Emails, type Founders, type Infrastructure, type Money, type PlanPerson, type ProviderLimit, type Usage } from '../shared/types'
import { checkServices } from './services'
import { foundingPlaces } from './places'
import { isLocal } from './auth'
import { isoWeek, lastWeeks, nowSec } from './time'
import { sampleEmails, samplePolar } from './samples'

const sample = (c: Context<App>) => isLocal(c) && c.env.DEV_SAMPLE_SERVICES === '1'

// Money, Founders, Infrastructure, Usage and Emails. Each route is guarded in index.ts by its section.
// Polar and Resend are read through the backend's private AdminRPC entrypoint, so their keys stay there.

const DAY = 86400
const utcDay = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10)
const safe = async <T,>(p: Promise<T>, fallback: T): Promise<T> => p.catch(() => fallback)

// MARK: Money

export async function money(c: Context<App>): Promise<Money> {
  const days = [7, 30, 90].includes(Number(c.req.query('days'))) ? Number(c.req.query('days')) : 30
  const tz = /^[A-Za-z_]+(\/[A-Za-z_+-]+)*$/.test(c.req.query('tzName') ?? '') ? c.req.query('tzName')! : 'UTC'
  const t = nowSec()
  type Row = { id: string; name: string; email: string; billing: 'monthly' | 'yearly' | null; at: number; price: number | null }
  const col = await priceCol(c.env.DB)
  const paying = payingSql(await testCol(c.env.DB))
  const [plans, renewals, ending, polar, rev] = await Promise.all([
    c.env.DB.prepare(
      `SELECT sum(plan = 'pro' AND coalesce(billing, 'monthly') <> 'yearly' AND ${paying}) pm, sum(plan = 'pro' AND billing = 'yearly' AND ${paying}) py,
        sum(plan = 'founder' AND ${paying}) f, sum(plan = 'free') fr FROM users`,
    ).first<{ pm: number | null; py: number | null; f: number | null; fr: number | null }>(),
    c.env.DB.prepare(
      `SELECT id, name, email, billing, renews_at at, ${col} price FROM users WHERE plan = 'pro' AND ${paying} AND ends_at IS NULL AND renews_at BETWEEN ? AND ? ORDER BY renews_at LIMIT 50`,
    )
      .bind(t, t + 30 * DAY)
      .all<Row>(),
    c.env.DB.prepare(`SELECT id, name, email, billing, ends_at at, ${col} price FROM users WHERE plan = 'pro' AND ${paying} AND ends_at IS NOT NULL ORDER BY ends_at LIMIT 50`).all<Row>(),
    sample(c)
      ? Promise.resolve({ p: samplePolar(days), e: undefined as string | undefined })
      : c.env.ADMIN_RPC
      ? c.env.ADMIN_RPC.money(days, tz).then(
          (p) => ('error' in p ? { p: null, e: p.error } : { p, e: p.problems?.length ? p.problems.join(' ') : undefined }),
          () => ({ p: null, e: "Couldn't reach Polar through the backend." }),
        )
      : Promise.resolve({ p: null, e: isLocal(c) ? 'Polar is only read on the live dashboard.' : 'The backend link (ADMIN_RPC) is missing.' }),
    revenue(c.env.DB),
  ])
  const pm = plans?.pm ?? 0
  const py = plans?.py ?? 0
  const person = (r: Row): PlanPerson => ({
    id: r.id, name: r.name, email: r.email, billing: r.billing, at: r.at,
    priceCents: r.price ?? (r.billing === 'yearly' ? LAUNCH_PRICES.proYearly : LAUNCH_PRICES.proMonthly),
  })
  return {
    days,
    plans: { proMonthly: pm, proYearly: py, founders: plans?.f ?? 0, free: plans?.fr ?? 0, mrrCents: rev.mrrCents, foundersCents: rev.foundersCents },
    renewals: renewals.results.map(person),
    ending: ending.results.map(person),
    polar: polar.p,
    ...(polar.e ? { polarError: polar.e } : {}),
  }
}

// MARK: Founders

export async function founders(c: Context<App>): Promise<Founders> {
  const week = isoWeek(nowSec())
  const rows = await c.env.DB.prepare(
    `SELECT u.id, u.founder_seat seat, u.name, u.email, u.created_at joined, coalesce(w.words, 0) words, ${await testCol(c.env.DB, 'u.')} test, ${(await testCol(c.env.DB)) === '0' ? '1' : FOUNDER_PAID('u.')} paid,
       (SELECT max(s.last_used_at) FROM sessions s WHERE s.user_id = u.id) seen
     FROM users u LEFT JOIN usage w ON w.user_id = u.id AND w.week = ?
     WHERE u.plan = 'founder' ORDER BY u.founder_seat IS NULL, u.founder_seat, u.created_at`,
  )
    .bind(week)
    .all<{ id: string; seat: number | null; name: string; email: string; joined: number; words: number; seen: number | null; test: number; paid: number }>()
  // Test founders, and founders without a paid Polar order once Polar was checked, don't take one of the 500 places.
  const taken = rows.results.filter((r) => !r.test && r.paid).length
  const rev = await revenue(c.env.DB)
  const checked = await c.env.DB.prepare("SELECT value FROM settings WHERE key = 'founder_orders_checked_at'").first<{ value: string }>().catch(() => null)
  return {
    checkedAt: checked ? Number(checked.value) : null,
    canCheck: c.get('me').role === 'owner',
    taken,
    places: await foundingPlaces(c.env.DB),
    revenueCents: c.get('me').access.includes('money') ? rev.foundersCents : null,
    founders: rows.results.map((r) => ({ id: r.id, seat: r.seat, name: r.name, email: r.email, joinedAt: r.joined, words: r.words, lastSeen: r.seen, isTest: !!r.test, noPayment: !r.test && !r.paid })),
  }
}

// MARK: Infrastructure

export async function infrastructure(c: Context<App>): Promise<Infrastructure> {
  const t = nowSec()
  const today = utcDay(t)
  const from = utcDay(t - 13 * DAY)
  const weekFrom = utcDay(t - 6 * DAY)
  type R = { provider: string; model: string; kind: string; requests: number; errors: number; ms: number; audio: number }
  const [services, limits, days, todayRows, weekRows] = await Promise.all([
    checkServices(c.env, isLocal(c)),
    safe(
      c.env.DB.prepare('SELECT * FROM provider_limits ORDER BY provider, model').all<Record<string, number | string | null>>().then((r) => r.results),
      [],
    ),
    safe(
      c.env.DB.prepare(
        `SELECT day, sum(requests) requests, sum(errors) errors, sum(audio_seconds) audio, sum(ms_total) ms FROM ai_daily WHERE day >= ? GROUP BY day ORDER BY day`,
      )
        .bind(from)
        .all<{ day: string; requests: number; errors: number; audio: number; ms: number }>()
        .then((r) => r.results),
      [],
    ),
    safe(
      c.env.DB.prepare(
        `SELECT provider, model, kind, requests, errors, ms_total ms, audio_seconds audio FROM ai_daily WHERE day = ? ORDER BY requests DESC`,
      )
        .bind(today)
        .all<R>()
        .then((r) => r.results),
      [],
    ),
    safe(
      c.env.DB.prepare(
        `SELECT provider, model, kind, sum(requests) requests, sum(errors) errors, sum(ms_total) ms, sum(audio_seconds) audio FROM ai_daily
         WHERE day >= ? GROUP BY provider, model, kind ORDER BY requests DESC`,
      )
        .bind(weekFrom)
        .all<R>()
        .then((r) => r.results),
      [],
    ),
  ])
  const byDay = new Map(days.map((d) => [d.day, d]))
  const dayList: AiDay[] = []
  for (let i = 13; i >= 0; i--) {
    const d = utcDay(t - i * DAY)
    const r = byDay.get(d)
    dayList.push({ day: d, requests: r?.requests ?? 0, errors: r?.errors ?? 0, audioSeconds: r?.audio ?? 0, avgMs: r && r.requests ? Math.round(r.ms / r.requests) : 0 })
  }
  const route = (r: R): AiRoute => ({ provider: r.provider, model: r.model, kind: r.kind, requests: r.requests, errors: r.errors, avgMs: r.requests ? Math.round(r.ms / r.requests) : 0, audioSeconds: r.audio })
  return {
    services,
    limits: limits.map(
      (l): ProviderLimit => ({
        provider: String(l.provider),
        model: String(l.model),
        limitRequests: l.limit_requests as number | null,
        remainingRequests: l.remaining_requests as number | null,
        resetAt: l.requests_reset_at as number | null,
        limitTokens: l.limit_tokens as number | null,
        remainingTokens: l.remaining_tokens as number | null,
        updatedAt: Number(l.updated_at),
      }),
    ),
    days: dayList,
    today: todayRows.map(route),
    week: weekRows.map(route),
  }
}

// MARK: Usage

export async function usage(c: Context<App>): Promise<Usage> {
  const t = nowSec()
  const weeks = lastWeeks(t, 12)
  const showNames = c.get('me').access.includes('users')
  const [byWeek, calls, top, limit] = await Promise.all([
    c.env.DB.prepare(
      `SELECT w.week, sum(CASE WHEN u.plan = 'free' THEN w.words ELSE 0 END) free, sum(CASE WHEN u.plan <> 'free' THEN w.words ELSE 0 END) paid,
         count(*) people FROM usage w JOIN users u ON u.id = w.user_id WHERE w.week >= ? AND w.words > 0 GROUP BY w.week`,
    )
      .bind(weeks[0])
      .all<{ week: string; free: number; paid: number; people: number }>(),
    safe(
      c.env.DB.prepare(
        `SELECT day, sum(CASE WHEN kind = 'transcribe' THEN requests - errors ELSE 0 END) tr, sum(CASE WHEN kind = 'chat' THEN requests - errors ELSE 0 END) ch
         FROM ai_daily WHERE day >= ? GROUP BY day`,
      )
        .bind(utcDay(t - 13 * DAY))
        .all<{ day: string; tr: number; ch: number }>()
        .then((r) => r.results),
      [],
    ),
    c.env.DB.prepare(
      `SELECT u.id, u.name, u.email, u.plan, w.words FROM usage w JOIN users u ON u.id = w.user_id WHERE w.week = ? AND w.words > 0 ORDER BY w.words DESC LIMIT 10`,
    )
      .bind(isoWeek(t))
      .all<{ id: string; name: string; email: string; plan: 'free' | 'pro' | 'founder'; words: number }>(),
    c.env.DB.prepare(
      `SELECT sum(u.plan = 'free') free, sum(u.plan = 'free' AND coalesce(w.words, 0) >= ?) atlimit FROM users u LEFT JOIN usage w ON w.user_id = u.id AND w.week = ?`,
    )
      .bind(FREE_WEEKLY_WORDS, isoWeek(t))
      .first<{ free: number | null; atlimit: number | null }>(),
  ])
  const wk = new Map(byWeek.results.map((r) => [r.week, r]))
  const cl = new Map(calls.map((r) => [r.day, r]))
  // AI cost this week (Monday, UTC, to now) for the top 10, for people who can see money.
  const costs = new Map<string, number>()
  if (c.get('me').access.includes('money') && top.results.length) {
    const d = new Date(t * 1000)
    const monday = utcDay(t - ((d.getUTCDay() + 6) % 7) * DAY)
    const ids = top.results.map((r) => r.id)
    const rows = await c.env.DB.prepare(
      `SELECT user_id, provider, model, kind, sum(requests) requests, sum(audio_seconds) audioSeconds, sum(billed_seconds) billedSeconds,
         sum(input_tokens) inputTokens, sum(output_tokens) outputTokens FROM ai_user_daily
       WHERE day >= ? AND user_id IN (${ids.map(() => '?').join(',')}) GROUP BY user_id, provider, model, kind`,
    )
      .bind(monday, ...ids)
      .all<Usage4Cost & { user_id: string }>()
      .catch(() => null)
    for (const r of rows?.results ?? []) costs.set(r.user_id, (costs.get(r.user_id) ?? 0) + listCost(r))
  }
  const app = await appUsage(c, t)
  const days: Usage['dictationsByDay'] = []
  for (let i = 13; i >= 0; i--) {
    const d = utcDay(t - i * DAY)
    days.push({ day: d, transcribe: cl.get(d)?.tr ?? 0, chat: cl.get(d)?.ch ?? 0 })
  }
  return {
    weeks: weeks.map((w) => ({ week: w, free: wk.get(w)?.free ?? 0, paid: wk.get(w)?.paid ?? 0, people: wk.get(w)?.people ?? 0 })),
    dictationsByDay: days,
    top: top.results.map((r, i) => ({
      id: showNames ? r.id : null,
      name: showNames ? r.name || r.email.split('@')[0] : `Person ${i + 1}`,
      plan: r.plan,
      words: r.words,
      aiCost: c.get('me').access.includes('money') ? costs.get(r.id) ?? 0 : null,
    })),
    freeAtLimit: limit?.atlimit ?? 0,
    freeUsers: limit?.free ?? 0,
    app,
  }
}

const SETUP_STEPS = ['welcome', 'account', 'mic', 'ax', 'key', 'engine', 'rep1', 'rep2', 'apps', 'words', 'done']
const LENGTHS = ['1-9', '10-29', '30-99', '100+']

/** The Mac app's anonymous daily counts (backend migration 0012), over the last 30 finished days. */
async function appUsage(c: Context<App>, t: number): Promise<AppUsage> {
  const days = 30
  const from = utcDay(t - days * DAY)
  const today = utcDay(t)
  const rows = await safe(
    c.env.DB.prepare('SELECT day, name, detail, app_version, count, total FROM app_events_daily WHERE day >= ? AND day < ?')
      .bind(from, today)
      .all<{ day: string; name: string; detail: string; app_version: string; count: number; total: number }>()
      .then((r) => r.results),
    [],
  )
  const sum = (name: string, keep: (r: (typeof rows)[number]) => boolean = () => true) => {
    const m = new Map<string, number>()
    for (const r of rows) if (r.name === name && keep(r)) m.set(r.detail, (m.get(r.detail) ?? 0) + r.count)
    return m
  }
  const sorted = (m: Map<string, number>, order?: string[]): Count[] =>
    order ? order.filter((k) => m.has(k)).map((k) => ({ key: k, count: m.get(k)! })) : [...m].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count)
  const active = new Map<string, number>()
  for (const r of rows) if (r.name === 'active') active.set(r.day, (active.get(r.day) ?? 0) + r.count)
  const weekAgo = utcDay(t - 7 * DAY)
  const versions = new Map<string, number>()
  for (const r of rows) if (r.name === 'active' && r.day >= weekAgo) versions.set(r.app_version || 'Unknown', (versions.get(r.app_version || 'Unknown') ?? 0) + r.count)
  const dict = rows.filter((r) => r.name === 'dictation')
  return {
    days,
    activeByDay: Array.from({ length: days }, (_, i) => {
      const d = utcDay(t - (days - i) * DAY)
      return { day: d, macs: active.get(d) ?? 0 }
    }),
    dictations: {
      cloud: dict.filter((r) => r.detail === 'cloud').reduce((a, r) => a + r.count, 0),
      thisMac: dict.filter((r) => r.detail === 'this_mac').reduce((a, r) => a + r.count, 0),
      words: dict.reduce((a, r) => a + r.total, 0),
    },
    lengths: sorted(sum('length'), LENGTHS),
    styles: sorted(sum('style')),
    setup: sorted(sum('setup'), SETUP_STEPS),
    features: sorted(sum('feature')),
    fallbacks: sorted(sum('fallback')),
    checkouts: sorted(sum('checkout')),
    versions: sorted(versions),
    macos: sorted(sum('macos')),
    limitReached: [...sum('limit').values()].reduce((a, b) => a + b, 0),
  }
}

// MARK: Emails

export async function emails(c: Context<App>): Promise<Emails> {
  if (sample(c)) return sampleEmails()
  if (!c.env.ADMIN_RPC) return { emails: [], hasMore: false, error: isLocal(c) ? 'Emails are only read on the live dashboard.' : 'The backend link (ADMIN_RPC) is missing.' }
  const after = c.req.query('after') || undefined
  try {
    return await c.env.ADMIN_RPC.emails(50, after)
  } catch {
    return { emails: [], hasMore: false, error: "Couldn't reach Resend through the backend." }
  }
}

/** Owners: check every founder against Polar's paid founding orders now (the backend also does it nightly). */
export async function checkFounders(c: Context<App>) {
  if (!c.env.ADMIN_RPC || isLocal(c)) return c.json({ error: 'not_set_up', message: isLocal(c) ? 'Polar is only checked on the live dashboard.' : 'The backend link (ADMIN_RPC) is missing.' }, 503)
  const r = await c.env.ADMIN_RPC.syncFounders()
  if ('error' in r) return c.json({ error: 'refused', message: r.error }, 502)
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(c.get('me').email, 'founders.checked', 'Polar', JSON.stringify(r), nowSec())
    .run()
  return c.json(r)
}
