import type { Me } from '../shared/types'

export type Env = {
  DB: D1Database
  ASSETS: Fetcher
  BACKEND?: Fetcher // service binding to sayd-backend (owner sign-in and health check)
  WEB?: Fetcher // service binding to sayd-web
  // service binding to sayd-backend's private AdminMail entrypoint, which sends invitation emails
  MAILER?: { sendInvite(i: { to: string; name: string; inviter: string; password: string; link: string; expiresAt: number }): Promise<boolean> }
  ADMIN_EMAILS: string // the owners: full access, sign in with an email code
  BACKEND_URL: string
  SITE_URL: string
  DEV_SAMPLE_SERVICES?: string // "1" in .dev.vars only: fixed service results for screenshots
  DEV_NO_SIGNIN?: string // "1" in .dev.vars only: skips signing in on localhost
}

export type Vars = { me: Me & { id?: string } }
export type App = { Bindings: Env; Variables: Vars }
