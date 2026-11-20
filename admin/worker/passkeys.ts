import type { Context } from 'hono'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import type { App, Env } from './env'
import type { Me, PasskeyList } from '../shared/types'
import { sessionHash } from './auth'
import { randomBytes, sha256 } from './passwords'

// The dashboard's second sign-in step (security plan item 25, Yves, 11 Nov 2026): after the email code (owners)
// or the password (team members), every new sign-in is confirmed with a passkey (Touch ID, Face ID, a phone or a
// security key). Someone without a passkey adds one before anything opens, and gets 10 backup codes, each
// usable once, for a lost device. Free, no outside service: WebAuthn checked here with @simplewebauthn/server.
//
// Which sign-in has been confirmed is kept in admin_verified, by a hash of the dashboard cookie. Passkeys and
// backup codes belong to the person's email (owners and team members alike).

const nowSec = () => Math.floor(Date.now() / 1000)
const CHALLENGE_SECONDS = 5 * 60
const BACKUP_CODES = 10
const BACKUP_TRIES_PER_DAY = 10

/** Routes that stay open while the second step isn't done yet. */
export const PASSKEY_OPEN_PATHS = [
  '/api/me',
  '/api/auth/password/change',
  '/api/auth/passkey/register/options',
  '/api/auth/passkey/register/verify',
  '/api/auth/passkey/login/options',
  '/api/auth/passkey/login/verify',
  '/api/auth/backup-code',
  '/api/auth/totp/setup',
  '/api/auth/totp/enable',
  '/api/auth/totp/verify',
]

/**
 * 'ok' when this sign-in was confirmed, 'needed' when it still has to be, 'setup' when the person has neither a
 * passkey nor an authenticator app. Also which of the two they have, so the sign-in step offers the right ones.
 */
export async function passkeyState(env: Env, email: string, session: string): Promise<{ state: NonNullable<Me['passkey']>; methods: NonNullable<Me['methods']> }> {
  const row = await env.DB.prepare(
    `SELECT (SELECT count(*) FROM admin_passkeys WHERE email = ?1) n,
            (SELECT count(*) FROM admin_totp WHERE email = ?1) a,
            (SELECT count(*) FROM admin_verified WHERE session_hash = ?2 AND email = ?1) v`,
  )
    .bind(email, session)
    .first<{ n: number; a: number; v: number }>()
  const methods = { passkey: (row?.n ?? 0) > 0, app: (row?.a ?? 0) > 0 }
  if (!methods.passkey && !methods.app) return { state: 'setup', methods }
  return { state: (row?.v ?? 0) > 0 ? 'ok' : 'needed', methods }
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (ch) => ch.charCodeAt(0))

/**
 * The site the passkey belongs to: https://admin.getsayd.xyz live. PASSKEY_ORIGINS (.dev.vars only) adds local
 * addresses for testing, such as http://localhost:5173. Read from the browser's Origin header and checked against
 * that list, because a local run sees the live hostname in the request address.
 */
const LIVE_ORIGIN = 'https://admin.getsayd.xyz'
function site(c: Context<App>) {
  const allowed = [LIVE_ORIGIN, ...(c.env.PASSKEY_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean)]
  const asked = c.req.header('origin') ?? ''
  const origin = allowed.includes(asked) ? asked : LIVE_ORIGIN
  return { rpID: new URL(origin).hostname, origin }
}

async function saveChallenge(c: Context<App>, kind: 'reg' | 'auth', challenge: string) {
  await c.env.DB.prepare(
    `INSERT INTO admin_challenges (session_hash, kind, challenge, expires_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(session_hash, kind) DO UPDATE SET challenge = excluded.challenge, expires_at = excluded.expires_at`,
  )
    .bind(await sessionHash(c), kind, challenge, nowSec() + CHALLENGE_SECONDS)
    .run()
}

/** The challenge this browser was given, used once. */
async function takeChallenge(c: Context<App>, kind: 'reg' | 'auth'): Promise<string | null> {
  const session = await sessionHash(c)
  const row = await c.env.DB.prepare('SELECT challenge, expires_at FROM admin_challenges WHERE session_hash = ? AND kind = ?')
    .bind(session, kind)
    .first<{ challenge: string; expires_at: number }>()
  await c.env.DB.prepare('DELETE FROM admin_challenges WHERE session_hash = ? AND kind = ?').bind(session, kind).run()
  return row && row.expires_at >= nowSec() ? row.challenge : null
}

