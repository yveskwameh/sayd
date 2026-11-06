// Web push for alerts (Yves, 6 Nov 2026): notifications on the dashboard installed on his iPhone home screen
// (iOS 16.4 and later) and in desktop browsers. Shared by the backend (alerts, digest) and the dashboard Worker
// (health check, test). Standard Web Push: VAPID (RFC 8292) to say who sends, and the payload encrypted with
// aes128gcm (RFC 8291) so only the subscribed device can read it. Uses only the Web Crypto API, no packages.
//
// The VAPID keys are made once by the dashboard and kept in D1 settings (vapid_public, vapid_private), so there
// is no secret to set by hand. They only allow sending notifications to the devices saved in push_subscriptions.

export type PushPayload = { title: string; body: string; url?: string; tag?: string }
export type Subscription = { endpoint: string; p256dh: string; auth: string }
// The few D1 calls used here, so this file also type-checks where D1's types aren't loaded.
type Stmt = { bind(...v: unknown[]): Stmt; all<T>(): Promise<{ results: T[] }>; run(): Promise<unknown> }
type Db = { prepare(sql: string): Stmt; batch(s: Stmt[]): Promise<unknown> }

const enc = new TextEncoder()

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromB64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(pad)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data as BufferSource))
}

/** Makes a new VAPID key pair: the public key as the browser wants it (base64url, 65 bytes), the private one as JWK. */
export async function makeVapidKeys(): Promise<{ publicKey: string; privateJwk: string }> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const raw = (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  return { publicKey: b64url(raw), privateJwk: JSON.stringify(jwk) }
}

/** Reads the VAPID keys from settings, making them on first use. */
export async function vapidKeys(db: Db, create = false): Promise<{ publicKey: string; privateJwk: string } | null> {
  const read = async () => {
    const rows = await db.prepare("SELECT key, value FROM settings WHERE key IN ('vapid_public', 'vapid_private')").all<{ key: string; value: string }>()
    const pub = rows.results.find((r) => r.key === 'vapid_public')?.value
    const priv = rows.results.find((r) => r.key === 'vapid_private')?.value
    return pub && priv ? { publicKey: pub, privateJwk: priv } : null
  }
  const found = await read().catch(() => null)
  if (found || !create) return found
  const k = await makeVapidKeys()
  const t = Math.floor(Date.now() / 1000)
  // INSERT OR IGNORE: if two requests make keys at once, the first pair wins and both read it back.
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('vapid_public', ?, ?)").bind(k.publicKey, t),
    db.prepare("INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('vapid_private', ?, ?)").bind(k.privateJwk, t),
  ])
  return read()
}

/** The Authorization header: a 12-hour ES256 token for the push service's origin, signed with the VAPID key. */
export async function vapidHeader(endpoint: string, keys: { publicKey: string; privateJwk: string }, subject: string): Promise<string> {
  const aud = new URL(endpoint).origin
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64url(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })))
  const key = await crypto.subtle.importKey('jwk', JSON.parse(keys.privateJwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  // Web Crypto returns the raw r||s signature, which is what a JWT wants.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`) as BufferSource)
  return `vapid t=${header}.${claims}.${b64url(sig)}, k=${keys.publicKey}`
}

/** Encrypts one message for one subscription (RFC 8291, aes128gcm, a single record). */
export async function encryptPayload(sub: Subscription, plaintext: Uint8Array): Promise<Uint8Array> {
  const uaPublic = fromB64url(sub.p256dh)
  const authSecret = fromB64url(sub.auth)
  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', local.publicKey)) as ArrayBuffer)
  const uaKey = await crypto.subtle.importKey('raw', uaPublic as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as never, local.privateKey, 256))

  // IKM = HKDF(auth secret, ECDH secret, "WebPush: info" || 0 || ua_public || as_public)
  const prkKey = await hmac(authSecret, ecdh)
  const ikm = await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])))
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const prk = await hmac(salt, ikm)
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16)
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12)

  const aes = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt'])
  // The last (and only) record ends with the 0x02 padding delimiter.
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, aes, concat(plaintext, new Uint8Array([2])) as BufferSource))
  const rs = new Uint8Array([0, 0, 16, 0]) // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher)
}

/** Sends one notification. Returns the push service's HTTP status (201 is sent; 404 or 410 means the device is gone). */
export async function sendPush(
  sub: Subscription,
  payload: PushPayload,
  keys: { publicKey: string; privateJwk: string },
  subject = 'mailto:hello@getsayd.xyz',
): Promise<number> {
  const body = await encryptPayload(sub, enc.encode(JSON.stringify(payload)))
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(sub.endpoint, keys, subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
      ...(payload.tag ? { Topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) } : {}),
    },
    body: body as BodyInit,
  })
  return res.status
}

/**
 * Sends to every saved device (or one admin's devices). Devices the push service says are gone are removed.
 * Returns how many devices accepted it. Never throws.
 */
export async function pushAll(db: Db, payload: PushPayload, onlyEmail?: string): Promise<number> {
  try {
    const keys = await vapidKeys(db)
    if (!keys) return 0
    const subs = await db
      .prepare(`SELECT endpoint, p256dh, auth FROM push_subscriptions${onlyEmail ? ' WHERE member_email = ?' : ''}`)
      .bind(...(onlyEmail ? [onlyEmail] : []))
      .all<Subscription>()
    let ok = 0
    const t = Math.floor(Date.now() / 1000)
    for (const s of subs.results) {
      const status = await sendPush(s, payload, keys).catch(() => 0)
      if (status >= 200 && status < 300) {
        ok++
        await db.prepare('UPDATE push_subscriptions SET last_ok_at = ?, failures = 0 WHERE endpoint = ?').bind(t, s.endpoint).run()
      } else if (status === 404 || status === 410) {
        await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(s.endpoint).run()
      } else {
        await db.prepare('UPDATE push_subscriptions SET failures = failures + 1 WHERE endpoint = ?').bind(s.endpoint).run()
      }
    }
    return ok
  } catch {
    return 0
  }
}
