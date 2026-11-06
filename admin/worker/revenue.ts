// Money worked out from what each person actually pays (users.price_cents, kept from Polar's events),
// so a price change never rewrites what earlier buyers pay. People from before Sayd kept it paid the launch prices.

// Paying = not a test account, and for Pro a Polar subscription on record (Pro given by hand brings in nothing).
export const MRR_SQL = `SELECT coalesce(round(sum(CASE WHEN billing = 'yearly' THEN coalesce(price_cents, 5400) / 12.0
  ELSE coalesce(price_cents, 600) END)), 0) mrr FROM users WHERE plan = 'pro' AND is_test = 0 AND subscription_id IS NOT NULL`
export const FOUNDERS_SQL = `SELECT coalesce(sum(coalesce(price_cents, 7900)), 0) cents FROM users WHERE plan = 'founder' AND is_test = 0
  AND (founder_order_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM settings WHERE key = 'founder_orders_checked_at'))`

export async function revenue(db: D1Database): Promise<{ mrrCents: number; foundersCents: number }> {
  const [col, test] = await Promise.all([priceCol(db), testCol(db)])
  const q = (sql: string) => {
    let out = sql.replaceAll('price_cents', col).replaceAll('is_test', test)
    if (test === '0') out = out.replace(/AND \(founder_order_id IS NOT NULL OR NOT EXISTS \(SELECT 1 FROM settings WHERE key = 'founder_orders_checked_at'\)\)/g, '')
    return out
  }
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

/** "is_test" when the database has the column (backend migration 0010), otherwise "0". */
let hasTest: boolean | undefined
export async function testCol(db: D1Database, table = ''): Promise<string> {
  if (hasTest === undefined) hasTest = await db.prepare('SELECT is_test FROM users LIMIT 0').run().then(() => true, () => false)
  if (!hasTest) hasTest = undefined
  return hasTest ? `${table}is_test` : '0'
}

/** "suspended_at", "comped", "comp_until" when the database has them (backend migration 0011), otherwise NULL and 0. */
let hasPhase2: boolean | undefined
export async function phase2Cols(db: D1Database, table = ''): Promise<{ suspended: string; comped: string; compUntil: string }> {
  if (hasPhase2 === undefined) hasPhase2 = await db.prepare('SELECT suspended_at, comped, comp_until FROM users LIMIT 0').run().then(() => true, () => false)
  if (!hasPhase2) {
    hasPhase2 = undefined
    return { suspended: 'NULL', comped: '0', compUntil: 'NULL' }
  }
  return { suspended: `${table}suspended_at`, comped: `${table}comped`, compUntil: `${table}comp_until` }
}

/** SQL for "this person pays": not a test account, and Pro only with a Polar subscription. `t` is the table prefix. */
export const payingSql = (test: string, t = '') =>
  test === '0'
    ? `(${t}plan <> 'pro' OR ${t}subscription_id IS NOT NULL)`
    : `(${test} = 0 AND (${t}plan <> 'pro' OR ${t}subscription_id IS NOT NULL) AND (${t}plan <> 'founder' OR ${FOUNDER_PAID(t)}))`

/** A founder paid: a Polar order is on record, or Polar hasn't been checked yet (backend src/founders.ts). */
export const FOUNDER_PAID = (t = '') => `(${t}founder_order_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM settings WHERE key = 'founder_orders_checked_at'))`
