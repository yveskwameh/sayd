import { createMiddleware } from 'hono/factory'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Context } from 'hono'
import type { App, Env } from './env'
import { MEMBER_SECTIONS, SECTIONS, type Me, type Section } from '../shared/types'
import { checkPassword, hashPassword, needsRehash, randomToken, sha256 } from './passwords'
import { passkeyState, PASSKEY_OPEN_PATHS } from './passkeys'

// Two ways in:
// - Owners (ADMIN_EMAILS) sign in with Sayd's own 6-digit email code, through the backend. Their cookie holds
//   the backend's session token ("o." + token), checked with the backend's /v1/me.
// - Team members, invited by an owner, sign in with email and password. Their cookie holds a dashboard
//   session token ("m." + token), stored only as a hash in admin_sessions.
// Either way the cookie is HttpOnly and SameSite Strict, so the page's code can't read it and other sites can't use it.

const COOKIE = 'sayd_admin'
// Sign-ins last 7 days (was 30; security plan item 27, 11 Nov 2026).
const MAX_AGE = 7 * 86400
const CHECK_TTL = 5 * 60_000
const MAX_FAILS = 5
const LOCK_SECONDS = 15 * 60
const ownerChecks = new Map<string, { email: string; until: number }>()

export const owners = (env: Env) => env.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
export const isLocal = (c: Context<App>) => ['localhost', '127.0.0.1'].includes(new URL(c.req.url).hostname)
const nowSec = () => Math.floor(Date.now() / 1000)
export const isJson = (c: Context<App>) => (c.req.header('content-type') ?? '').startsWith('application/json')
const setSession = (c: Context<App>, value: string) =>
  setCookie(c, COOKIE, value, { httpOnly: true, secure: !isLocal(c), sameSite: 'Strict', path: '/', maxAge: MAX_AGE })

/** Calls Sayd's backend: through the service binding when deployed, by its address (BACKEND_URL) on localhost. */
function backend(c: Context<App>, path: string, init: RequestInit = {}) {
  const env = c.env
  const viaBinding = env.BACKEND && !isLocal(c)
  const headers = new Headers(init.headers)
  headers.set('X-Sayd-Device', 'Admin dashboard')
  // The person's own address, so the backend's per-address sign-in limits count them, not the dashboard.
  const ip = c.req.header('cf-connecting-ip')
  if (ip) headers.set('cf-connecting-ip', ip)
  if (init.body) headers.set('content-type', 'application/json')
  const req = new Request((viaBinding ? 'https://backend' : env.BACKEND_URL) + path, { ...init, headers })
  return viaBinding ? env.BACKEND!.fetch(req) : fetch(req)
}

// MARK: Who is signed in

type MemberRow = {
  id: string
  email: string
  name: string
  access: string
  password_hash: string
  password_salt: string
  must_change_password: number
  temp_expires_at: number | null
  status: string
  failed_attempts: number
  locked_until: number | null
}

export const parseAccess = (json: string): Section[] => {
  try {
    const list = JSON.parse(json) as unknown
    // A team member's sections never include an owner-only one, even if an older row still lists it.
    return Array.isArray(list) ? MEMBER_SECTIONS.filter((s) => list.includes(s)) : []
  } catch {
    return []
  }
}

async function ownerFor(c: Context<App>, token: string): Promise<Me | null> {
  const hit = ownerChecks.get(token)
  let email = hit && hit.until > Date.now() ? hit.email : null
  if (!email) {
    const res = await backend(c, '/v1/me', { headers: { authorization: `Bearer ${token}` } })
    if (!res.ok) {
      ownerChecks.delete(token)
      return null
    }
    const me = (await res.json()) as { user?: { email?: string }; isAdmin?: boolean }
    const e = (me.user?.email ?? '').toLowerCase()
    if (!me.isAdmin || !owners(c.env).includes(e)) return null
    ownerChecks.set(token, { email: e, until: Date.now() + CHECK_TTL })
    email = e
  }
  const user = await c.env.DB.prepare('SELECT name FROM users WHERE email = ?').bind(email).first<{ name: string }>()
  return { email, name: user?.name ?? '', role: 'owner', access: [...SECTIONS], mustChangePassword: false }
}

async function memberFor(c: Context<App>, token: string): Promise<Me | null> {
  const t = nowSec()
  const hash = await sha256(token)
  const row = await c.env.DB.prepare(
    `SELECT m.*, s.last_used_at session_used FROM admin_sessions s JOIN admin_members m ON m.id = s.member_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND m.status <> 'removed'`,
  )
    .bind(hash, t)
    .first<MemberRow & { session_used: number }>()
  if (!row) return null
  if (t - row.session_used > 3600) {
    c.executionCtx.waitUntil(c.env.DB.prepare('UPDATE admin_sessions SET last_used_at = ? WHERE token_hash = ?').bind(t, hash).run())
  }
  return { id: row.id, email: row.email, name: row.name, role: 'member', access: parseAccess(row.access), mustChangePassword: !!row.must_change_password }
}

