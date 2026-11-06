import { Hono } from 'hono'
import type { App } from './env'
import { changePassword, finishCode, jsonOnly, need, ownerOnly, requireSignIn, signInWithPassword, signOut, startCode } from './auth'
import { getTeam, invite, remove, resend, setAccess } from './team'
import { checkFounders, emails, founders, infrastructure, money, usage } from './sections'
import { getOverview } from './overview'
import { changePrice, getPricing } from './pricing'
import { addService, getFinance, personCost, removeService, saveSetting, updateService } from './finance'
import { getUser, listUsers, setTestAccount } from './users'
import { nowSec, parseTz, weekStart } from './time'
import type { UserFilter } from '../shared/types'

// sayd-admin: serves the dashboard (static assets, single-page app) and its API under /api.
// Phase 1 is read-only, apart from the team and prices (owners only, each change written to admin_audit).

const api = new Hono<App>().basePath('/api')

// An unexpected error says what went wrong, so the screen can show it (signed-in people only reach these routes).
api.onError((err, c) => {
  console.log(JSON.stringify({ event: 'admin_error', path: c.req.path, message: String(err?.message ?? err).slice(0, 300) }))
  return c.json({ error: 'server_error', message: `Something went wrong on the server: ${String(err?.message ?? err).slice(0, 200)}` }, 500)
})

api.use('*', async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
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

// Team: owners only
api.get('/team', ownerOnly, async (c) => c.json(await getTeam(c)))
api.post('/team', ownerOnly, invite)
api.post('/team/:id/resend', ownerOnly, resend)
api.patch('/team/:id', ownerOnly, setAccess)
api.delete('/team/:id', ownerOnly, remove)

api.get('/money', need('money'), async (c) => c.json(await money(c)))
api.get('/founders', need('founders'), async (c) => c.json(await founders(c)))
api.post('/founders/check', ownerOnly, checkFounders)
api.get('/infrastructure', need('infrastructure'), async (c) => c.json(await infrastructure(c)))
api.get('/usage', need('usage'), async (c) => c.json(await usage(c)))
api.get('/emails', need('emails'), async (c) => c.json(await emails(c)))
// Pricing: anyone with Money can look; only owners change a price.
api.get('/pricing', need('money'), async (c) => c.json(await getPricing(c)))
api.post('/pricing', ownerOnly, changePrice)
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

const FILTERS: UserFilter[] = ['all', 'free', 'pro', 'founder', 'limit', 'week', 'test']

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
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, NULL, ?)')
    .bind(c.get('me').email, on ? 'user.marked_test' : 'user.unmarked_test', user.email, nowSec())
    .run()
  return c.json({ ok: true })
})

api.all('*', (c) => c.json({ error: 'Not found' }, 404))

export default {
  fetch(req, env, ctx) {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/api/')) return api.fetch(req, env, ctx)
    return env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<App['Bindings']>
