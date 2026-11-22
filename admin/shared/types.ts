// Shapes the admin API returns. Shared by the Worker (worker/) and the web app (src/),
// and later by a mobile app.

export type Plan = 'free' | 'pro' | 'founder'

// The launch prices in cents. Today's prices live in the database (Pricing screen); these are only what
// people paid before Sayd kept each person's price (users.price_cents).
export const LAUNCH_PRICES = { proMonthly: 600, proYearly: 5400, founder: 7900 }
/** The launch number of founding places. The live number is the founding_places setting (Finance, Pricing). */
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
  billing: 'monthly' | 'yearly' | 'pass' | null // 'pass': Pro paid once, until endsAt
  founderSeat: number | null
  createdAt: number
  renewsAt: number | null
  endsAt: number | null
  words: number
  lastSeen: number | null
  priceCents: number | null // Pro: what they pay each period; founders: what they paid
  isTest: boolean // a test account: no income, not counted as paying
  paying: boolean // not a test account, and for Pro a Polar subscription on record
  suspended: boolean // cloud paused from the dashboard
  comped: boolean // Pro given for free from the dashboard (never income)
  compUntil: number | null // when that free Pro ends (null with comped = for good)
  deleted?: DeletedInfo // only for deleted accounts (the Deleted filter and their page)
}

export type UserFilter = 'all' | 'free' | 'pro' | 'founder' | 'limit' | 'week' | 'test' | 'deleted'
export type UsersPage = {
  rows: UserRow[]
  total: number // rows matching the filter and search
  counts: Record<UserFilter, number>
}

// A person's cost this month, on their user page (Money access only). Dollars for AI, cents for the rest.
export type PersonCost = {
  month: string
  aiCost: number
  requests: number
  audioSeconds: number
  tokens: number
  models: { label: string; kind: string; requests: number; cost: number }[]
  paysCents: number
  feeCents: number
  profitCents: number
  lastMonthAiCost: number
}

/** A deleted account, kept 30 days so it can be restored (7 Nov 2026). */
export type DeletedInfo = {
  at: number
  eraseAt: number
  by: 'self' | string // 'self' in the app, or the admin's email
  reason: string | null // self: too_expensive, not_accurate, not_using, switching, privacy, other
  note: string | null // self: their own words; admin: the reason typed in the dashboard
  wordsTotal: number
}
export const DELETE_REASONS: Record<string, string> = {
  too_expensive: 'Too expensive',
  not_accurate: 'Not accurate enough',
  not_using: "Didn't use it enough",
  switching: 'Switching to another app',
  privacy: 'Privacy worries',
  other: 'Something else',
}

export type UserDetail = UserRow & {
  cost?: PersonCost
  welcomedAt: number | null
  appVersion: string | null // from the most recently used sign-in
  sessions: { createdAt: number; lastUsedAt: number; expiresAt: number; appVersion: string | null; device: string | null }[]
  weeks: { week: string; words: number }[] // oldest first, 12 weeks
  suspendedAt: number | null
  history: UserEvent[] // what the team did to this account, newest first
  // How they signed up (from 20 Nov 2026; older accounts: null, "Not recorded")
  signup: { platform: Platform; device: string | null; version: string | null } | null
  platforms: UserPlatform[] // where they use Sayd, most recent first
  store: 'play' | 'polar' | null // where they pay, for the Billing card
  feedback: FeedbackItem[] // newest first, 50 at most
  note: { body: string; updatedAt: number; updatedBy: string } | null
}

export type Platform = 'mac' | 'windows' | 'android' | 'ios'
export const PLATFORM_NAME: Record<Platform, string> = { mac: 'Mac', windows: 'Windows', android: 'Android', ios: 'iPhone' }
export type UserPlatform = { platform: Platform; appVersion: string | null; device: string | null; firstSeen: number; lastSeen: number }

