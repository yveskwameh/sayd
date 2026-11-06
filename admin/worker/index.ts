import { Hono } from 'hono'
import type { App } from './env'
import { finishSignIn, requireAdmin, signOut, startSignIn } from './auth'
import { getOverview } from './overview'
import { getUser, listUsers } from './users'
import { nowSec, parseTz, weekStart } from './time'
import type { UserFilter } from '../shared/types'

// sayd-admin: serves the dashboard (static assets, single-page app) and its API under /api.
// Phase 1 is read-only: nothing here writes to the database.

const api = new Hono<App>().basePath('/api')

api.use('*', async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
})
// Signing in and out happen before the admin check.
api.post('/auth/start', startSignIn)
api.post('/auth/verify', finishSignIn)
api.post('/auth/signout', signOut)

api.use('*', requireAdmin)

api.get('/me', (c) => c.json({ email: c.get('email') }))

api.get('/overview', async (c) => {
  const host = new URL(c.req.url).hostname
  const local = host === 'localhost' || host === '127.0.0.1'
  return c.json(await getOverview(c.env, c.get('email'), parseTz(c.req.query('tz')), local))
})

const FILTERS: UserFilter[] = ['all', 'free', 'pro', 'founder', 'limit', 'week']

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
  return user ? c.json(user) : c.json({ error: 'No such user' }, 404)
})

api.all('*', (c) => c.json({ error: 'Not found' }, 404))

export default {
  fetch(req, env, ctx) {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/api/')) return api.fetch(req, env, ctx)
    return env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<App['Bindings']>
