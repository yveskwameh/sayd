import type { Context } from 'hono'
import type { App } from './env'
import { isLocal } from './auth'
import { nowSec } from './time'
import type { CodeRow, Codes, GiftRow, NewCode } from '../shared/types'

// Finance > Codes. Polar holds the codes; only the backend has the Polar key, so every read and change goes
// through AdminRPC. On localhost with DEV_SAMPLE_SERVICES=1 the screen uses made-up codes kept in memory.

const DAY = 86_400
const sample = (c: Context<App>) => isLocal(c) && c.env.DEV_SAMPLE_SERVICES === '1'
const PRO = ['Sayd Pro Monthly', 'Sayd Pro Yearly']

function made(over: Partial<CodeRow> & Pick<CodeRow, 'id' | 'kind'>): CodeRow {
  const t = nowSec()
  return {
    code: null, name: '', creator: null, percent: 0, duration: 'once', months: null, maxUses: null, perPerson: null, used: 0,
    endsAt: null, startsAt: null, createdAt: t, products: PRO, off: false, commissionPct: null, sales: null, ...over,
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

export async function getCodes(c: Context<App>): Promise<Codes> {
  const canEdit = c.get('me').role === 'owner'
  if (sample(c)) return { codes: sampleCodes(), gifts: sampleGifts(), canEdit }
  const gifts = await readGifts(c)
  if (!c.env.ADMIN_RPC) return { codes: [], gifts, canEdit, error: "The dashboard can't reach Sayd's server right now." }
  const r = await c.env.ADMIN_RPC.codes().catch(() => ({ error: "Sayd's server didn't answer." }))
  if ('error' in r) return { codes: [], gifts, canEdit, error: r.error }
  return { codes: r.codes, gifts, canEdit }
}

const audit = (c: Context<App>, action: string, target: string, detail: Record<string, unknown>) =>
  c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(c.get('me').email, action, target, JSON.stringify(detail), nowSec())
    .run()

export async function addCode(c: Context<App>) {
  const b = await c.req.json<NewCode>().catch(() => null)
  if (!b || !['student', 'creator', 'test'].includes(b.kind)) return c.json({ error: 'bad_request', message: 'Pick student, creator or test.' }, 400)
  const input: NewCode = { kind: b.kind, name: b.name?.trim() || undefined, code: b.code?.trim() || undefined, endsAt: b.endsAt ?? null }
  let row: CodeRow
  if (sample(c)) {
    if (b.kind === 'creator' && !input.name) return c.json({ error: 'refused', message: "Write the creator's name." }, 409)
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
