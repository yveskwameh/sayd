import { createMiddleware } from 'hono/factory'
import { getCookie } from 'hono/cookie'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { App } from './env'

// Every /api request must carry a valid Cloudflare Access token, and the email in it must be
// on ADMIN_EMAILS. Access already blocks everyone else at the edge; this is the second lock,
// so the API stays closed even if the Access policy is changed by mistake.

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null
let jwksFor = ''

export const requireAdmin = createMiddleware<App>(async (c, next) => {
  const env = c.env
  const admins = env.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  const url = new URL(c.req.url)

  if (env.DEV_NO_ACCESS === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) {
    c.set('email', admins[0] ?? 'dev@localhost')
    return next()
  }

  const token = c.req.header('Cf-Access-Jwt-Assertion') ?? getCookie(c, 'CF_Authorization')
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return c.json({ error: 'Not signed in' }, 401)

  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`
  if (!jwks || jwksFor !== issuer) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`))
    jwksFor = issuer
  }
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience: env.ACCESS_AUD })
    const email = String(payload.email ?? '').toLowerCase()
    if (!admins.includes(email)) return c.json({ error: 'Not an admin' }, 403)
    c.set('email', email)
  } catch {
    return c.json({ error: 'Sign-in expired' }, 401)
  }
  return next()
})
