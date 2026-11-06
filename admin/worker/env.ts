export type Env = {
  DB: D1Database
  ASSETS: Fetcher
  BACKEND?: Fetcher // service binding to sayd-backend (sign-in and health check)
  WEB?: Fetcher // service binding to sayd-web
  ADMIN_EMAILS: string
  BACKEND_URL: string
  SITE_URL: string
  DEV_SAMPLE_SERVICES?: string // "1" in .dev.vars only: fixed service results for screenshots
  DEV_NO_SIGNIN?: string // "1" in .dev.vars only: skips signing in on localhost
}

export type Vars = { email: string }
export type App = { Bindings: Env; Variables: Vars }