/** Every /api route after sign-in. Puts the signed-in person on the context. */
export const requireSignIn = createMiddleware<App>(async (c, next) => {
  if (c.env.DEV_NO_SIGNIN === '1' && isLocal(c)) {
    c.set('me', { email: owners(c.env)[0] ?? 'dev@localhost', name: 'Yves Kwameh', role: 'owner', access: [...SECTIONS], mustChangePassword: false, passkey: 'ok', methods: { passkey: true, app: false } })
    return next()
  }
  const cookie = getCookie(c, COOKIE) ?? ''
  const me = cookie.startsWith('o.')
    ? await ownerFor(c, cookie.slice(2)).catch(() => null)
    : cookie.startsWith('m.')
      ? await memberFor(c, cookie.slice(2)).catch(() => null)
      : null
  if (!me) return c.json({ error: 'signed_out' }, 401)
  // Second step (security plan item 25, 11 Nov 2026): a passkey, or a backup code, on every new sign-in.
  const second = await passkeyState(c.env, me.email, await sessionHash(c))
  me.passkey = second.state
  me.methods = second.methods
  c.set('me', me)
  // A new member must choose a password before seeing anything.
  const path = new URL(c.req.url).pathname
  if (me.mustChangePassword && path !== '/api/me' && path !== '/api/auth/password/change') {
    return c.json({ error: 'change_password', message: 'Choose your own password first.' }, 403)
  }
  if (me.passkey !== 'ok' && !PASSKEY_OPEN_PATHS.includes(path)) {
    return me.passkey === 'setup'
      ? c.json({ error: 'passkey_setup', message: 'Add a passkey or an authenticator app to finish signing in.' }, 403)
      : c.json({ error: 'passkey_needed', message: 'Confirm it\u2019s you to finish signing in.' }, 403)
  }
  return next()
})

/** A hash of this browser's dashboard cookie: which sign-in a passkey check belongs to. */
export async function sessionHash(c: Context<App>) {
  return sha256('admin-session:' + (getCookie(c, COOKIE) ?? ''))
}

/** Only for people given this section. */
export const need = (section: Section) =>
  createMiddleware<App>(async (c, next) => {
    if (!c.get('me').access.includes(section)) return c.json({ error: 'no_access', message: "You don't have access to this." }, 403)
    return next()
  })

export const ownerOnly = createMiddleware<App>(async (c, next) => {
  if (c.get('me').role !== 'owner') return c.json({ error: 'no_access', message: 'Only the owner can do this.' }, 403)
  return next()
})

/** Requests that change something must be JSON, which a form on another site can't send. */
export const jsonOnly = createMiddleware<App>(async (c, next) => {
  if (c.req.method !== 'GET' && !isJson(c)) return c.json({ error: 'bad_request', message: 'The dashboard sent that in the wrong format. Reload the page and try again.' }, 400)
  return next()
})

// MARK: Owners: email code

export async function startCode(c: Context<App>) {
  const { email } = await c.req.json<{ email?: string }>().catch(() => ({ email: undefined }))
  const clean = (email ?? '').trim().toLowerCase()
  // Same answer either way, so the page never reveals who the owners are.
  if (!owners(c.env).includes(clean)) return c.json({ sent: true })
  const res = await backend(c, '/v1/auth/email/start', { method: 'POST', body: JSON.stringify({ email: clean }) })
  if (res.status === 429) return c.json({ error: 'wait', message: 'A code was just sent. Wait a moment before asking again.' }, 429)
  if (!res.ok) return c.json({ error: 'server', message: "Couldn't send a code. Try again." }, 502)
  return c.json({ sent: true })
}

export async function finishCode(c: Context<App>) {
  const { email, code } = await c.req.json<{ email?: string; code?: string }>().catch(() => ({ email: undefined, code: undefined }))
  const clean = (email ?? '').trim().toLowerCase()
  if (!owners(c.env).includes(clean)) return c.json({ error: 'bad_code', message: "That code isn't right." }, 400)
  const res = await backend(c, '/v1/auth/email/verify', { method: 'POST', body: JSON.stringify({ email: clean, code: (code ?? '').replace(/\s/g, '') }) })
  const body = (await res.json().catch(() => ({}))) as { token?: string; isAdmin?: boolean; message?: string }
  if (!res.ok || !body.token) return c.json({ error: 'bad_code', message: body.message ?? "That code isn't right." }, res.status === 429 ? 429 : 400)
  if (!body.isAdmin) return c.json({ error: 'no_access', message: "This account can't open the dashboard." }, 403)
  setSession(c, 'o.' + body.token)
  return c.json({ ok: true })
}

// MARK: Team members: password

const WRONG = { error: 'bad_password', message: "That email and password don't match." }

