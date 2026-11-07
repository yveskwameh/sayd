import type { Context } from 'hono'
import type { App } from './env'
import { isLocal } from './auth'
import { payingSql, testCol } from './revenue'
import { nowSec } from './time'
import { LAUNCH_PRICES, type PlacesChangeResult, type PriceChangeResult, type PriceKey, type Pricing } from '../shared/types'
import { foundingPlaces } from './places'

// Pricing screen. Reading comes straight from D1; a change goes through the backend's AdminRPC.setPrice,
// because only the backend holds the Polar key. The backend then emails people already paying and moves
// them after 30 days (a rise) or from their next renewal (a drop).

const KEYS: PriceKey[] = ['pro_monthly', 'pro_yearly', 'founder']
const NOTICE_DAYS = 30
const DAY = 86_400
const sample = (c: Context<App>) => isLocal(c) && c.env.DEV_SAMPLE_SERVICES === '1'

export async function getPricing(c: Context<App>): Promise<Pricing> {
  const db = c.env.DB
  const prices: Record<PriceKey, number> = { pro_monthly: LAUNCH_PRICES.proMonthly, pro_yearly: LAUNCH_PRICES.proYearly, founder: LAUNCH_PRICES.founder }
  const updated: Pricing['updated'] = {}
  // Before the backend's migration 0008 has run, the table isn't there yet: show the launch prices.
  const rows = await db
    .prepare('SELECT key, cents, updated_at, updated_by FROM prices')
    .all<{ key: PriceKey; cents: number; updated_at: number; updated_by: string | null }>()
    .catch(() => null)
  for (const r of rows?.results ?? []) {
    if (!KEYS.includes(r.key)) continue
    prices[r.key] = r.cents
    updated[r.key] = { at: r.updated_at || null, by: r.updated_by }
  }
  const paying = payingSql(await testCol(db))
  const [payers, pending, history] = await Promise.all([
    db
      .prepare(
        `SELECT sum(plan = 'pro' AND coalesce(billing, 'monthly') <> 'yearly' AND ${paying} AND ends_at IS NULL) m,
          sum(plan = 'pro' AND billing = 'yearly' AND ${paying} AND ends_at IS NULL) y, sum(plan = 'founder' AND ${paying}) f FROM users`,
      )
      .first<{ m: number | null; y: number | null; f: number | null }>(),
    db
      .prepare('SELECT key, to_cents, min(due_at) due_at, count(*) n FROM price_moves WHERE done_at IS NULL GROUP BY key, to_cents ORDER BY due_at')
      .all<{ key: PriceKey; to_cents: number; due_at: number; n: number }>()
      .catch(() => null),
    db
      .prepare('SELECT id, key, from_cents, to_cents, by, created_at, subscribers, moves_at FROM price_changes ORDER BY created_at DESC LIMIT 20')
      .all<{ id: number; key: PriceKey; from_cents: number; to_cents: number; by: string | null; created_at: number; subscribers: number; moves_at: number | null }>()
      .catch(() => null),
  ])
  return {
    prices,
    payers: { pro_monthly: payers?.m ?? 0, pro_yearly: payers?.y ?? 0 },
    founders: payers?.f ?? 0,
    updated,
    pending: (pending?.results ?? []).map((p) => ({ key: p.key, toCents: p.to_cents, dueAt: p.due_at, people: p.n })),
    history: (history?.results ?? []).map((h) => ({
      id: h.id, key: h.key, fromCents: h.from_cents, toCents: h.to_cents, by: h.by, at: h.created_at, subscribers: h.subscribers, movesAt: h.moves_at,
    })),
    canEdit: c.get('me').role === 'owner',
    noticeDays: NOTICE_DAYS,
    webHook: await db
      .prepare("SELECT value FROM settings WHERE key = 'web_deploy_hook'")
      .first<{ value: string }>()
      .then((r) => ({ set: !!r, ending: r ? r.value.slice(-4) : null }), () => ({ set: false, ending: null })),
    places: await foundingPlaces(db),
    placesUpdated: await db
      .prepare("SELECT updated_at, updated_by FROM settings WHERE key = 'founding_places'")
      .first<{ updated_at: number; updated_by: string | null }>()
      .then((r) => (r ? { at: r.updated_at, by: r.updated_by } : null), () => null),
  }
}