/** One order from a store, in the shape the backend's storebilling.ts returns. Amounts in the main unit (8970, 6.00). */
export type StoreOrder = {
  store: 'play' | 'app_store' | 'polar'
  id: string
  at: number | null
  what: string
  status: 'paid' | 'refunded' | 'partly_refunded' | 'pending' | 'canceled'
  currency: string
  total: number
  tax: number | null
  fee: number | null
  net: number | null
  refunded: number | null
  country: string | null
  test: boolean
  renewal: boolean
  link: string | null
}
export type UserOrders = { orders: StoreOrder[]; problems: string[] }

// MARK: Feedback (from the apps, 20 Nov 2026)

export type FeedbackAnswer = 'great' | 'okay' | 'bad' | 'up' | 'down'
export const FEEDBACK_REASONS: Record<string, string> = {
  words: 'Words came out wrong',
  slow: 'Too slow',
  tab: 'The talk tab',
  key: 'The talk key',
  pidgin: 'Pidgin',
  price: 'Price of Pro',
  other: 'Something else',
}
export const FEEDBACK_SOURCE: Record<string, string> = {
  week: 'Week question',
  thumbs: 'Thumbs',
  sheet: 'Feedback',
  failed: 'After a failed dictation',
  pro: 'Pro screen',
  settings: 'Settings',
}
export type FeedbackItem = {
  id: string
  userId: string
  name: string | null
  email: string | null
  createdAt: number
  source: string
  answer: FeedbackAnswer | null
  reasons: string[]
  message: string
  platform: Platform | null
  appVersion: string | null
  device: string | null
  style: string | null
  app: string | null
  lastError: string | null
  reviewed: boolean
  status: 'open' | 'done'
  doneAt: number | null
  doneBy: string | null
}
export type FeedbackRange = '8w' | '30d' | 'all'
export type FeedbackPage = {
  range: FeedbackRange
  platform: Platform | 'all'
  totals: {
    greatThisWeek: number | null // share of week answers that were Great this week, 0 to 100
    greatChange: number | null // points against last week
    thumbsUp: number | null // share of thumbs that were up, 0 to 100
    thumbsAsked: number
    sentToReview: number // Great answers that opened Google's review card
    open: number
    openOld: number // open for more than 2 days
  }
  weeks: { week: string; great: number; okay: number; bad: number }[] // oldest first
  reasons: { key: string; label: string; count: number; share: number }[]
  items: FeedbackItem[]
  total: number
}

/** One entry of a person's history from the audit log: who did what, and why. */
export type UserEvent = { action: string; actor: string; reason: string | null; detail: Record<string, unknown>; createdAt: number }

/** Actions on an account (owners only). Each needs a reason, which goes into the audit log. */
export type UserActionRequest =
  | { action: 'comp'; until: number | null; reason: string }
  | { action: 'uncomp'; reason: string }
  | { action: 'words'; words: number; reason: string }
  | { action: 'edit'; name?: string; email?: string; reason: string }
  | { action: 'signout'; reason: string }
  | { action: 'suspend'; reason: string }
  | { action: 'unsuspend'; reason: string }
  | { action: 'delete'; reason: string; confirm: string }
  | { action: 'restore'; reason: string }
  | { action: 'billing_cancel'; reason: string }
  | { action: 'billing_refund'; reason: string }
  | { action: 'billing_extend'; days: number; reason: string }

// MARK: Alerts (email and phone push)

export const ALERT_KINDS = ['capacity', 'errors', 'health', 'webhook', 'bounces', 'refunds', 'signin', 'digest'] as const
export type AlertKind = (typeof ALERT_KINDS)[number]
export const ALERT_INFO: Record<AlertKind, { name: string; when: string }> = {
  capacity: { name: 'AI capacity running low', when: "A free daily AI limit (Groq or Workers AI) passes 80%, and again at 100%." },
  errors: { name: 'Backend errors', when: 'More than 2% of cloud requests fail in 15 minutes.' },
  health: { name: 'Server down', when: "The server doesn't answer 3 checks in a row (one every 5 minutes), and when it's back." },
  webhook: { name: 'Payment webhook failing', when: 'A Polar webhook fails its signature check or errors, so someone may have paid without getting Pro.' },
  bounces: { name: 'Sign-in emails bouncing', when: 'More than 5% of sign-in code emails bounce in an hour.' },
  refunds: { name: 'Refunds', when: 'Any refund, with the amount and the product.' },
  signin: { name: 'Dashboard sign-ins', when: 'Every time someone finishes signing in to this dashboard, with who, how, the browser and the country.' },
  digest: { name: 'Daily digest', when: 'Every morning: sign-ups, new Pro and founders, MRR, cancellations and the busiest AI limit yesterday.' },
}

