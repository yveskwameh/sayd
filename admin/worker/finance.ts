import type { Context } from 'hono'
import type { App } from './env'
import { isLocal } from './auth'
import { nowSec } from './time'
import { FOUNDER_PAID, priceCol, revenue, testCol } from './revenue'
import { samplePolar } from './samples'
import { actualCost, listCost, MODEL_PRICES, paymentFee, type Usage } from '../shared/costs'
import { LAUNCH_PRICES, type PersonCost, type Finance, type FinanceModel, type FinancePerson, type PeopleSort, type Plan, type ServiceCost } from '../shared/types'

// Finance tab: what Sayd earns this month, what it costs (AI per model and per person, services Yves pays for),
// and what is left. AI calls are counted by the backend (ai_daily, ai_user_daily); prices are list prices from
// shared/costs.ts. "Actual" is what Sayd pays today: $0 for Groq on its free plan, and Workers AI only above its
// free 10,000 Neurons a day.

const sample = (c: Context<App>) => isLocal(c) && c.env.DEV_SAMPLE_SERVICES === '1'
type Row = Usage & { requests: number }

function monthBounds(month: string | undefined) {
  const now = new Date()
  const m = /^\d{4}-\d{2}$/.test(month ?? '') ? month! : now.toISOString().slice(0, 7)
  const [y, mo] = m.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  const current = m === now.toISOString().slice(0, 7)
  const days = current ? now.getUTCDate() : daysInMonth
  return { month: m, first: `${m}-01`, last: `${m}-${String(daysInMonth).padStart(2, '0')}`, days, daysInMonth, current }
}

const usageCols = `sum(requests) requests, sum(audio_seconds) audioSeconds, sum(billed_seconds) billedSeconds,
  sum(input_tokens) inputTokens, sum(output_tokens) outputTokens`

