import type { Env } from './env'
import type { Service } from '../shared/types'

// Live checks for each service Sayd depends on. A reply below 500 counts as reachable: the
// provider APIs answer 401 without a key, which still proves they are up. Slow from 1.5 s.
// Results are kept for a minute so opening the dashboard repeatedly doesn't hammer anything.

const SLOW_MS = 1500
const TIMEOUT_MS = 5000
let cache: { at: number; list: Service[] } | null = null

async function timed(name: string, run: () => Promise<Response | void>): Promise<Service> {
  const t0 = Date.now()
  try {
    const res = await Promise.race([
      run(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
    ])
    const ms = Date.now() - t0
    if (res && res.status >= 500) return { name, status: 'down', ms, note: `Error ${res.status}` }
    return { name, status: ms >= SLOW_MS ? 'slow' : 'up', ms }
  } catch (e) {
    return { name, status: 'down', ms: null, note: e instanceof Error && e.message === 'timeout' ? 'No answer in 5 s' : 'Unreachable' }
  }
}

// Try the service binding first (Worker to Worker on the same account), then the public address.
async function viaBinding(binding: Fetcher | undefined, base: string, path: string) {
  if (binding) {
    try {
      return await binding.fetch(new Request(`https://internal${path}`))
    } catch {
      /* fall through to the public address */
    }
  }
  return fetch(base + path, { redirect: 'manual' })
}

export async function checkServices(env: Env, local = false): Promise<Service[]> {
  // Local screenshots only (localhost with DEV_SAMPLE_SERVICES=1): the dev container can't reach the real services.
  if (local && env.DEV_SAMPLE_SERVICES === '1') return SAMPLE
  if (cache && Date.now() - cache.at < 60_000) return cache.list
  const list = await Promise.all([
    timed('Backend', async () => {
      const r = await viaBinding(env.BACKEND, env.BACKEND_URL, '/health')
      if (r.status !== 200) return new Response(null, { status: 503 })
      return r
    }),
    timed('Website', () => viaBinding(env.WEB, env.SITE_URL, '/')),
    timed('Database', async () => {
      await env.DB.prepare('SELECT 1').first()
    }),
    timed('Groq', () => fetch('https://api.groq.com/openai/v1/models')),
    timed('Payments', () => fetch('https://api.polar.sh/v1/products/')),
    timed('Email', () => fetch('https://api.resend.com/domains')),
  ])
  list.push({ name: 'Workers AI', status: 'unchecked', ms: null, note: 'Checked once the backend reports it' })
  cache = { at: Date.now(), list }
  return list
}

const SAMPLE: Service[] = [
  { name: 'Backend', status: 'up', ms: 182 },
  { name: 'Website', status: 'up', ms: 41 },
  { name: 'Database', status: 'up', ms: 9 },
  { name: 'Groq', status: 'slow', ms: 1620 },
  { name: 'Payments', status: 'up', ms: 310 },
  { name: 'Email', status: 'up', ms: 220 },
  { name: 'Workers AI', status: 'unchecked', ms: null },
]
