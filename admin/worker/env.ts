import type { CodeRow, ProCodeRow, NewProCode, FounderCheck, Me, Money, NewCode, PlacesChangeResult, PriceChangeResult, SentEmail } from '../shared/types'

export type Env = {
  DB: D1Database
  ASSETS: Fetcher
  BACKEND?: Fetcher // service binding to sayd-backend (owner sign-in and health check)
  WEB?: Fetcher // service binding to sayd-web
  // service binding to sayd-backend's private AdminRPC entrypoint: invitation emails, Polar and Resend data
  ADMIN_RPC?: {
    sendInvite(i: { to: string; name: string; inviter: string; password: string; link: string; expiresAt: number }): Promise<boolean>
    money(days: number, timezone: string): Promise<(NonNullable<Money['polar']> & { problems?: string[] }) | { error: string }>
    emails(limit: number, after?: string): Promise<{ emails: SentEmail[]; hasMore: boolean }>
    setPrice(key: string, cents: number, by: string): Promise<PriceChangeResult | { error: string }>
    setFoundingPlaces?(places: number, by: string): Promise<PlacesChangeResult | { error: string }>
    syncFounders(): Promise<FounderCheck | { error: string }>
    userAction(id: string, a: Record<string, unknown>): Promise<{ ok: true; email: string; detail: Record<string, unknown> } | { error: string }>
    alertsTo(): Promise<string | null>
    testAlert(what: 'alert' | 'digest'): Promise<boolean>
    healthEmail(down: boolean, detail: string, pushed: number): Promise<boolean>
    codes(): Promise<{ codes: CodeRow[] } | { error: string }>
    createCode(input: NewCode, by: string): Promise<{ code: CodeRow } | { error: string }>
    endCode(id: string): Promise<{ ok: true } | { error: string }>
    proCodes?(): Promise<{ codes: ProCodeRow[] }>
    createProCode?(input: NewProCode, by: string): Promise<{ code: ProCodeRow } | { error: string }>
    endProCode?(id: string): Promise<{ ok: true } | { error: string }>
  }
  ADMIN_EMAILS: string // the owners: full access, sign in with an email code
  BACKEND_URL: string
  SITE_URL: string
  DEV_SAMPLE_SERVICES?: string // "1" in .dev.vars only: fixed service results for screenshots
  DEV_NO_SIGNIN?: string // "1" in .dev.vars only: skips signing in on localhost
}

export type Vars = { me: Me & { id?: string } }
export type App = { Bindings: Env; Variables: Vars }
