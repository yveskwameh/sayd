import type { Context } from 'hono'
import type { App } from './env'
import { isLocal } from './auth'
import { nowSec } from './time'
import type { CodePlan, CodeRow, Codes, GiftRow, NewCode, NewProCode, ProCodeRow } from '../shared/types'

// Finance > Codes. Polar holds the codes; only the backend has the Polar key, so every read and change goes
// through AdminRPC. On localhost with DEV_SAMPLE_SERVICES=1 the screen uses made-up codes kept in memory.

const DAY = 86_400
const sample = (c: Context<App>) => isLocal(c) && c.env.DEV_SAMPLE_SERVICES === '1'
const PRO = ['Sayd Pro Monthly', 'Sayd Pro Yearly']

function made(over: Partial<CodeRow> & Pick<CodeRow, 'id' | 'kind'>): CodeRow {
  const t = nowSec()
  return {
    code: null, name: '', creator: null, percent: 0, duration: 'once', months: null, maxUses: null, perPerson: null, used: 0,
    endsAt: null, startsAt: null, createdAt: t, products: PRO, note: null, off: false, commissionPct: null, sales: null, ...over,
  }
}

let samples: CodeRow[] | null = null
function sampleCodes(): CodeRow[] {
  if (samples) return samples
  const t = nowSec()
  const creator = (id: string, name: string, used: number, thisMonth: number, lastMonth: number, ago: number) =>
    made({ id, kind: 'creator', code: name.toUpperCase().replace(/[^A-Z0-9]/g, ''), name: 'Creator code: 20% off Pro', creator: name, percent: 20, perPerson: 1, used,
      createdAt: t - ago * DAY, commissionPct: 20, sales: { thisMonth, lastMonth, total: thisMonth + lastMonth, orders: used } })
  const student = (id: string, code: string, used: number, ago: number, note?: string) =>
    made({ id, kind: 'student', code, name: note ? `Student: 30% off Pro for a year` : 'Student: 30% off Pro for a year', percent: 30, duration: 'repeating', months: 12, maxUses: 1, used, off: used >= 1, createdAt: t - ago * DAY })
  const test = (id: string, code: string, used: number, ago: number) =>
    made({ id, kind: 'test', code, name: 'Test: 100% off', percent: 100, maxUses: 1, used, off: used >= 1, createdAt: t - ago * DAY, products: [...PRO, 'Sayd Founding Member'] })
  samples = [
    creator('c1', 'Tolu Builds', 14, 6_310, 3_870, 9),
    creator('c2', 'Design with Ada', 6, 2_160, 0, 4),
    creator('c3', 'Mac Power Hour', 0, 0, 0, 1),
    student('s1', 'STUDENT8K2Q', 1, 6),
    student('s2', 'STUDENTX7MR', 0, 2),
    student('s3', 'STUDENTP4TD', 1, 12),
    test('t1', 'TESTQ9W2ZK', 1, 0),
    test('t2', 'TESTH3VB7N', 0, 0),
    made({ id: 'd1', kind: 'custom', code: 'LAUNCH50', name: '50% off, 3 months', percent: 50, duration: 'repeating', months: 3, maxUses: 100, perPerson: 1, used: 37, createdAt: t - 3 * DAY, note: 'Launch week' }),
    made({ id: 'd2', kind: 'custom', code: 'TEAMTEST', name: '100% off, first payment', percent: 100, maxUses: 10, perPerson: 1, used: 4, createdAt: t - 1 * DAY, products: [...PRO, 'Sayd Founding Member', 'Sayd Pro 3-Month Pass'], note: 'Tests for the team' }),
  ]
  return samples
}