/**
 * Owners change how many founding places there are (Yves, 7 Nov 2026). The backend checks it (never below the places
 * taken) and rebuilds the website; the apps, the sold-out check and the founder email read it from the server.
 */
export async function changePlaces(c: Context<App>) {
  const body = await c.req.json<{ places?: number }>().catch(() => ({}) as { places?: number })
  const places = Number(body.places)
  if (!Number.isInteger(places) || places < 1 || places > 10_000) return c.json({ error: 'bad_request', message: 'Use a whole number between 1 and 10,000.' }, 400)
  const me = c.get('me')

  let result: PlacesChangeResult | { error: string }
  if (sample(c)) {
    result = await samplePlaces(c, places, me.email)
  } else if (c.env.ADMIN_RPC?.setFoundingPlaces) {
    result = await c.env.ADMIN_RPC.setFoundingPlaces(places, me.email)
  } else {
    return c.json({ error: 'not_set_up', message: isLocal(c) ? 'Founding places change only on the live dashboard.' : 'The backend link (ADMIN_RPC) is missing, or the backend is older than the dashboard. Push app so both deploy.' }, 503)
  }
  if ('error' in result) return c.json({ error: 'refused', message: result.error }, 409)
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(me.email, 'founding.places', 'founder', JSON.stringify({ from: result.fromPlaces, to: result.places, taken: result.taken }), nowSec())
    .run()
  return c.json(result)
}

/** Localhost screenshots only: saves the setting the way the backend would. */
async function samplePlaces(c: Context<App>, places: number, by: string): Promise<PlacesChangeResult | { error: string }> {
  const p = await getPricing(c)
  if (places < p.founders) return { error: `${p.founders} places are already taken, so there must be at least ${p.founders}.` }
  if (places === p.places) return { error: `There are already ${p.places} places.` }
  await c.env.DB.prepare(
    "INSERT INTO settings (key, value, updated_at, updated_by) VALUES ('founding_places', ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
  )
    .bind(String(places), nowSec(), by)
    .run()
  return { fromPlaces: p.places, places, taken: p.founders, websiteRebuilding: true }
}

export async function changePrice(c: Context<App>) {
  const body = await c.req.json<{ key?: string; cents?: number }>().catch(() => ({}) as { key?: string; cents?: number })
  const key = body.key as PriceKey
  const cents = Number(body.cents)
  if (!KEYS.includes(key)) return c.json({ error: 'bad_request', message: 'Pick a price to change.' }, 400)
  if (!Number.isInteger(cents) || cents < 100 || cents > 100_000) return c.json({ error: 'bad_request', message: 'Use an amount between $1 and $1,000.' }, 400)
  const me = c.get('me')

  let result: PriceChangeResult | { error: string }
  if (sample(c)) {
    result = await sampleChange(c, key, cents, me.email)
  } else if (c.env.ADMIN_RPC) {
    result = await c.env.ADMIN_RPC.setPrice(key, cents, me.email)
  } else {
    return c.json({ error: 'not_set_up', message: isLocal(c) ? 'Prices change only on the live dashboard.' : 'The backend link (ADMIN_RPC) is missing.' }, 503)
  }
  if ('error' in result) return c.json({ error: 'refused', message: result.error }, 409)
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(me.email, 'price.changed', key, JSON.stringify({ from: result.fromCents, to: result.toCents, subscribers: result.subscribers }), nowSec())
    .run()
  return c.json(result)
}

/** Localhost screenshots only: changes the local prices table the way the backend would, without Polar or emails. */
async function sampleChange(c: Context<App>, key: PriceKey, cents: number, by: string): Promise<PriceChangeResult | { error: string }> {
  const p = await getPricing(c)
  const from = p.prices[key]
  if (from === cents) return { error: "That's already the price." }
  const t = nowSec()
  const subscribers = key === 'founder' ? 0 : p.payers[key]
  const movesAt = key === 'founder' ? null : t + (cents > from ? NOTICE_DAYS * DAY : 0)
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE prices SET cents = ?, updated_at = ?, updated_by = ? WHERE key = ?').bind(cents, t, by, key),
    c.env.DB.prepare('INSERT INTO price_changes (key, from_cents, to_cents, by, created_at, subscribers, moves_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(
      key, from, cents, by, t, subscribers, movesAt,
    ),
  ])
  return { key, fromCents: from, toCents: cents, subscribers, movesAt, websiteRebuilding: true }
}