export type AlertDevice = { endpoint: string; label: string | null; createdAt: number; lastOkAt: number | null; mine: boolean }
export type AlertLogEntry = { kind: string; title: string; body: string; emailed: boolean; pushed: number; createdAt: number }

export type Alerts = {
  emailTo: string | null
  vapidPublicKey: string
  on: Record<AlertKind, boolean>
  digestHourUtc: number
  devices: AlertDevice[]
  log: AlertLogEntry[]
  budgetSet: boolean
}

// The dashboard's sections. Owners see all of them; a team member sees only the ones they were given.
export const SECTIONS = ['overview', 'users', 'money', 'usage', 'infrastructure', 'emails', 'founders'] as const
export type Section = (typeof SECTIONS)[number]
// Owners only, never given to a team member (11 Nov 2026): Emails lists every sent email, sign-in codes included.
export const OWNER_ONLY_SECTIONS: readonly Section[] = ['emails']
export const MEMBER_SECTIONS: readonly Section[] = SECTIONS.filter((s) => !OWNER_ONLY_SECTIONS.includes(s))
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
  // The second sign-in step: 'ok' once confirmed with a passkey or backup code, 'needed' until then,
  // 'setup' when this person has no passkey yet and must add one.
  passkey?: 'ok' | 'needed' | 'setup'
  // Which second steps this person has: passkeys, an authenticator app (21 Nov 2026), or both.
  methods?: { passkey: boolean; app: boolean }
}

export type Passkey = { id: string; name: string; createdAt: number; lastUsedAt: number | null }
export type PasskeyList = { passkeys: Passkey[]; backupLeft: number; app: { createdAt: number; lastUsedAt: number | null } | null }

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

// MARK: Money (Polar's numbers through the backend, plans from D1)

export type MoneyPeriod = {
  day: string
  mrr: number // cents
  revenue: number
  netRevenue: number
  orders: number
  newSubscriptions: number
  canceledSubscriptions: number
  activeSubscriptions: number
  oneTime: number
}
export type MoneyOrder = { id: string; createdAt: number; email: string; userId: string | null; product: string; netCents: number; totalCents: number; refundedCents: number; status: string; reason: string }
export type MoneyRefund = { id: string; createdAt: number; amountCents: number; reason: string; status: string; orderId: string }
export type PlanPerson = { id: string; name: string; email: string; billing: 'monthly' | 'yearly' | null; at: number; priceCents: number } // what they pay each period

export type Money = {
  days: number
  plans: { proMonthly: number; proYearly: number; founders: number; free: number; mrrCents: number; foundersCents: number }
  renewals: PlanPerson[] // Pro renewing in the next 30 days, soonest first
  ending: PlanPerson[] // cancelled Pro, with the day it ends
  polar: null | { periods: MoneyPeriod[]; totals: { revenue: number; netRevenue: number; orders: number; newSubscriptions: number; canceledSubscriptions: number }; orders: MoneyOrder[]; refunds: MoneyRefund[] }
  polarError?: string
}

// MARK: Founders

export type Founder = { id: string; seat: number | null; name: string; email: string; joinedAt: number; words: number; lastSeen: number | null; isTest: boolean; noPayment: boolean }
export type Founders = { taken: number; places: number; revenueCents: number | null; founders: Founder[]; checkedAt: number | null; canCheck: boolean }
export type FounderCheck = { orders: number; linked: number; founders: number; withoutOrder: number }