function sampleGifts(): GiftRow[] {
  const t = nowSec()
  const g = (id: string, months: number, toName: string, fromName: string, status: GiftRow['status'], delivery: GiftRow['delivery'], paidAgo: number, extra: Partial<GiftRow> = {}): GiftRow => ({
    id, months, delivery, toName, fromName, status, cents: months === 12 ? 5400 : 1800, sendAt: t - paidAgo * DAY, paidAt: t - paidAgo * DAY,
    openedAt: null, openedBy: null, refundedAt: null, ...extra,
  })
  return [
    g('g1', 12, 'Ada Obi', 'Tunde', 'paid', 'email', 1, { sendAt: t + 46 * DAY }),
    g('g2', 3, 'Kemi', 'Tolu', 'opened', 'email', 3, { openedAt: t - 2 * DAY, openedBy: 'u_sample_1' }),
    g('g3', 3, 'Chidi', 'Ngozi Eze', 'sent', 'me', 5),
    g('g4', 12, 'Mum', 'Sam', 'opened', 'email', 12, { openedAt: t - 11 * DAY, openedBy: 'u_sample_2' }),
    g('g5', 3, 'Femi', 'Bola', 'refunded', 'email', 20, { refundedAt: t - 18 * DAY }),
  ]
}

/** Paid gifts, newest first. The receiver's email and the message are never sent to the dashboard. */
async function readGifts(c: Context<App>): Promise<GiftRow[]> {
  const rows = await c.env.DB.prepare(
    `SELECT id, months, delivery, to_name, from_name, status, cents, send_at, paid_at, opened_at, opened_by, refunded_at
     FROM gifts WHERE status != 'pending' ORDER BY paid_at DESC LIMIT 200`
  ).all<Record<string, any>>().catch(() => null)
  return (rows?.results ?? []).map((r) => ({
    id: r.id, months: r.months, delivery: r.delivery, toName: r.to_name, fromName: r.from_name, status: r.status, cents: r.cents,
    sendAt: r.send_at, paidAt: r.paid_at, openedAt: r.opened_at, openedBy: r.opened_by, refundedAt: r.refunded_at,
  }))
}

// MARK: Free Pro codes (9 Nov 2026), kept by Sayd's server, not Polar

let sampleFree: ProCodeRow[] | null = null
function sampleProCodes(): ProCodeRow[] {
  if (sampleFree) return sampleFree
  const t = nowSec()
  const who = (i: number, ago: number) => ({ userId: `u_sample_${i}`, name: ['Ada Obi', 'Kemi Ade', 'Chidi Nwosu', 'Tolu Bello', 'Femi Okoro'][i % 5], email: null, at: t - ago * DAY })
  sampleFree = [
    { id: 'p1', code: 'SAYDTRIAL', months: 1, maxUses: null, used: 23, endsAt: t + 30 * DAY, note: 'Trial for the newsletter', createdAt: t - 5 * DAY, off: false, uses: [who(0, 0), who(1, 1), who(2, 2)] },
    { id: 'p2', code: 'CAMPUS', months: 3, maxUses: 50, used: 12, endsAt: null, note: 'University tech club', createdAt: t - 9 * DAY, off: false, uses: [who(3, 3), who(4, 6)] },
    { id: 'p3', code: 'DIDI', months: 12, maxUses: 1, used: 1, endsAt: null, note: null, createdAt: t - 12 * DAY, off: true, uses: [who(1, 11)] },
  ]
  return sampleFree
}

export async function getCodes(c: Context<App>): Promise<Codes> {
  const canEdit = c.get('me').role === 'owner'
  if (sample(c)) return { codes: sampleCodes(), proCodes: sampleProCodes(), gifts: sampleGifts(), canEdit }
  const gifts = await readGifts(c)
  if (!c.env.ADMIN_RPC) return { codes: [], proCodes: [], gifts, canEdit, error: "The dashboard can't reach Sayd's server right now." }
  const [r, p] = await Promise.all([
    c.env.ADMIN_RPC.codes().catch(() => ({ error: "Sayd's server didn't answer." })),
    (c.env.ADMIN_RPC.proCodes?.() ?? Promise.reject()).catch(() => null),
  ])
  const proCodes = p?.codes ?? []
  const proError = p ? undefined : "Free Pro codes need the latest server. Push the app branch so it deploys."
  if ('error' in r) return { codes: [], proCodes, gifts, canEdit, error: r.error, proError }
  return { codes: r.codes, proCodes, gifts, canEdit, proError }
}

