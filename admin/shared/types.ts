// Shapes the admin API returns. Shared by the Worker (worker/) and the web app (src/),
// and later by a mobile app.

export type Plan = 'free' | 'pro' | 'founder'

// Prices in cents. Keep in step with Sayd/Pricing.swift, web/src/data/pricing.ts,
// backend/src/emails.ts and the Polar products.
export const PRICES = { proMonthly: 600, proYearly: 5400, founder: 7900 }
export const FOUNDING_PLACES = 500
export const FREE_WEEKLY_WORDS = 4000

export type ServiceStatus = 'up' | 'slow' | 'down' | 'unchecked'
export type Service = { name: string; status: ServiceStatus; ms: number | null; note?: string }

export type Overview = {
  admin: { name: string; email: string }
  users: { total: number; joinedToday: number; joinedSameDayLastWeek: number; joinedByDay: number[] }
  money: { mrrCents: number; pro: number; proMonthly: number; proYearly: number; cancelling: number }
  founders: { taken: number; places: number; revenueCents: number }
  limit: { hit: number; free: number } // Free users at the weekly limit
  active: { week: number; lastSeenByDay: number[] } // lastSeenByDay: Monday .. today
  cloudWords: { week: number }
  capacity: null // filled once the backend saves Groq's rate limit headers
  services: Service[]
}

export type UserRow = {
  id: string
  name: string
  email: string
  method: 'google' | 'email' | string
  plan: Plan
  billing: 'monthly' | 'yearly' | null
  founderSeat: number | null
  createdAt: number
  renewsAt: number | null
  endsAt: number | null
  words: number
  lastSeen: number | null
}

export type UserFilter = 'all' | 'free' | 'pro' | 'founder' | 'limit' | 'week'
export type UsersPage = {
  rows: UserRow[]
  total: number // rows matching the filter and search
  counts: Record<UserFilter, number>
}

export type UserDetail = UserRow & {
  welcomedAt: number | null
  sessions: { createdAt: number; lastUsedAt: number; expiresAt: number }[]
  weeks: { week: string; words: number }[] // oldest first, 12 weeks
}
