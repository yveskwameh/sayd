import { Hono } from 'hono'
import type { App } from './env'
import { changePassword, finishCode, jsonOnly, need, ownerOnly, requireSignIn, signInWithPassword, signOut, startCode } from './auth'
import { getTeam, invite, remove, resend, setAccess } from './team'
import { totpEnable, totpRemove, totpSetup, totpVerify } from './totp'
import { listPasskeys, loginOptions, loginVerify, registerOptions, registerVerify, removePasskey, renewBackupCodes, resetMemberPasskeys, tidyPasskeyRows, useBackupCode } from './passkeys'
import { checkFounders, emails, founders, infrastructure, money, usage } from './sections'
import { getOverview } from './overview'
import { changePlaces, changePrice, getPricing } from './pricing'
import { addCode, addProCode, getCodes, turnOffCode, turnOffProCode } from './codes'
import { addService, getFinance, personCost, removeService, saveSetting, updateService } from './finance'
import { getUser, listUsers, runUserAction, saveNote, setTestAccount } from './users'
import { feedbackPage, setFeedbackDone } from './feedback'
import { sampleOrders } from './samples'
import { addDevice, getAlerts, healthCheck, removeDevice, saveAlertSetting, testAlert } from './alerts'
import { nowSec, parseTz, weekStart } from './time'
import type { UserActionRequest, UserFilter, UserOrders } from '../shared/types'

// sayd-admin: serves the dashboard (static assets, single-page app) and its API under /api.
// Owners change the team, prices, costs, accounts and alerts; every change is written to admin_audit.

const api = new Hono<App>().basePath('/api')

// An unexpected error says what went wrong, so the screen can show it (signed-in people only reach these routes).
// The details stay in the Worker's logs, not on screen (security plan item 9): the reference finds them.
api.onError((err, c) => {
  const ref = crypto.randomUUID().slice(0, 8)
  console.log(JSON.stringify({ event: 'admin_error', ref, path: c.req.path, message: String(err?.message ?? err).slice(0, 300) }))
  return c.json({ error: 'server_error', message: `Something went wrong on the server. Try again. (Reference ${ref})` }, 500)
})

api.use('*', async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
  c.header('X-Robots-Tag', 'noindex, nofollow')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'DENY')
  c.header('Referrer-Policy', 'no-referrer')
})

// Sign-in tries per address (security plan item 15): 10 a minute, so passwords and codes can't be guessed fast.
const LIMITED = ['/api/auth/code/start', '/api/auth/code/verify', '/api/auth/password', '/api/auth/backup-code', '/api/auth/totp/verify', '/api/auth/totp/enable']
api.use('/auth/*', async (c, next) => {
  if (c.env.RL_ADMIN && LIMITED.includes(c.req.path)) {
    const ip = c.req.header('cf-connecting-ip') ?? 'unknown'
    const { success } = await c.env.RL_ADMIN.limit({ key: `admin-auth:${ip}` }).catch(() => ({ success: true }))
    if (!success) return c.json({ error: 'rate_limited', message: 'Too many tries from your network. Wait a minute and try again.' }, 429)
  }
  return next()
})
api.use('*', jsonOnly)

// Signing in and out happen before the sign-in check.
api.post('/auth/code/start', startCode)
api.post('/auth/code/verify', finishCode)
api.post('/auth/password', signInWithPassword)
api.post('/auth/signout', signOut)

api.use('*', requireSignIn)

api.get('/me', (c) => {
  const { id: _id, ...me } = c.get('me')
  return c.json(me)
})
api.post('/auth/password/change', changePassword)

// The second sign-in step: passkeys and backup codes (worker/passkeys.ts).
api.post('/auth/passkey/register/options', registerOptions)
api.post('/auth/passkey/register/verify', registerVerify)
api.post('/auth/passkey/login/options', loginOptions)
api.post('/auth/passkey/login/verify', loginVerify)
api.post('/auth/backup-code', useBackupCode)
// Or an authenticator app (worker/totp.ts, 21 Nov 2026).
api.post('/auth/totp/setup', totpSetup)
api.post('/auth/totp/enable', totpEnable)
api.post('/auth/totp/verify', totpVerify)
api.delete('/account/totp', totpRemove)
api.get('/account/passkeys', async (c) => c.json(await listPasskeys(c)))
api.delete('/account/passkeys/:id', removePasskey)
api.post('/account/backup-codes', renewBackupCodes)