// MARK: Infrastructure

export type ProviderLimit = { provider: string; model: string; limitRequests: number | null; remainingRequests: number | null; resetAt: number | null; limitTokens: number | null; remainingTokens: number | null; updatedAt: number }
export type AiDay = { day: string; requests: number; errors: number; audioSeconds: number; avgMs: number }
export type AiRoute = { provider: string; model: string; kind: string; requests: number; errors: number; avgMs: number; audioSeconds: number }
export type Infrastructure = { services: Service[]; limits: ProviderLimit[]; days: AiDay[]; today: AiRoute[]; week: AiRoute[] }

// MARK: Usage

export type UsageWeek = { week: string; free: number; paid: number; people: number }
export type UsageTop = { id: string | null; name: string; plan: Plan; words: number; aiCost: number | null } // aiCost this week in dollars, Money access only
export type Usage = { weeks: UsageWeek[]; dictationsByDay: { day: string; transcribe: number; chat: number }[]; top: UsageTop[]; freeAtLimit: number; freeUsers: number; app: AppUsage }

/** Anonymous counts from the Mac app (app_events_daily), last 30 finished days. No person or Mac in them. */
export type Count = { key: string; count: number }
export type AppUsage = {
  days: number
  activeByDay: { day: string; macs: number }[] // Macs that used Sayd that day (each counts once a day)
  dictations: { cloud: number; thisMac: number; words: number }
  lengths: Count[] // "1-9", "10-29", "30-99", "100+"
  styles: Count[]
  setup: Count[] // setup steps reached, in order
  features: Count[]
  fallbacks: Count[]
  checkouts: Count[]
  versions: Count[] // Sayd versions, Macs active in the last 7 days
  macos: Count[]
  limitReached: number
}

// MARK: Emails

export type SentEmail = { id: string; to: string; subject: string; createdAt: number; status: string }
export type Emails = { emails: SentEmail[]; hasMore: boolean; error?: string }

// Pricing: one place for every price (owners change it; people with Money can look).
export type PriceKey = 'pro_monthly' | 'pro_yearly' | 'founder'
export const PRICE_NAMES: Record<PriceKey, string> = { pro_monthly: 'Pro monthly', pro_yearly: 'Pro yearly', founder: 'Founding member' }
export type PriceChange = { id: number; key: PriceKey; fromCents: number; toCents: number; by: string | null; at: number; subscribers: number; movesAt: number | null }
export type Pricing = {
  prices: Record<PriceKey, number> // cents
  payers: Record<'pro_monthly' | 'pro_yearly', number> // Pro members who will renew, per billing
  founders: number
  updated: Partial<Record<PriceKey, { at: number | null; by: string | null }>>
  pending: { key: PriceKey; toCents: number; dueAt: number; people: number }[] // moves still to happen
  history: PriceChange[]
  canEdit: boolean // owners only
  noticeDays: number
  webHook: { set: boolean; ending: string | null } // the website's rebuild link, saved in the dashboard
  places: number // founding places, changed by owners on the Founding member card
  placesUpdated: { at: number; by: string | null } | null // null while it is still the launch number
}
export type PlacesChangeResult = { fromPlaces: number; places: number; taken: number; websiteRebuilding: boolean }
export type PriceChangeResult = { key: PriceKey; fromCents: number; toCents: number; subscribers: number; movesAt: number | null; websiteRebuilding: boolean }