export async function getFinance(c: Context<App>): Promise<Finance> {
  const db = c.env.DB
  const me = c.get('me')
  const b = monthBounds(c.req.query('month'))
  const sort: PeopleSort = c.req.query('sort') === 'profit' ? 'profit' : 'cost'
  const planFilter = ['free', 'pro', 'founder', 'test'].includes(c.req.query('plan') ?? '') ? (c.req.query('plan') as Plan | 'test') : null
  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 25, 1), 100)
  const offset = Math.max(Number(c.req.query('offset')) || 0, 0)
  const showNames = me.access.includes('users')

  const settings = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>().catch(() => null)
  const setting = (k: string) => settings?.results.find((s) => s.key === k)?.value ?? null
  const groqPlan = setting('groq_plan') === 'developer' ? 'developer' : 'free'
  const hook = setting('web_deploy_hook')

  // Before the backend's migration 0009 has run these tables or columns are missing: the costs show as zero.
  const [dayRows, userRows, services, rev, col] = await Promise.all([
    db
      .prepare(`SELECT day, provider, model, kind, ${usageCols} FROM ai_daily WHERE day BETWEEN ? AND ? GROUP BY day, provider, model, kind`)
      .bind(b.first, b.last)
      .all<Row & { day: string }>()
      .catch(() => null),
    db
      .prepare(`SELECT user_id, provider, model, kind, ${usageCols} FROM ai_user_daily WHERE day BETWEEN ? AND ? GROUP BY user_id, provider, model, kind`)
      .bind(b.first, b.last)
      .all<Row & { user_id: string }>()
      .catch(() => null),
    db.prepare('SELECT id, name, cents, per, note FROM service_costs ORDER BY created_at, id').all<ServiceCost>().catch(() => null),
    revenue(db),
    priceCol(db, 'u.'),
  ])

  // AI by model
  const days = dayRows?.results ?? []
  const models = new Map<string, FinanceModel>()
  const byDay = new Map<string, number>()
  for (const r of days) {
    const key = `${r.provider}/${r.model}`
    const m = models.get(key) ?? { key, label: MODEL_PRICES[key]?.label ?? r.model, kind: r.kind, requests: 0, audioSeconds: 0, inputTokens: 0, outputTokens: 0, listCost: 0, actualCost: 0, free: null }
    m.requests += r.requests
    m.audioSeconds += r.audioSeconds
    m.inputTokens += r.inputTokens
    m.outputTokens += r.outputTokens
    m.listCost += listCost(r)
    m.actualCost += actualCost([r], groqPlan)
    m.free = r.provider === 'groq' && groqPlan === 'free' ? 'Groq free plan' : r.provider === 'workers-ai' ? '10,000 Neurons free a day' : null
    models.set(key, m)
    byDay.set(r.day, (byDay.get(r.day) ?? 0) + listCost(r))
  }
  const aiList = [...models.values()].reduce((a, m) => a + m.listCost, 0)
  const aiActual = actualCost(days, groqPlan)

  // Per person
  const perUser = new Map<string, { cost: number; requests: number; audio: number }>()
  for (const r of userRows?.results ?? []) {
    const p = perUser.get(r.user_id) ?? { cost: 0, requests: 0, audio: 0 }
    p.cost += listCost(r)
    p.requests += r.requests
    p.audio += r.audioSeconds
    perUser.set(r.user_id, p)
  }
  type U = { id: string; name: string; email: string; plan: Plan; billing: 'monthly' | 'yearly' | null; price: number | null; test: number; sub: string | null; fpaid: number }
  const test = await testCol(db, 'u.')
  const fields = `u.id, u.name, u.email, u.plan, u.billing, ${col} price, ${test} test, u.subscription_id sub, ${test === '0' ? '1' : FOUNDER_PAID('u.')} fpaid`
  const users = await db
    .prepare(`SELECT ${fields} FROM users u WHERE u.plan IN ('pro', 'founder') OR ${test} = 1`)
    .all<U>()
  const ids = [...perUser.keys()].filter((id) => !users.results.some((u) => u.id === id))
  const freeUsers: U[] = []
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90)
    const r = await db.prepare(`SELECT ${fields} FROM users u WHERE u.id IN (${part.map(() => '?').join(',')})`).bind(...part).all<U>()
    freeUsers.push(...r.results)
  }
  const everyone: FinancePerson[] = [...users.results, ...freeUsers].map((u) => {
    const use = perUser.get(u.id) ?? { cost: 0, requests: 0, audio: 0 }
    const yearly = u.billing === 'yearly'
    const price = u.price ?? (yearly ? LAUNCH_PRICES.proYearly : LAUNCH_PRICES.proMonthly)
    // Test accounts and Pro without a Polar subscription bring in nothing; their AI use is still a cost.
    const paying = !u.test && ((u.plan === 'founder' && !!u.fpaid) || (u.plan === 'pro' && !!u.sub))
    const pays = paying && u.plan === 'pro' ? (yearly ? Math.round(price / 12) : price) : 0
    const fee = paying && u.plan === 'pro' ? (yearly ? Math.round(paymentFee(price) / 12) : paymentFee(price)) : 0
    return {
      id: u.id,
      name: showNames ? u.name : null,
      email: showNames ? u.email : null,
      plan: u.plan,
      billing: u.plan === 'pro' ? u.billing : null,
      paysCents: pays,
      feeCents: fee,
      aiCost: use.cost,
      profitCents: Math.round(pays - fee - use.cost * 100),
      requests: use.requests,
      audioSeconds: use.audio,
      isTest: !!u.test,
      paying,
    }
  })
  // Test accounts get their own line, so real Free, Pro and founder costs stay clean.
  const byPlan = (['free', 'pro', 'founder', 'test'] as (Plan | 'test')[]).map((plan) => {
    const g = everyone.filter((p) => p.requests > 0 && (plan === 'test' ? p.isTest : !p.isTest && p.plan === plan))
    return { plan, people: g.length, cost: g.reduce((a, p) => a + p.aiCost, 0) }
  }).filter((g) => g.plan !== 'test' || g.people > 0)
  const filtered = everyone.filter((p) => !planFilter || (planFilter === 'test' ? p.isTest : !p.isTest && p.plan === planFilter))
  filtered.sort((a, b) => (sort === 'profit' ? a.profitCents - b.profitCents : b.aiCost - a.aiCost))

  // Revenue this month: Polar's own figures when it answers, otherwise worked out from what people pay.
  let revenueBlock: Finance['revenue']
  let polarProblem: string | null = null
  const answer = sample(c)
    ? samplePolar(b.days)
    : b.current && c.env.ADMIN_RPC
      ? await c.env.ADMIN_RPC.money(b.days, 'UTC').catch(() => ({ error: "Polar didn't answer." }))
      : null
  if (answer && 'error' in answer) polarProblem = answer.error
  const polar = answer && !('error' in answer) ? answer : null
  if (polar) {
    const gross = Math.round(polar.totals.revenue)
    const net = Math.round(polar.totals.netRevenue)
    // Polar's net is after refunds and fees. Refunds this month are counted apart, so the rest is Polar's fees.
    const monthStart = Date.UTC(Number(b.month.slice(0, 4)), Number(b.month.slice(5, 7)) - 1, 1) / 1000
    const refunds = polar.refunds.filter((r) => r.createdAt >= monthStart && r.status !== 'failed' && r.status !== 'canceled').reduce((a, r) => a + r.amountCents, 0)
    revenueBlock = { grossCents: gross, netCents: net, refundsCents: refunds, feesCents: Math.max(0, gross - refunds - net), mrrCents: rev.mrrCents, foundersCents: rev.foundersCents, source: 'polar' }
  } else {
    const gross = Math.round((rev.mrrCents * b.days) / b.daysInMonth)
    const fees = everyone.reduce((a, p) => a + p.feeCents, 0)
    const net = gross - Math.round((fees * b.days) / b.daysInMonth)
    revenueBlock = {
      grossCents: gross, netCents: net, refundsCents: 0, feesCents: gross - net, mrrCents: rev.mrrCents, foundersCents: rev.foundersCents, source: 'estimate',
      note: b.current
        ? `${polarProblem ?? "Polar didn't answer."} So this is worked out from what people pay.`
        : 'Past months are worked out from what people pay today.',
    }
  }

  const items = services?.results ?? []
  const servicesMonth = items.reduce((a, s) => a + (s.per === 'year' ? Math.round(s.cents / 12) : s.cents), 0)
  const scale = b.daysInMonth / Math.max(1, b.days)
  const net = revenueBlock.netCents ?? 0
  // Month end: what's earned so far plus what paying Pro subscribers bring in over the days left, after fees.
  // Refunds and one-off payments are not repeated. AI keeps its daily pace; services are a fixed monthly cost.
  const leftShare = (b.daysInMonth - b.days) / b.daysInMonth
  const expectedNet = net + Math.round(everyone.reduce((a, p) => a + (p.paysCents - p.feeCents), 0) * leftShare)
  return {
    month: b.month,
    days: b.days,
    daysInMonth: b.daysInMonth,
    groqPlan,
    revenue: revenueBlock,
    ai: {
      listCost: aiList,
      actualCost: aiActual,
      models: [...models.values()].sort((a, b) => b.listCost - a.listCost),
      byDay: Array.from({ length: b.days }, (_, i) => {
        const d = `${b.month}-${String(i + 1).padStart(2, '0')}`
        return { day: d, cost: byDay.get(d) ?? 0 }
      }),
      byPlan,
    },
    services: { items, monthCents: servicesMonth },
    profit: {
      soFarCents: Math.round(net - aiActual * 100 - servicesMonth),
      expectedCents: Math.round(expectedNet - aiActual * 100 * scale - servicesMonth),
      atListPriceCents: Math.round(expectedNet - aiList * 100 * scale - servicesMonth),
    },
    people: { rows: filtered.slice(offset, offset + limit), total: filtered.length },
    canEdit: me.role === 'owner',
    webHook: { set: !!hook, ending: hook ? hook.slice(-4) : null },
    budget: (() => {
      const basis = setting('ai_budget_basis') === 'actual' ? 'actual' : 'paid'
      const spent = basis === 'actual' ? aiActual : aiList
      const [sentMonth, sentLevel] = (setting('ai_budget_alerted') ?? '').split(':')
      return {
        cents: Number(setting('ai_budget_cents')) || null,
        basis,
        spent,
        projected: spent * scale,
        alerted: sentMonth === b.month ? Number(sentLevel) || null : null,
      } as Finance['budget']
    })(),
  }
}