export async function signInWithPassword(c: Context<App>) {
  const { email, password } = await c.req.json<{ email?: string; password?: string }>().catch(() => ({ email: undefined, password: undefined }))
  const clean = (email ?? '').trim().toLowerCase()
  const t = nowSec()
  const row = await c.env.DB.prepare(`SELECT * FROM admin_members WHERE email = ? AND status <> 'removed'`).bind(clean).first<MemberRow>()
  if (!row || !password) {
    await hashPassword(password || 'x', undefined, c.env.ADMIN_PEPPER) // same work as a real check, so timing doesn't reveal who is a member
    return c.json(WRONG, 400)
  }
  if (row.locked_until && row.locked_until > t) {
    return c.json({ error: 'locked', message: `Too many tries. Try again in ${Math.ceil((row.locked_until - t) / 60)} minutes.` }, 429)
  }
  if (!(await checkPassword(password, row.password_hash, row.password_salt, c.env.ADMIN_PEPPER))) {
    const fails = row.failed_attempts + 1
    await c.env.DB.prepare('UPDATE admin_members SET failed_attempts = ?, locked_until = ? WHERE id = ?')
      .bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? t + LOCK_SECONDS : null, row.id)
      .run()
    return c.json(WRONG, 400)
  }
  if (row.must_change_password && row.temp_expires_at && row.temp_expires_at < t) {
    return c.json({ error: 'expired', message: 'This temporary password has expired. Ask for a new invitation.' }, 400)
  }
  const token = randomToken()
  // A password saved before the pepper existed is saved again with it, now that we have the password.
  if (needsRehash(row.password_hash, c.env.ADMIN_PEPPER)) {
    const again = await hashPassword(password, undefined, c.env.ADMIN_PEPPER)
    await c.env.DB.prepare('UPDATE admin_members SET password_hash = ?, password_salt = ? WHERE id = ?').bind(again.hash, again.salt, row.id).run()
  }
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE admin_members SET failed_attempts = 0, locked_until = NULL, last_sign_in_at = ? WHERE id = ?').bind(t, row.id),
    c.env.DB.prepare('INSERT INTO admin_sessions (token_hash, member_id, created_at, last_used_at, expires_at) VALUES (?, ?, ?, ?, ?)').bind(
      await sha256(token),
      row.id,
      t,
      t,
      t + MAX_AGE,
    ),
  ])
  setSession(c, 'm.' + token)
  return c.json({ ok: true, mustChangePassword: !!row.must_change_password })
}

export function passwordProblem(p: string) {
  if (p.length < 10) return 'Use at least 10 characters.'
  if (p.length > 200) return 'Use 200 characters or fewer.'
  if (!/[A-Za-z]/.test(p) || !/[^A-Za-z]/.test(p)) return 'Mix letters with numbers or symbols.'
  return null
}

/** Members choose their own password: right after the temporary one, or any time from Account. */
export async function changePassword(c: Context<App>) {
  const me = c.get('me')
  if (me.role !== 'member' || !me.id) return c.json({ error: 'no_password', message: 'Owners sign in with an email code.' }, 400)
  const { current, next } = await c.req.json<{ current?: string; next?: string }>().catch(() => ({ current: undefined, next: undefined }))
  const problem = passwordProblem(next ?? '')
  if (problem) return c.json({ error: 'weak', message: problem }, 400)
  const row = await c.env.DB.prepare('SELECT * FROM admin_members WHERE id = ?').bind(me.id).first<MemberRow>()
  if (!row) return c.json({ error: 'signed_out' }, 401)
  if (!row.must_change_password && !(await checkPassword(current ?? '', row.password_hash, row.password_salt, c.env.ADMIN_PEPPER))) {
    return c.json({ error: 'bad_password', message: "Your current password isn't right." }, 400)
  }
  if (await checkPassword(next!, row.password_hash, row.password_salt, c.env.ADMIN_PEPPER)) {
    return c.json({ error: 'same', message: 'Choose a password different from the one you have now.' }, 400)
  }
  const { hash, salt } = await hashPassword(next!, undefined, c.env.ADMIN_PEPPER)
  const keep = await sha256((getCookie(c, COOKIE) ?? '').slice(2))
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE admin_members SET password_hash = ?, password_salt = ?, must_change_password = 0, temp_expires_at = NULL, status = 'active' WHERE id = ?`,
    ).bind(hash, salt, me.id),
    // Signs out every other browser.
    c.env.DB.prepare('DELETE FROM admin_sessions WHERE member_id = ? AND token_hash <> ?').bind(me.id, keep),
    c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, created_at) VALUES (?, ?, ?, ?)').bind(me.email, 'member.password_changed', me.email, nowSec()),
  ])
  return c.json({ ok: true })
}

export async function signOut(c: Context<App>) {
  const cookie = getCookie(c, COOKIE) ?? ''
  await c.env.DB.prepare('DELETE FROM admin_verified WHERE session_hash = ?').bind(await sessionHash(c)).run().catch(() => null)
  if (cookie.startsWith('o.')) {
    ownerChecks.delete(cookie.slice(2))
    await backend(c, '/v1/auth/signout', { method: 'POST', headers: { authorization: `Bearer ${cookie.slice(2)}` } }).catch(() => null)
  } else if (cookie.startsWith('m.')) {
    await c.env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(await sha256(cookie.slice(2))).run()
  }
  deleteCookie(c, COOKIE, { path: '/' })
  return c.json({ ok: true })
}
