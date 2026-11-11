// Passwords and tokens for team members. PBKDF2-SHA256 with a random salt (the strongest key derivation
// the Workers runtime offers; it allows at most 100,000 iterations). Tokens are stored only as SHA-256 hashes.

const enc = new TextEncoder()
const ITERATIONS = 100_000

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export function randomBytes(n: number) {
  return crypto.getRandomValues(new Uint8Array(n))
}

/**
 * With ADMIN_PEPPER (a Worker secret, security plan item 5, 11 Nov 2026) the password is first run through an HMAC
 * with that secret, so a copied database alone can't be used to guess passwords. Such hashes start with "p1$".
 * Hashes made before the pepper keep working and are replaced on the next sign-in.
 */
async function peppered(password: string, pepper: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(password))))
}

export async function hashPassword(password: string, saltB64?: string, pepper?: string) {
  const salt = saltB64 ? fromB64(saltB64) : randomBytes(16)
  const input = pepper ? await peppered(password, pepper) : password
  const key = await crypto.subtle.importKey('raw', enc.encode(input), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256)
  return { hash: (pepper ? 'p1$' : '') + b64(new Uint8Array(bits)), salt: b64(salt) }
}

/** True for a hash made without the pepper, while a pepper is set: it should be replaced. */
export const needsRehash = (hash: string, pepper?: string) => !!pepper && !hash.startsWith('p1$')

/** Compares in constant time, so the answer's timing gives nothing away. */
export async function checkPassword(password: string, hash: string, salt: string, pepper?: string) {
  const withPepper = hash.startsWith('p1$')
  if (withPepper && !pepper) return false
  const got = fromB64((await hashPassword(password, salt, withPepper ? pepper : undefined)).hash.replace(/^p1\$/, ''))
  const want = fromB64(hash.replace(/^p1\$/, ''))
  if (got.length !== want.length) return false
  let diff = 0
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i]
  return diff === 0
}

/** A temporary password that is easy to type: four groups of four, no look-alike characters (0/O, 1/l/I). */
export function temporaryPassword() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
  const limit = 256 - (256 % chars.length)
  const out: string[] = []
  while (out.length < 16) {
    for (const b of randomBytes(32)) if (b < limit && out.length < 16) out.push(chars[b % chars.length])
  }
  return [0, 4, 8, 12].map((i) => out.slice(i, i + 4).join('')).join('-')
}

export function randomToken() {
  return b64(randomBytes(32)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function sha256(text: string) {
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text))))
}

export function randomId() {
  return randomToken().slice(0, 16)
}