// MARK: Owner changes: services, Groq plan, the website rebuild link

async function audit(c: Context<App>, action: string, target: string, detail?: unknown) {
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(c.get('me').email, action, target, detail === undefined ? null : JSON.stringify(detail), nowSec())
    .run()
}

function readService(body: Record<string, unknown>) {
  const name = String(body.name ?? '').trim().slice(0, 80)
  const cents = Math.round(Number(body.cents))
  const per = body.per === 'year' ? 'year' : 'month'
  const note = String(body.note ?? '').trim().slice(0, 120) || null
  if (!name) return { error: 'Give the service a name.' }
  if (!Number.isInteger(cents) || cents < 0 || cents > 10_000_000) return { error: 'Use an amount between $0 and $100,000.' }
  return { name, cents, per, note }
}

export async function addService(c: Context<App>) {
  const s = readService(await c.req.json().catch(() => ({})))
  if ('error' in s) return c.json({ error: 'bad_request', message: s.error }, 400)
  await c.env.DB.prepare('INSERT INTO service_costs (name, cents, per, note, created_at) VALUES (?, ?, ?, ?, ?)').bind(s.name, s.cents, s.per, s.note, nowSec()).run()
  await audit(c, 'cost.added', s.name, { cents: s.cents, per: s.per })
  return c.json({ ok: true })
}