// Team: owners only
api.get('/team', ownerOnly, async (c) => c.json(await getTeam(c)))
api.post('/team', ownerOnly, invite)
api.post('/team/:id/resend', ownerOnly, resend)
api.patch('/team/:id', ownerOnly, setAccess)
api.delete('/team/:id', ownerOnly, remove)
api.post('/team/:id/passkeys/reset', ownerOnly, resetMemberPasskeys)

api.get('/money', need('money'), async (c) => c.json(await money(c)))
api.get('/founders', need('founders'), async (c) => c.json(await founders(c)))
api.post('/founders/check', ownerOnly, checkFounders)
api.get('/infrastructure', need('infrastructure'), async (c) => c.json(await infrastructure(c)))
api.get('/usage', need('usage'), async (c) => c.json(await usage(c)))
api.get('/emails', ownerOnly, async (c) => c.json(await emails(c)))
// Pricing: anyone with Money can look; only owners change a price.
api.get('/pricing', need('money'), async (c) => c.json(await getPricing(c)))
api.post('/pricing', ownerOnly, changePrice)
api.post('/pricing/places', ownerOnly, changePlaces)
api.get('/codes', need('money'), async (c) => c.json(await getCodes(c)))
api.post('/codes', ownerOnly, addCode)
api.post('/codes/:id/off', ownerOnly, turnOffCode)
api.post('/pro-codes', ownerOnly, addProCode)
api.post('/pro-codes/:id/off', ownerOnly, turnOffProCode)
// Finance: costs and profit. Anyone with Money can look; owners change services and settings.
api.get('/finance', need('money'), async (c) => c.json(await getFinance(c)))
api.post('/finance/services', ownerOnly, addService)
api.patch('/finance/services/:id', ownerOnly, updateService)
api.delete('/finance/services/:id', ownerOnly, removeService)
api.post('/finance/settings', ownerOnly, saveSetting)

api.use('/users', need('users'))
api.use('/users/*', need('users'))

api.get('/overview', need('overview'), async (c) => {
  const host = new URL(c.req.url).hostname
  const local = host === 'localhost' || host === '127.0.0.1'
  const me = c.get('me')
  const o = await getOverview(c.env, me.name, parseTz(c.req.query('tz')), local)
  // Money figures only for people given Money.
  if (!me.access.includes('money')) {
    o.money = null
    o.founders.revenueCents = null
    o.mrrHistory = []
  }
  return c.json(o)
})

const FILTERS: UserFilter[] = ['all', 'free', 'pro', 'founder', 'limit', 'week', 'test', 'deleted']

api.get('/users', async (c) => {
  const f = c.req.query('filter') as UserFilter
  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200)
  const offset = Math.max(Number(c.req.query('offset')) || 0, 0)
  return c.json(
    await listUsers(c.env, {
      filter: FILTERS.includes(f) ? f : 'all',
      q: (c.req.query('q') ?? '').slice(0, 100),
      limit,
      offset,
      weekStart: weekStart(nowSec(), parseTz(c.req.query('tz'))),
    }),
  )
})

api.get('/users/:id', async (c) => {
  const user = await getUser(c.env, c.req.param('id'))
  if (!user) return c.json({ error: 'No such user' }, 404)
  // What this person costs, only for people who can see money.
  if (c.get('me').access.includes('money')) user.cost = await personCost(c, user.id)
  return c.json(user)
})