const audit = (c: Context<App>, action: string, target: string, detail: Record<string, unknown>) =>
  c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(c.get('me').email, action, target, JSON.stringify(detail), nowSec())
    .run()

export async function addCode(c: Context<App>) {
  const b = await c.req.json<NewCode>().catch(() => null)
  if (!b || !['student', 'creator', 'test', 'custom'].includes(b.kind)) return c.json({ error: 'bad_request', message: 'Pick student, creator, test or a discount code.' }, 400)
  const input: NewCode = { kind: b.kind, name: b.name?.trim() || undefined, code: b.code?.trim() || undefined, endsAt: b.endsAt ?? null }
  if (b.kind === 'custom') Object.assign(input, { percent: b.percent, plans: b.plans, duration: b.duration, months: b.months ?? null, maxUses: b.maxUses ?? null })
  let row: CodeRow
  if (sample(c)) {
    if (b.kind === 'creator' && !input.name) return c.json({ error: 'refused', message: "Write the creator's name." }, 409)
    if (b.kind === 'custom') {
      const code = (input.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
      if (code.length < 3) return c.json({ error: 'refused', message: 'Type the code: letters and numbers, 3 to 40 of them.' }, 409)
      if (!input.plans?.length) return c.json({ error: 'refused', message: 'Pick at least one plan the code works on.' }, 409)
      if (sampleCodes().some((r) => r.code === code)) return c.json({ error: 'refused', message: `Polar refused the code ${code}. It may already exist; try another.` }, 409)
      const names: Record<CodePlan, string> = { monthly: 'Sayd Pro Monthly', yearly: 'Sayd Pro Yearly', founder: 'Sayd Founding Member', pass3: 'Sayd Pro 3-Month Pass', pass12: 'Sayd Pro 12-Month Pass' }
      const lasts = input.duration === 'forever' ? 'every payment' : input.duration === 'repeating' ? `${input.months} months` : 'first payment'
      row = made({ id: `n${Date.now()}`, kind: 'custom', code, name: `${input.percent}% off, ${lasts}`, percent: input.percent ?? 0, duration: input.duration ?? 'once',
        months: input.duration === 'repeating' ? input.months ?? null : null, maxUses: input.maxUses ?? null, perPerson: 1, endsAt: input.endsAt ?? null,
        products: input.plans.map((p) => names[p]), note: input.name ?? null })
      sampleCodes().unshift(row)
      await audit(c, 'code.created', code, { kind: 'custom' })
      return c.json(row)
    }
    const rnd = () => Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[01OIL]/g, 'K')
    const code = (input.code ?? (b.kind === 'creator' ? input.name!.replace(/[^A-Za-z0-9]/g, '') : b.kind === 'student' ? `STUDENT${rnd().slice(0, 4)}` : `TEST${rnd()}`)).toUpperCase()
    if (sampleCodes().some((r) => r.code === code)) return c.json({ error: 'refused', message: `Polar refused the code ${code}. It may already exist; try another.` }, 409)
    row = made({
      id: `n${Date.now()}`, kind: b.kind, code, endsAt: input.endsAt ?? null,
      ...(b.kind === 'creator' ? { name: 'Creator code: 20% off Pro', creator: input.name!, percent: 20, perPerson: 1, commissionPct: 20, sales: { thisMonth: 0, lastMonth: 0, total: 0, orders: 0 } }
        : b.kind === 'student' ? { name: 'Student: 30% off Pro for a year', percent: 30, duration: 'repeating', months: 12, maxUses: 1 }
        : { name: 'Test: 100% off', percent: 100, maxUses: 1, products: [...PRO, 'Sayd Founding Member'] }),
    })
    sampleCodes().unshift(row)
  } else {
    if (!c.env.ADMIN_RPC) return c.json({ error: 'unavailable', message: "The dashboard can't reach Sayd's server right now." }, 503)
    const r = await c.env.ADMIN_RPC.createCode(input, c.get('me').email)
    if ('error' in r) return c.json({ error: 'refused', message: r.error }, 409)
    row = r.code
  }
  await audit(c, 'code.created', row.code ?? row.id, { kind: row.kind, creator: row.creator })
  return c.json(row)
}