/** "Chrome on Mac" from the browser's user agent, for the sign-in email and the passkey's default name. */
export function browserName(ua: string) {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'A browser'
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'an unknown system'
  return `${browser} on ${os}`
}

/** Marks this sign-in as confirmed, and tells the owner by email and push (Alerts, "Dashboard sign-ins"). */
export async function confirmed(c: Context<App>, via: string) {
  const me = c.get('me')
  await c.env.DB.prepare(
    `INSERT INTO admin_verified (session_hash, email, via, at) VALUES (?, ?, ?, ?)
     ON CONFLICT(session_hash) DO UPDATE SET email = excluded.email, via = excluded.via, at = excluded.at`,
  )
    .bind(await sessionHash(c), me.email, via, nowSec())
    .run()
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(me.email, 'signin.confirmed', me.email, JSON.stringify({ via }), nowSec())
    .run()
  const country = String((c.req.raw as Request & { cf?: { country?: string } }).cf?.country ?? 'unknown')
  const alert = c.env.ADMIN_RPC?.dashboardSignIn?.({ email: me.email, name: me.name, via, browser: browserName(c.req.header('user-agent') ?? ''), country })
  if (alert) c.executionCtx.waitUntil(alert.catch(() => false))
}

// MARK: Adding a passkey

export async function registerOptions(c: Context<App>) {
  const me = c.get('me')
  // A second passkey can only be added from a confirmed sign-in; the first one right after the email code or password.
  if (me.passkey === 'needed') return c.json({ error: 'passkey_needed', message: 'Confirm with your passkey first.' }, 403)
  const existing = await c.env.DB.prepare('SELECT id, transports FROM admin_passkeys WHERE email = ?').bind(me.email).all<{ id: string; transports: string | null }>()
  const { rpID } = site(c)
  const options = await generateRegistrationOptions({
    rpName: 'Sayd Admin',
    rpID,
    userName: me.email,
    userDisplayName: me.name || me.email,
    userID: new Uint8Array(new TextEncoder().encode(await sha256('admin-user:' + me.email))),
    attestationType: 'none',
    excludeCredentials: existing.results.map((p) => ({ id: p.id, transports: parseTransports(p.transports) })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
  })
  await saveChallenge(c, 'reg', options.challenge)
  return c.json(options)
}

const parseTransports = (t: string | null): AuthenticatorTransport[] | undefined => {
  try {
    return t ? (JSON.parse(t) as AuthenticatorTransport[]) : undefined
  } catch {
    return undefined
  }
}

export async function registerVerify(c: Context<App>) {
  const me = c.get('me')
  if (me.passkey === 'needed') return c.json({ error: 'passkey_needed', message: 'Confirm with your passkey first.' }, 403)
  const body = await c.req.json<{ response?: RegistrationResponseJSON; name?: string }>().catch(() => ({}) as { response?: undefined; name?: undefined })
  const challenge = await takeChallenge(c, 'reg')
  if (!challenge || !body.response) return c.json({ error: 'expired', message: 'That took too long. Try again.' }, 400)
  const { rpID, origin } = site(c)
  let info
  try {
    const result = await verifyRegistrationResponse({ response: body.response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true })
    if (!result.verified || !result.registrationInfo) throw new Error('not verified')
    info = result.registrationInfo
  } catch {
    return c.json({ error: 'bad_passkey', message: "That passkey couldn't be added. Try again." }, 400)
  }
  const first = me.passkey === 'setup'
  const name = (typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '') || browserName(c.req.header('user-agent') ?? '')
  await c.env.DB.batch([
    c.env.DB.prepare(
      'INSERT INTO admin_passkeys (id, email, public_key, counter, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).bind(info.credential.id, me.email, b64url(info.credential.publicKey), info.credential.counter, JSON.stringify(info.credential.transports ?? []), name, nowSec()),
    c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)').bind(
      me.email,
      'passkey.added',
      me.email,
      JSON.stringify({ name }),
      nowSec(),
    ),
  ])
  if (!first) return c.json({ ok: true })
  // The first passkey: this sign-in is confirmed, and the backup codes are shown once.
  const codes = await newBackupCodes(c.env, me.email)
  await confirmed(c, 'passkey (new)')
  return c.json({ ok: true, backupCodes: codes })
}

// MARK: Signing in with a passkey