export async function updateService(c: Context<App>) {
  const s = readService(await c.req.json().catch(() => ({})))
  if ('error' in s) return c.json({ error: 'bad_request', message: s.error }, 400)
  const r = await c.env.DB.prepare('UPDATE service_costs SET name = ?, cents = ?, per = ?, note = ? WHERE id = ?').bind(s.name, s.cents, s.per, s.note, Number(c.req.param('id'))).run()
  if (!r.meta.changes) return c.json({ error: 'not_found', message: 'That cost is gone.' }, 404)
  await audit(c, 'cost.changed', s.name, { cents: s.cents, per: s.per })
  return c.json({ ok: true })
}

export async function removeService(c: Context<App>) {
  const row = await c.env.DB.prepare('SELECT name FROM service_costs WHERE id = ?').bind(Number(c.req.param('id'))).first<{ name: string }>()
  if (!row) return c.json({ error: 'not_found', message: 'That cost is gone.' }, 404)
  await c.env.DB.prepare('DELETE FROM service_costs WHERE id = ?').bind(Number(c.req.param('id'))).run()
  await audit(c, 'cost.removed', row.name)
  return c.json({ ok: true })
}

const HOOK = /^https:\/\/api\.cloudflare\.com\/client\/v4\/workers\/builds\/deploy_hooks\/[A-Za-z0-9_-]{8,}$/