// Owners only: mark or unmark a test account. Written to the Team history.
api.post('/users/:id/test', ownerOnly, async (c) => {
  const { on } = await c.req.json<{ on?: boolean }>().catch(() => ({ on: undefined }))
  if (typeof on !== 'boolean') return c.json({ error: 'bad_request', message: 'Say on or off.' }, 400)
  const user = await setTestAccount(c.env, c.req.param('id'), on)
  if (!user) return c.json({ error: 'No such user' }, 404)
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(c.get('me').email, on ? 'user.marked_test' : 'user.unmarked_test', user.email, JSON.stringify({ userId: c.req.param('id') }), nowSec())
    .run()
  return c.json({ ok: true })
})

// Owners only: give Pro, set this week's words, edit, sign out everywhere, suspend, delete. Each needs a reason.
api.post('/users/:id/action', ownerOnly, async (c) => {
  const body = await c.req.json<UserActionRequest>().catch(() => null)
  if (!body || typeof body !== 'object') return c.json({ error: 'bad_request', message: 'Say which action.' }, 400)
  const res = await runUserAction(c.env, c.get('me').email, c.req.param('id'), body)
  if ('error' in res) return c.json({ error: 'refused', message: res.error }, (res.status ?? 400) as 400)
  return c.json(res)
})

// Every order a person has, across Google Play, Polar and (later) the App Store, from the backend (storebilling.ts).
api.get('/users/:id/orders', need('money'), async (c) => {
  if (c.env.DEV_SAMPLE_SERVICES === '1') return c.json(sampleOrders(c.req.param('id')))
  const unreachable = { orders: [], problems: ["The dashboard can't reach Sayd's server for orders right now. Try again in a moment."] } satisfies UserOrders
  if (!c.env.ADMIN_RPC?.userOrders) return c.json(unreachable)
  try {
    return c.json(await c.env.ADMIN_RPC.userOrders(c.req.param('id')))
  } catch {
    return c.json(unreachable)
  }
})

// Owners only: the team's note about one person (the Notes tab).
api.put('/users/:id/note', ownerOnly, async (c) => {
  const { body } = await c.req.json<{ body?: string }>().catch(() => ({ body: undefined }))
  if (typeof body !== 'string') return c.json({ error: 'bad_request', message: 'Send the note.' }, 400)
  const res = await saveNote(c.env, c.get('me').email, c.req.param('id'), body)
  if ('error' in res) return c.json({ error: 'refused', message: res.error }, 400)
  return c.json(res)
})

// Feedback from the apps (option B, Results): totals, charts and every message.
api.get('/feedback', need('users'), async (c) => {
  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200)
  const offset = Math.max(Number(c.req.query('offset')) || 0, 0)
  return c.json(await feedbackPage(c.env, { range: c.req.query('range') ?? '8w', platform: c.req.query('platform') ?? 'all', status: c.req.query('status') ?? 'all', limit, offset }))
})
api.post('/feedback/:id/done', ownerOnly, async (c) => {
  const { done } = await c.req.json<{ done?: boolean }>().catch(() => ({ done: undefined }))
  const ok = await setFeedbackDone(c.env, c.get('me').email, c.req.param('id'), done !== false)
  return ok ? c.json({ ok: true }) : c.json({ error: 'not_found', message: 'That message no longer exists.' }, 404)
})

// Alerts (owners only): which are on, the digest hour, devices for push, a test.
api.get('/alerts', ownerOnly, async (c) => c.json(await getAlerts(c)))
api.post('/alerts/settings', ownerOnly, saveAlertSetting)
api.post('/alerts/devices', ownerOnly, addDevice)
api.delete('/alerts/devices', ownerOnly, removeDevice)
api.post('/alerts/test', ownerOnly, testAlert)

api.all('*', (c) => c.json({ error: 'Not found' }, 404))

export default {
  fetch(req, env, ctx) {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/api/')) return api.fetch(req, env, ctx)
    return env.ASSETS.fetch(req)
  },
  // Every 5 minutes: is the backend answering? (wrangler.jsonc triggers)
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(healthCheck(env))
    ctx.waitUntil(tidyPasskeyRows(env).catch(() => null))
  },
} satisfies ExportedHandler<App['Bindings']>