export async function loginOptions(c: Context<App>) {
  const me = c.get('me')
  const rows = await c.env.DB.prepare('SELECT id, transports FROM admin_passkeys WHERE email = ?').bind(me.email).all<{ id: string; transports: string | null }>()
  if (rows.results.length === 0) return c.json({ error: 'passkey_setup', message: 'Add a passkey to finish signing in.' }, 403)
  const options = await generateAuthenticationOptions({
    rpID: site(c).rpID,
    allowCredentials: rows.results.map((p) => ({ id: p.id, transports: parseTransports(p.transports) })),
    userVerification: 'required',
  })
  await saveChallenge(c, 'auth', options.challenge)
  return c.json(options)
}

export async function loginVerify(c: Context<App>) {
  const me = c.get('me')
  const body = await c.req.json<{ response?: AuthenticationResponseJSON }>().catch(() => ({}) as { response?: undefined })
  const challenge = await takeChallenge(c, 'auth')
  if (!challenge || !body.response?.id) return c.json({ error: 'expired', message: 'That took too long. Try again.' }, 400)
  const row = await c.env.DB.prepare('SELECT * FROM admin_passkeys WHERE id = ? AND email = ?')
    .bind(body.response.id, me.email)
    .first<{ id: string; public_key: string; counter: number; transports: string | null; name: string }>()
  const refused = c.json({ error: 'bad_passkey', message: "That passkey didn't work. Try again, or use a backup code." }, 400)
  if (!row) return refused
  const { rpID, origin } = site(c)
  try {
    const result = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: { id: row.id, publicKey: fromB64url(row.public_key), counter: row.counter, transports: parseTransports(row.transports) },
    })
    if (!result.verified) return refused
    await c.env.DB.prepare('UPDATE admin_passkeys SET counter = ?, last_used_at = ? WHERE id = ?').bind(result.authenticationInfo.newCounter, nowSec(), row.id).run()
  } catch {
    return refused
  }
  await confirmed(c, `passkey (${row.name})`)
  return c.json({ ok: true })
}

// MARK: Backup codes

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const codeHash = (email: string, code: string) => sha256(`admin-backup:${email}:${cleanCode(code)}`)

/** Ten new codes like 7KQ4-M2XP-R9TA, replacing any earlier ones. Shown once; only their hashes are kept. */
export async function newBackupCodes(env: Env, email: string) {
  const limit = 256 - (256 % CODE_CHARS.length)
  const codes: string[] = []
  while (codes.length < BACKUP_CODES) {
    const chars: string[] = []
    while (chars.length < 12) for (const b of randomBytes(24)) if (b < limit && chars.length < 12) chars.push(CODE_CHARS[b % CODE_CHARS.length])
    codes.push([0, 4, 8].map((i) => chars.slice(i, i + 4).join('')).join('-'))
  }
  const t = nowSec()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM admin_backup_codes WHERE email = ?').bind(email),
    ...(await Promise.all(codes.map(async (code) => env.DB.prepare('INSERT INTO admin_backup_codes (email, code_hash, created_at) VALUES (?, ?, ?)').bind(email, await codeHash(email, code), t)))),
  ])
  return codes
}

/** Signs in with a backup code instead of a passkey, at most 10 wrong tries a day. Each code works once. */
export async function useBackupCode(c: Context<App>) {
  const me = c.get('me')
  if (me.passkey === 'setup') return c.json({ error: 'passkey_setup', message: 'Add a passkey or an authenticator app to finish signing in.' }, 403)
  const { code } = await c.req.json<{ code?: string }>().catch(() => ({ code: undefined }))
  const tries = `admin-backup:${me.email}`
  const day = new Date().toISOString().slice(0, 10)
  const used = await c.env.DB.prepare('SELECT n FROM limit_counts WHERE key = ? AND bucket = ?').bind(tries, day).first<{ n: number }>()
  if ((used?.n ?? 0) >= BACKUP_TRIES_PER_DAY) return c.json({ error: 'too_many_tries', message: 'Too many wrong codes today. Try again tomorrow.' }, 429)
  const clean = cleanCode(code ?? '')
  const hit =
    clean.length === 12
      ? await c.env.DB.prepare('UPDATE admin_backup_codes SET used_at = ? WHERE email = ? AND code_hash = ? AND used_at IS NULL')
          .bind(nowSec(), me.email, await codeHash(me.email, clean))
          .run()
      : null
  if (!hit?.meta.changes) {
    await c.env.DB.prepare(
      `INSERT INTO limit_counts (key, bucket, n, at) VALUES (?, ?, 1, ?) ON CONFLICT(key, bucket) DO UPDATE SET n = n + 1`,
    )
      .bind(tries, day, nowSec())
      .run()
    return c.json({ error: 'bad_code', message: "That code didn't work. Check it, or try another one." }, 400)
  }
  await confirmed(c, 'backup code')
  return c.json({ ok: true, backupLeft: await backupLeft(c.env, me.email) })
}

