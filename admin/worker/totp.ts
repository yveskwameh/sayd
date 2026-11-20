import type { Context } from 'hono'
import type { App, Env } from './env'
import { randomBytes } from './passwords'
import { sessionHash } from './auth'
import { confirmed, newBackupCodes } from './passkeys'

// An authenticator app as the dashboard's second sign-in step (Yves, 21 Nov 2026), alongside passkeys and backup
// codes. Standard TOTP (RFC 6238: HMAC-SHA1, 30-second steps, 6 digits), so Google Authenticator, Microsoft
// Authenticator, 1Password, Authy and any other authenticator app work, on a phone or a computer.
// One app per person, by email. While it's being set up, its secret waits in admin_challenges (kind 'totp').

const nowSec = () => Math.floor(Date.now() / 1000)
const STEP = 30
const SETUP_SECONDS = 10 * 60
const TRIES_PER_DAY = 10
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32(bytes: Uint8Array) {
  let bits = 0
  let value = 0
  let out = ''
  for (const b of bytes) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31]
  return out
}

function fromBase32(s: string) {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, '')
  const out: number[] = []
  let bits = 0
  let value = 0
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch)
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return new Uint8Array(out)
}

/** The 6-digit code for one 30-second step. */
export async function totpCode(secret: string, step: number) {
  const key = await crypto.subtle.importKey('raw', fromBase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const msg = new Uint8Array(8)
  let n = step
  for (let i = 7; i >= 0; i--) {
    msg[i] = n & 255
    n = Math.floor(n / 256)
  }
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg))
  const o = h[h.length - 1] & 15
  const bin = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(bin % 1_000_000).padStart(6, '0')
}

/** The step the code matches, allowing one step either side for a phone clock that's a little off, or null. */
export async function matchStep(secret: string, code: string, at = nowSec()) {
  const clean = code.replace(/\D/g, '')
  if (clean.length !== 6) return null
  const now = Math.floor(at / STEP)
  for (const step of [now, now - 1, now + 1]) if ((await totpCode(secret, step)) === clean) return step
  return null
}

export async function hasTotp(env: Env, email: string) {
  return !!(await env.DB.prepare('SELECT 1 x FROM admin_totp WHERE email = ?').bind(email).first())
}

/** Wrong codes count toward 10 a day per person (setup and sign-in together). */
async function overLimit(env: Env, email: string) {
  const r = await env.DB.prepare('SELECT n FROM limit_counts WHERE key = ? AND bucket = ?').bind(`admin-totp:${email}`, new Date().toISOString().slice(0, 10)).first<{ n: number }>()
  return (r?.n ?? 0) >= TRIES_PER_DAY
}
async function countWrong(env: Env, email: string) {
  await env.DB.prepare(`INSERT INTO limit_counts (key, bucket, n, at) VALUES (?, ?, 1, ?) ON CONFLICT(key, bucket) DO UPDATE SET n = n + 1`)
    .bind(`admin-totp:${email}`, new Date().toISOString().slice(0, 10), nowSec())
    .run()
}
const tooMany = (c: Context<App>) => c.json({ error: 'too_many_tries', message: 'Too many wrong codes today. Try again tomorrow, or use a backup code.' }, 429)
const wrong = (c: Context<App>) => c.json({ error: 'bad_code', message: "That code didn't work. Use the newest code in your app." }, 400)

/** Starts adding an authenticator app: a new secret and the otpauth:// link for the QR code. */
export async function totpSetup(c: Context<App>) {
  const me = c.get('me')
  // Like a second passkey: only from a confirmed sign-in, or right after the email code or password for the first method.
  if (me.passkey === 'needed') return c.json({ error: 'passkey_needed', message: 'Confirm it’s you first.' }, 403)
  const secret = base32(randomBytes(20))
  await c.env.DB.prepare(
    `INSERT INTO admin_challenges (session_hash, kind, challenge, expires_at) VALUES (?, 'totp', ?, ?)
     ON CONFLICT(session_hash, kind) DO UPDATE SET challenge = excluded.challenge, expires_at = excluded.expires_at`,
  )
    .bind(await sessionHash(c), secret, nowSec() + SETUP_SECONDS)
    .run()
  const label = encodeURIComponent(`Sayd Admin:${me.email}`)
  const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Sayd Admin')}&algorithm=SHA1&digits=6&period=30`
  return c.json({ secret, uri })
}

