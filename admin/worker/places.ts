import { FOUNDING_PLACES } from '../shared/types'

/** How many founding places there are: the founding_places setting, or 500 until an owner changes it. */
export async function foundingPlaces(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'founding_places'").first<{ value: string }>().catch(() => null)
  const n = Number(row?.value)
  return Number.isInteger(n) && n > 0 ? n : FOUNDING_PLACES
}
