export type Env = {
  DB: D1Database
  ASSETS: Fetcher
  BACKEND?: Fetcher // service binding to sayd-backend
  WEB?: Fetcher // service binding to sayd-web
  ADMIN_EMAILS: string
  ACCESS_TEAM_DOMAIN: string // such as "sayd.cloudflareaccess.com"
  ACCESS_AUD: string // the Access application's AUD tag
  BACKEND_URL: string
  SITE_URL: string
  DEV_SAMPLE_SERVICES?: string // "1" in .dev.vars only: fixed service results for screenshots
  DEV_NO_ACCESS?: string // "1" in .dev.vars only: skips the Access check on localhost
}

export type Vars = { email: string }
export type App = { Bindings: Env; Variables: Vars }