export async function saveSetting(c: Context<App>) {
  const body = await c.req.json<{ key?: string; value?: string }>().catch(() => ({}) as { key?: string; value?: string })
  const value = String(body.value ?? '').trim()
  if (body.key === 'groq_plan') {
    if (value !== 'free' && value !== 'developer') return c.json({ error: 'bad_request', message: 'Pick free or developer.' }, 400)
  } else if (body.key === 'ai_budget_cents') {
    if (value && !(/^\d+$/.test(value) && Number(value) >= 100 && Number(value) <= 10_000_000)) return c.json({ error: 'bad_request', message: 'Use a budget between $1 and $100,000.' }, 400)
  } else if (body.key === 'ai_budget_basis') {
    if (value !== 'paid' && value !== 'actual') return c.json({ error: 'bad_request', message: 'Pick paid-plan prices or what you pay.' }, 400)
  } else if (body.key === 'web_deploy_hook') {
    if (value && !HOOK.test(value)) return c.json({ error: 'bad_request', message: "That isn't a Cloudflare deploy hook link. It starts with https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/" }, 400)
  } else return c.json({ error: 'bad_request', message: 'Unknown setting.' }, 400)
  if (!value) await c.env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(body.key).run()
  else
    await c.env.DB.prepare('INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by')
      .bind(body.key, value, nowSec(), c.get('me').email)
      .run()
  // The link itself is never written to the audit log.
  // A new budget starts its alerts again for this month.
  if (body.key === 'ai_budget_cents') await c.env.DB.prepare("DELETE FROM settings WHERE key = 'ai_budget_alerted'").run()
  await audit(c, 'setting.changed', body.key!, body.key === 'web_deploy_hook' ? undefined : { value })
  return c.json({ ok: true })
}

// MARK: One person's cost (user page)

export async function personCost(c: Context<App>, userId: string): Promise<PersonCost | undefined> {
  const db = c.env.DB
  const b = monthBounds(undefined)
  const lastStart = new Date(Date.UTC(Number(b.month.slice(0, 4)), Number(b.month.slice(5)) - 2, 1)).toISOString().slice(0, 10)
  const [rows, last, col] = await Promise.all([
    db.prepare(`SELECT provider, model, kind, ${usageCols} FROM ai_user_daily WHERE user_id = ? AND day BETWEEN ? AND ? GROUP BY provider, model, kind`)
      .bind(userId, b.first, b.last).all<Row>().catch(() => null),
    db.prepare(`SELECT provider, model, kind, ${usageCols} FROM ai_user_daily WHERE user_id = ? AND day >= ? AND day < ? GROUP BY provider, model, kind`)
      .bind(userId, lastStart, b.first).all<Row>().catch(() => null),
    priceCol(db, 'u.'),
  ])
  const tc = await testCol(db, 'u.')
  const u = await db.prepare(`SELECT u.plan, u.billing, ${col} price, ${tc} test, u.subscription_id sub FROM users u WHERE u.id = ?`).bind(userId).first<{ plan: Plan; billing: 'monthly' | 'yearly' | null; price: number | null; test: number; sub: string | null }>()
  if (!u) return undefined
  const list = rows?.results ?? []
  const models = list.map((r) => ({ label: MODEL_PRICES[`${r.provider}/${r.model}`]?.label ?? r.model, kind: r.kind, requests: r.requests, cost: listCost(r) })).sort((a, b) => b.cost - a.cost)
  const aiCost = models.reduce((a, m) => a + m.cost, 0)
  const yearly = u.billing === 'yearly'
  const price = u.price ?? (yearly ? LAUNCH_PRICES.proYearly : LAUNCH_PRICES.proMonthly)
  const paying = !u.test && (u.plan === 'founder' || (u.plan === 'pro' && !!u.sub))
  const pays = paying && u.plan === 'pro' ? (yearly ? Math.round(price / 12) : price) : 0
  const fee = paying && u.plan === 'pro' ? (yearly ? Math.round(paymentFee(price) / 12) : paymentFee(price)) : 0
  return {
    month: b.month,
    aiCost,
    requests: list.reduce((a, r) => a + r.requests, 0),
    audioSeconds: list.reduce((a, r) => a + r.audioSeconds, 0),
    tokens: list.reduce((a, r) => a + r.inputTokens + r.outputTokens, 0),
    models,
    paysCents: pays,
    feeCents: fee,
    profitCents: Math.round(pays - fee - aiCost * 100),
    lastMonthAiCost: (last?.results ?? []).reduce((a, r) => a + listCost(r), 0),
  }
}