export async function turnOffCode(c: Context<App>) {
  const id = c.req.param('id') ?? ''
  if (sample(c)) {
    const row = sampleCodes().find((r) => r.id === id)
    if (!row) return c.json({ error: 'not_found', message: "That code isn't there any more." }, 404)
    row.endsAt = nowSec()
    row.off = true
    await audit(c, 'code.ended', row.code ?? id, { kind: row.kind })
    return c.json({ ok: true })
  }
  if (!c.env.ADMIN_RPC) return c.json({ error: 'unavailable', message: "The dashboard can't reach Sayd's server right now." }, 503)
  const r = await c.env.ADMIN_RPC.endCode(id)
  if ('error' in r) return c.json({ error: 'refused', message: r.error }, 409)
  await audit(c, 'code.ended', id, {})
  return c.json({ ok: true })
}

export async function addProCode(c: Context<App>) {
  const b = await c.req.json<NewProCode>().catch(() => null)
  if (!b) return c.json({ error: 'bad_request', message: 'Fill in the code.' }, 400)
  const input: NewProCode = { code: String(b.code ?? ''), months: Number(b.months), maxUses: b.maxUses ?? null, endsAt: b.endsAt ?? null, note: b.note?.trim() || undefined }
  let row: ProCodeRow
  if (sample(c)) {
    const code = input.code.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (code.length < 3) return c.json({ error: 'refused', message: 'Codes can only use letters and numbers, 3 to 40 of them.' }, 409)
    if (code.startsWith('GIFT')) return c.json({ error: 'refused', message: "Codes can't start with GIFT. Those are kept for gifts." }, 409)
    if (sampleProCodes().some((r) => r.code === code)) return c.json({ error: 'refused', message: `${code} is already a code. Pick another.` }, 409)
    row = { id: `p${Date.now()}`, code, months: input.months, maxUses: input.maxUses ?? null, used: 0, endsAt: input.endsAt ?? null, note: input.note ?? null, createdAt: nowSec(), off: false, uses: [] }
    sampleProCodes().unshift(row)
  } else {
    if (!c.env.ADMIN_RPC?.createProCode) return c.json({ error: 'unavailable', message: 'Free Pro codes need the latest server. Push the app branch so it deploys.' }, 503)
    const r = await c.env.ADMIN_RPC.createProCode(input, c.get('me').email)
    if ('error' in r) return c.json({ error: 'refused', message: r.error }, 409)
    row = r.code
  }
  await audit(c, 'procode.created', row.code, { months: row.months, maxUses: row.maxUses })
  return c.json(row)
}

export async function turnOffProCode(c: Context<App>) {
  const id = c.req.param('id') ?? ''
  if (sample(c)) {
    const row = sampleProCodes().find((r) => r.id === id)
    if (!row) return c.json({ error: 'not_found', message: "That code isn't there any more." }, 404)
    row.off = true
  } else {
    if (!c.env.ADMIN_RPC?.endProCode) return c.json({ error: 'unavailable', message: "The dashboard can't reach Sayd's server right now." }, 503)
    const r = await c.env.ADMIN_RPC.endProCode(id)
    if ('error' in r) return c.json({ error: 'refused', message: r.error }, 409)
  }
  await audit(c, 'procode.ended', id, {})
  return c.json({ ok: true })
}
