// Money worked out from what each person actually pays (users.price_cents, kept from Polar's events),
// so a price change never rewrites what earlier buyers pay. People from before Sayd kept it paid the launch prices.

export const MRR_SQL = `SELECT coalesce(round(sum(CASE WHEN billing = 'yearly' THEN coalesce(price_cents, 5400) / 12.0
  ELSE coalesce(price_cents, 600) END)), 0) mrr FROM users WHERE plan = 'pro'`
export const FOUNDERS_SQL = `SELECT coalesce(sum(coalesce(price_cents, 7900)), 0) cents FROM users WHERE plan = 'founder'`

export async function revenue(db: D1Database): Promise<{ mrrCents: number; foundersCents: number }> {
  const col = await priceCol(db)
  const q = (sql: string) => sql.replaceAll('price_cents', col)
  const [m, f] = await Promise.all([db.prepare(q(MRR_SQL)).first<{ mrr: number }>(), db.prepare(q(FOUNDERS_SQL)).first<{ cents: number }>()])
  return { mrrCents: m?.mrr ?? 0, foundersCents: f?.cents ?? 0 }
}

/**
 * "price_cents" when the database has the column, otherwise "NULL", so the dashboard keeps working
 * for the few minutes after a deploy before the backend's migration 0008 has run.
 */
let hasCol: boolean | undefined
export async function priceCol(db: D1Database, table = ''): Promise<string> {
  if (hasCol === undefined) hasCol = await db.prepare('SELECT price_cents FROM users LIMIT 0').run().then(() => true, () => false)
  if (!hasCol) hasCol = undefined // check again next time
  return hasCol ? `${table}price_cents` : 'NULL'
}