async function backupLeft(env: Env, email: string) {
  const r = await env.DB.prepare('SELECT count(*) n FROM admin_backup_codes WHERE email = ? AND used_at IS NULL').bind(email).first<{ n: number }>()
  return r?.n ?? 0
}

// MARK: Account: your passkeys

export async function listPasskeys(c: Context<App>): Promise<PasskeyList> {
  const me = c.get('me')
  const rows = await c.env.DB.prepare('SELECT id, name, created_at, last_used_at FROM admin_passkeys WHERE email = ? ORDER BY created_at')
    .bind(me.email)
    .all<{ id: string; name: string; created_at: number; last_used_at: number | null }>()
  return {
    passkeys: rows.results.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at })),
    backupLeft: await backupLeft(c.env, me.email),
    app: await c.env.DB.prepare('SELECT created_at createdAt, last_used_at lastUsedAt FROM admin_totp WHERE email = ?')
      .bind(me.email)
      .first<{ createdAt: number; lastUsedAt: number | null }>(),
  }
}

/** Removes one of your passkeys. The last one can't be removed, so there's always a way to sign in. */
export async function removePasskey(c: Context<App>) {
  const me = c.get('me')
  const id = c.req.param('id') ?? ''
  const count = await c.env.DB.prepare('SELECT (SELECT count(*) FROM admin_passkeys WHERE email = ?1) n, (SELECT count(*) FROM admin_totp WHERE email = ?1) a').bind(me.email).first<{ n: number; a: number }>()
  if ((count?.n ?? 0) <= 1 && !count?.a) return c.json({ error: 'last_passkey', message: 'Add another passkey or an authenticator app before removing this one.' }, 400)
  const row = await c.env.DB.prepare('SELECT name FROM admin_passkeys WHERE id = ? AND email = ?').bind(id, me.email).first<{ name: string }>()
  if (!row) return c.json({ error: 'not_found', message: 'No such passkey.' }, 404)
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM admin_passkeys WHERE id = ? AND email = ?').bind(id, me.email),
    c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)').bind(
      me.email,
      'passkey.removed',
      me.email,
      JSON.stringify({ name: row.name }),
      nowSec(),
    ),
  ])
  return c.json({ ok: true })
}

/** New backup codes, replacing the old ones. */
export async function renewBackupCodes(c: Context<App>) {
  const me = c.get('me')
  const codes = await newBackupCodes(c.env, me.email)
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, created_at) VALUES (?, ?, ?, ?)').bind(me.email, 'backup_codes.renewed', me.email, nowSec()).run()
  return c.json({ backupCodes: codes })
}

/** Owners: removes a team member's passkeys and backup codes (a lost phone), so they add a new one on their next sign-in. */
export async function resetMemberPasskeys(c: Context<App>) {
  const row = await c.env.DB.prepare(`SELECT email FROM admin_members WHERE id = ? AND status <> 'removed'`).bind(c.req.param('id') ?? '').first<{ email: string }>()
  if (!row) return c.json({ error: 'not_found', message: 'No such team member.' }, 404)
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM admin_passkeys WHERE email = ?').bind(row.email),
    c.env.DB.prepare('DELETE FROM admin_backup_codes WHERE email = ?').bind(row.email),
    c.env.DB.prepare('DELETE FROM admin_totp WHERE email = ?').bind(row.email),
    c.env.DB.prepare('DELETE FROM admin_verified WHERE email = ?').bind(row.email),
    c.env.DB.prepare('DELETE FROM admin_sessions WHERE member_id = (SELECT id FROM admin_members WHERE email = ?)').bind(row.email),
    c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, created_at) VALUES (?, ?, ?, ?)').bind(c.get('me').email, 'member.passkeys_reset', row.email, nowSec()),
  ])
  return c.json({ ok: true })
}

/** Every 5 minutes with the health check: confirmed sign-ins past the cookie's 7 days, and old challenges. */
export async function tidyPasskeyRows(env: Env) {
  const t = nowSec()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM admin_verified WHERE at < ?').bind(t - 8 * 86400),
    env.DB.prepare('DELETE FROM admin_challenges WHERE expires_at < ?').bind(t),
  ])
}
