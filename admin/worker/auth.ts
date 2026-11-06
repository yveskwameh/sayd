import { createMiddleware } from 'hono/factory'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Context } from 'hono'
import type { App, Env } from './env'

// Sign-in for the dashboard, built on Sayd's own sign-in (no Cloudflare Access, no card):
// an admin asks for a 6-digit code, the backend emails it like any Sayd sign-in, and the session token
// it returns lives in an HttpOnly cookie. Every API request checks that token with the backend's /v1/me,
// which also says whether the account is an admin. Only emails on ADMIN_EMAILS can even ask for a code.

const COOKIE = 'sayd_admin'
const MAX_AGE = 30 * 86400 // signed in for 30 days on each browser
const CHECK_TTL = 5 * 60_000 // re-check a token with the backend every 5 minutes
const checked = new Map<string, { email: string; until: number }>()

const admins = (env: Env) => env.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
const isLocal = (c: Context<App>) => ['localhost', '127.0.0.1'].includes(new URL(c.req.url).hostname)

/** Calls Sayd's backend: through the service binding when deployed, by its address (BACKEND_URL) on localhost. */
function backend(c: Context<App>, path: string, init: RequestInit = {}) {
  const env = c.env
  const viaBinding = env.BACKEND && !isLocal(c)
  const headers = new Headers(init.headers)
  headers.set('X-Sayd-Device', 'Admin dashboard')
  if (init.body) headers.set('content-type', 'application/json')
  const req = new Request((viaBinding ? 'https://backend' : env.BACKEND_URL) + path, { ...init, headers })
  return viaBinding ? env.BACKEND!.fetch(req) : fetch(req)
}

async function emailFor(c: Context<App>, token: string): Promise<string | null> {
  const hit = checked.get(token)
  if (hit && hit.until > Date.now()) return hit.email
  const env = c.env
  const res = await backend(c, '/v1/me', { headers: { authorization: `Bearer ${token}` } })
  if (!res.ok) {
    checked.delete(token)
    return null
  }
  const me = (await res.json()) as { user?: { email?: string }; isAdmin?: boolean }
  const email = (me.user?.email ?? '').toLowerCase()
  if (!me.isAdmin || !admins(env).includes(email)) return null
  checked.set(token, { email, until: Date.now() + CHECK_TTL })
  return email
}

export const requireAdmin = createMiddleware<App>(async (c, next) => {
  if (c.env.DEV_NO_SIGNIN === '1' && isLocal(c)) {
    c.set('email', admins(c.env)[0] ?? 'dev@localhost')
    return next()
  }
  const token = getCookie(c, COOKIE)
  const email = token ? await emailFor(c, token).catch(() => null) : null
  if (!email) return c.json({ error: 'signed_out' }, 401)
  c.set('email', email)
  return next()
})

// Requests that change something must be JSON, which a form on another site can't send without CORS.
const isJson = (c: Context<App>) => (c.req.header('content-type') ?? '').startsWith('application/json')

export async function startSignIn(c: Context<App>) {
  if (!isJson(c)) return c.json({ error: 'bad_request' }, 400)
  const { email } = await c.req.json<{ email?: string }>().catch(() => ({ email: undefined }))
  const clean = (email ?? '').trim().toLowerCase()
  // Same answer either way, so the page never reveals which emails are admins.
  if (!admins(c.env).includes(clean)) return c.json({ sent: true })
  const res = await backend(c, '/v1/auth/email/start', { method: 'POST', body: JSON.stringify({ email: clean }) })
  if (res.status === 429) return c.json({ error: 'wait', message: 'A code was just sent. Wait a moment before asking again.' }, 429)
  if (!res.ok) return c.json({ error: 'server', message: "Couldn't send a code. Try again." }, 502)
  return c.json({ sent: true })
}

export async function finishSignIn(c: Context<App>) {
  if (!isJson(c)) return c.json({ error: 'bad_request' }, 400)
  const { email, code } = await c.req.json<{ email?: string; code?: string }>().catch(() => ({ email: undefined, code: undefined }))
  const clean = (email ?? '').trim().toLowerCase()
  if (!admins(c.env).includes(clean)) return c.json({ error: 'bad_code', message: "That code isn't right." }, 400)
  const res = await backend(c, '/v1/auth/email/verify', { method: 'POST', body: JSON.stringify({ email: clean, code: (code ?? '').replace(/\s/g, '') }) })
  const body = (await res.json().catch(() => ({}))) as { token?: string; isAdmin?: boolean; message?: string }
  if (!res.ok || !body.token) return c.json({ error: 'bad_code', message: body.message ?? "That code isn't right." }, res.status === 429 ? 429 : 400)
  if (!body.isAdmin) return c.json({ error: 'not_admin', message: "This account can't open the dashboard." }, 403)
  setCookie(c, COOKIE, body.token, { httpOnly: true, secure: !isLocal(c), sameSite: 'Strict', path: '/', maxAge: MAX_AGE })
  return c.json({ ok: true })
}

export async function signOut(c: Context<App>) {
  if (!isJson(c)) return c.json({ error: 'bad_request' }, 400)
  const token = getCookie(c, COOKIE)
  if (token) {
    checked.delete(token)
    await backend(c, '/v1/auth/signout', { method: 'POST', headers: { authorization: `Bearer ${token}` } }).catch(() => null)
  }
  deleteCookie(c, COOKIE, { path: '/' })
  return c.json({ ok: true })
}