// Finance: costs and profit (Yves, 6 Nov 2026). AI costs are in US dollars (they are fractions of a cent per call),
// everything else in cents.
export type FinanceModel = { key: string; label: string; kind: string; requests: number; audioSeconds: number; inputTokens: number; outputTokens: number; listCost: number; actualCost: number; free: string | null }
export type FinancePerson = {
  id: string
  name: string | null // null without Users access
  email: string | null
  plan: Plan
  billing: 'monthly' | 'yearly' | null
  paysCents: number // what they pay per month (yearly / 12; founders 0 after their one payment)
  feeCents: number // Polar's fee on that, per month
  aiCost: number // dollars this month, at list price
  profitCents: number
  requests: number
  audioSeconds: number
  isTest: boolean
  paying: boolean // false for test accounts and Pro without a Polar subscription
}
export type ServiceCost = { id: number; name: string; cents: number; per: 'month' | 'year'; note: string | null }
export type Finance = {
  month: string // "2026-11"
  days: number // days so far this month
  daysInMonth: number
  groqPlan: 'free' | 'developer'
  revenue: { grossCents: number | null; netCents: number | null; feesCents: number | null; refundsCents: number; mrrCents: number; foundersCents: number; source: 'polar' | 'estimate'; note?: string }
  ai: { listCost: number; actualCost: number; models: FinanceModel[]; byDay: { day: string; cost: number }[]; byPlan: { plan: Plan | 'test'; people: number; cost: number }[] }
  services: { items: ServiceCost[]; monthCents: number }
  profit: { soFarCents: number; expectedCents: number; atListPriceCents: number }
  people: { rows: FinancePerson[]; total: number }
  canEdit: boolean
  webHook: { set: boolean; ending: string | null } // the website rebuild link saved in the dashboard
  budget: { cents: number | null; basis: 'paid' | 'actual'; spent: number; projected: number; alerted: number | null } // spent and projected in dollars
}
export type PeopleSort = 'cost' | 'profit'

// Discount codes (Finance > Codes, 7 Nov 2026). Made on Polar through the backend; amounts in cents.
export type CodeKind = 'student' | 'creator' | 'test' | 'custom' | 'other'
export type CodePlan = 'monthly' | 'yearly' | 'founder' | 'pass3' | 'pass12'
export type CodeRow = {
  id: string
  code: string | null
  name: string
  kind: CodeKind
  creator: string | null
  percent: number
  duration: 'once' | 'forever' | 'repeating'
  months: number | null
  maxUses: number | null
  perPerson: number | null
  used: number
  endsAt: number | null
  startsAt: number | null
  createdAt: number
  products: string[]
  note?: string | null // who it's for
  off: boolean // ended or used up
  commissionPct: number | null
  sales: { thisMonth: number; lastMonth: number; total: number; orders: number } | null // creator codes, after discounts and refunds, before tax
}
// Gift passes (9 Nov 2026): bought on getsayd.xyz/gift, opened in Sayd. Read straight from D1 (no Polar call).
export type GiftRow = {
  id: string
  months: number
  delivery: 'email' | 'me'
  toName: string
  fromName: string
  status: 'paid' | 'sent' | 'opened' | 'refunded'
  cents: number | null
  sendAt: number | null
  paidAt: number | null
  openedAt: number | null
  openedBy: string | null
  refundedAt: number | null
}
// Free Pro codes (9 Nov 2026): kept by Sayd's server, entered in the app's "Have a code?" box, once per person.
export type ProCodeRow = {
  id: string
  code: string
  months: number // 1, 3, 6 or 12
  maxUses: number | null // null: no limit
  used: number
  endsAt: number | null
  note: string | null
  createdAt: number
  off: boolean // turned off, past its last day, or used up
  uses: { userId: string; name: string | null; email: string | null; at: number }[]
}
export type NewProCode = { code: string; months: number; maxUses?: number | null; endsAt?: number | null; note?: string }
export type Codes = { codes: CodeRow[]; proCodes: ProCodeRow[]; gifts: GiftRow[]; canEdit: boolean; error?: string; proError?: string }
export type NewCode = {
  kind: 'student' | 'creator' | 'test' | 'custom'
  name?: string
  code?: string
  endsAt?: number | null
  // custom discount codes
  percent?: number
  plans?: CodePlan[]
  duration?: 'once' | 'repeating' | 'forever'
  months?: number | null
  maxUses?: number | null
}
