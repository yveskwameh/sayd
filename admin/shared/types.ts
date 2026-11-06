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

// Groq's free plan for one model today, from the rate limit headers the backend saves.
export type Capacity = {
  model: string
  pct: number // the most used of requests and (for Whisper) audio, 0 to 100
  requestsUsed: number
  requestsLimit: number
  audioSeconds?: number
  audioLimit?: number
  resetAt: number | null // unix seconds
  checkedAt: number
}

export type Overview = {
  users: { total: number; joinedToday: number; joinedSameDayLastWeek: number; joinedByDay: number[] }
  money: { mrrCents: number; pro: number; proMonthly: number; proYearly: number; cancelling: number } | null // null without Money access
  founders: { taken: number; places: number; revenueCents: number | null }
  limit: { hit: number; free: number } // Free users at the weekly limit
  active: { week: number; lastSeenByDay: number[] } // lastSeenByDay: Monday .. today
  cloudWords: { week: number }
  capacity: { whisper: Capacity | null; writing: Capacity | null }
  mrrHistory: { day: string; mrrCents: number }[] // oldest first, up to 30 days, from the daily snapshot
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
  appVersion: string | null // from the most recently used sign-in
  sessions: { createdAt: number; lastUsedAt: number; expiresAt: number; appVersion: string | null; device: string | null }[]
  weeks: { week: string; words: number }[] // oldest first, 12 weeks
}

// The dashboard's sections. Owners see all of them; a team member sees only the ones they were given.
export const SECTIONS = ['overview', 'users', 'money', 'usage', 'infrastructure', 'emails', 'founders'] as const
export type Section = (typeof SECTIONS)[number]
export const SECTION_NAMES: Record<Section, string> = {
  overview: 'Overview',
  users: 'Users',
  money: 'Money',
  usage: 'Usage',
  infrastructure: 'Infrastructure',
  emails: 'Emails',
  founders: 'Founders',
}

export type Me = {
  id?: string // team members only
  email: string
  name: string
  role: 'owner' | 'member'
  access: Section[]
  mustChangePassword: boolean
}

export type Member = {
  id: string
  email: string
  name: string
  access: Section[]
  status: 'owner' | 'invited' | 'active'
  invitedAt: number | null
  inviteExpiresAt: number | null
  lastSignInAt: number | null
}

export type AuditEntry = { actor: string; action: string; target: string | null; createdAt: number }

export type Team = { members: Member[]; log: AuditEntry[] }

// What inviting returns: whether the email went out, and the temporary password only when it didn't,
// so the owner can pass it on another way.
export type InviteResult = { member: Member; emailSent: boolean; temporaryPassword?: string; link: string }