/** Finishes adding the app with its first code. The first sign-in method also gives the 10 backup codes. */
export async function totpEnable(c: Context<App>) {
  const me = c.get('me')
  if (me.passkey === 'needed') return c.json({ error: 'passkey_needed', message: 'Confirm it’s you first.' }, 403)
  if (await overLimit(c.env, me.email)) return tooMany(c)
  const { code } = await c.req.json<{ code?: string }>().catch(() => ({ code: undefined }))
  const session = await sessionHash(c)
  const row = await c.env.DB.prepare(`SELECT challenge, expires_at FROM admin_challenges WHERE session_hash = ? AND kind = 'totp'`).bind(session).first<{ challenge: string; expires_at: number }>()
  if (!row || row.expires_at < nowSec()) return c.json({ error: 'expired', message: 'That took too long. Start again.' }, 400)
  const step = await matchStep(row.challenge, code ?? '')
  if (step === null) {
    await countWrong(c.env, me.email)
    return wrong(c)
  }
  const first = me.passkey === 'setup'
  const t = nowSec()
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO admin_totp (email, secret, last_step, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET secret = excluded.secret, last_step = excluded.last_step, created_at = excluded.created_at, last_used_at = NULL`,
    ).bind(me.email, row.challenge, step, t),
    c.env.DB.prepare(`DELETE FROM admin_challenges WHERE session_hash = ? AND kind = 'totp'`).bind(session),
    c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, created_at) VALUES (?, ?, ?, ?)').bind(me.email, 'totp.added', me.email, t),
  ])
  if (!first) return c.json({ ok: true })
  const codes = await newBackupCodes(c.env, me.email)
  await confirmed(c, 'authenticator app (new)')
  return c.json({ ok: true, backupCodes: codes })
}

/** Confirms this sign-in with a code from the app. Each code works once. */
export async function totpVerify(c: Context<App>) {
  const me = c.get('me')
  if (await overLimit(c.env, me.email)) return tooMany(c)
  const { code } = await c.req.json<{ code?: string }>().catch(() => ({ code: undefined }))
  const row = await c.env.DB.prepare('SELECT secret, last_step FROM admin_totp WHERE email = ?').bind(me.email).first<{ secret: string; last_step: number }>()
  if (!row) return c.json({ error: 'no_app', message: 'No authenticator app is set up. Use your passkey or a backup code.' }, 400)
  const step = await matchStep(row.secret, code ?? '')
  // A code already used (or an older one) is refused, so a code someone saw can't be used again.
  const claimed =
    step !== null && step > row.last_step
      ? await c.env.DB.prepare('UPDATE admin_totp SET last_step = ?, last_used_at = ? WHERE email = ? AND last_step < ?').bind(step, nowSec(), me.email, step).run()
      : null
  if (!claimed?.meta.changes) {
    await countWrong(c.env, me.email)
    return wrong(c)
  }
  await confirmed(c, 'authenticator app')
  return c.json({ ok: true })
}

/** Removes the app. Only when a passkey is left, so there's always a way to sign in. */
export async function totpRemove(c: Context<App>) {
  const me = c.get('me')
  const keys = await c.env.DB.prepare('SELECT count(*) n FROM admin_passkeys WHERE email = ?').bind(me.email).first<{ n: number }>()
  if ((keys?.n ?? 0) === 0) return c.json({ error: 'last_method', message: 'Add a passkey before removing your authenticator app.' }, 400)
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM admin_totp WHERE email = ?').bind(me.email),
    c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, created_at) VALUES (?, ?, ?, ?)').bind(me.email, 'totp.removed', me.email, nowSec()),
  ])
  return c.json({ ok: true })
}
