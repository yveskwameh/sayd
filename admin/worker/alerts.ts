import type { Context } from 'hono'
import type { App, Env } from './env'
import { nowSec } from './time'
import { pushAll, vapidKeys } from '../shared/webpush'
import { ALERT_KINDS, type AlertKind, type Alerts } from '../shared/types'

// Alerts screen (owners only): which alerts are on, the morning digest's hour, the devices that get push
// notifications, a test, and the recent alerts. The backend runs the checks and sends; this Worker also runs the
// server health check every 5 minutes (a backend that is down can't report itself).

const settingsOf = async (env: Env, keys: string[]) => {
  const rows = await env.DB.prepare(`SELECT key, value FROM settings WHERE key IN (${keys.map(() => '?').join(',')})`)
    .bind(...keys)
    .all<{ key: string; value: string }>()
    .catch(() => null)
  return (k: string) => rows?.results.find((r) => r.key === k)?.value ?? null
}

async function put(env: Env, key: string, value: string) {
  await env.DB.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
  )
    .bind(key, value, nowSec())
    .run()
}

async function audit(c: Context<App>, action: string, target: string, detail?: unknown) {
  await c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(c.get('me').email, action, target, detail === undefined ? null : JSON.stringify(detail), nowSec())
    .run()
}

export async function getAlerts(c: Context<App>): Promise<Alerts> {
  const env = c.env
  const me = c.get('me')
  const keys = await vapidKeys(env.DB, true)
  const get = await settingsOf(env, ['alerts_off', 'digest_hour_utc', 'ai_budget_cents'])
  const off = (get('alerts_off') ?? '').split(',')
  const [devices, log, emailTo] = await Promise.all([
    env.DB.prepare('SELECT endpoint, label, member_email, created_at, last_ok_at FROM push_subscriptions ORDER BY created_at DESC')
      .all<{ endpoint: string; label: string | null; member_email: string; created_at: number; last_ok_at: number | null }>()
      .catch(() => ({ results: [] })),
    env.DB.prepare('SELECT kind, title, body, emailed, pushed, created_at FROM alerts_log ORDER BY created_at DESC LIMIT 25')
      .all<{ kind: string; title: string; body: string; emailed: number; pushed: number; created_at: number }>()
      .catch(() => ({ results: [] })),
    env.ADMIN_RPC?.alertsTo().catch(() => null) ?? null,
  ])
  return {
    emailTo: emailTo ?? null,
    vapidPublicKey: keys?.publicKey ?? '',
    on: Object.fromEntries(ALERT_KINDS.map((k) => [k, !off.includes(k)])) as Record<AlertKind, boolean>,
    digestHourUtc: Number(get('digest_hour_utc') ?? '8'),
    devices: devices.results.map((d) => ({
      endpoint: d.endpoint,
      label: d.label,
      createdAt: d.created_at,
      lastOkAt: d.last_ok_at,
      mine: d.member_email === me.email,
    })),
    log: log.results.map((l) => ({ kind: l.kind, title: l.title, body: l.body, emailed: !!l.emailed, pushed: l.pushed, createdAt: l.created_at })),
    budgetSet: !!Number(get('ai_budget_cents')),
  }
}

/** Switch one alert on or off, or change the digest's hour (UTC). */
export async function saveAlertSetting(c: Context<App>) {
  const body = await c.req.json<{ kind?: string; on?: boolean; digestHourUtc?: number }>().catch(() => ({}) as Record<string, never>)
  if (typeof body.digestHourUtc === 'number') {
    const h = Math.round(body.digestHourUtc)
    if (h < 0 || h > 23) return c.json({ error: 'bad_request', message: 'Pick an hour from 0 to 23.' }, 400)
    await put(c.env, 'digest_hour_utc', String(h))
    await audit(c, 'alerts.digest_hour', 'digest', { hourUtc: h })
    return c.json({ ok: true })
  }
  if (!ALERT_KINDS.includes(body.kind as AlertKind) || typeof body.on !== 'boolean')
    return c.json({ error: 'bad_request', message: 'Say which alert, on or off.' }, 400)
  const get = await settingsOf(c.env, ['alerts_off'])
  const off = new Set((get('alerts_off') ?? '').split(',').filter(Boolean))
  if (body.on) off.delete(body.kind!)
  else off.add(body.kind!)
  await put(c.env, 'alerts_off', [...off].join(','))
  await audit(c, body.on ? 'alerts.on' : 'alerts.off', body.kind!)
  return c.json({ ok: true })
}

/** Saves this browser's push subscription (from PushManager.subscribe). */
export async function addDevice(c: Context<App>) {
  const b = await c.req.json<{ endpoint?: string; keys?: { p256dh?: string; auth?: string }; label?: string }>().catch(() => ({}) as Record<string, never>)
  const ok = typeof b.endpoint === 'string' && /^https:\/\//.test(b.endpoint) && b.endpoint.length < 1000 && b.keys?.p256dh && b.keys?.auth
  if (!ok) return c.json({ error: 'bad_request', message: "This browser didn't give a push address." }, 400)
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, member_email, label, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, member_email = excluded.member_email, label = excluded.label, failures = 0`,
  )
    .bind(b.endpoint, b.keys!.p256dh, b.keys!.auth, c.get('me').email, (b.label ?? '').slice(0, 60) || null, nowSec())
    .run()
  await audit(c, 'alerts.device_added', (b.label ?? 'device').slice(0, 60))
  return c.json({ ok: true })
}

export async function removeDevice(c: Context<App>) {
  const b = await c.req.json<{ endpoint?: string }>().catch(() => ({}) as Record<string, never>)
  if (!b.endpoint) return c.json({ error: 'bad_request', message: 'Which device?' }, 400)
  const row = await c.env.DB.prepare('SELECT label FROM push_subscriptions WHERE endpoint = ?').bind(b.endpoint).first<{ label: string | null }>()
  await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(b.endpoint).run()
  if (row) await audit(c, 'alerts.device_removed', row.label ?? 'device')
  return c.json({ ok: true })
}

/** A test notification to this person's devices, a test email, or the digest straight away. */
export async function testAlert(c: Context<App>) {
  const b = await c.req.json<{ what?: string }>().catch(() => ({}) as Record<string, never>)
  if (b.what === 'push') {
    const sent = await pushAll(
      c.env.DB,
      { title: 'Test from Sayd', body: 'Notifications work on this device. Real alerts say what happened and open the right screen.', url: '/alerts', tag: 'test' },
      c.get('me').email,
    )
    return c.json({ sent })
  }
  if (!c.env.ADMIN_RPC) return c.json({ error: 'unavailable', message: "The dashboard can't reach Sayd's server right now." }, 503)
  const ok = await c.env.ADMIN_RPC.testAlert(b.what === 'digest' ? 'digest' : 'alert')
  return c.json({ sent: ok ? 1 : 0 })
}

// MARK: Health check (cron, every 5 minutes)

/** Checks the backend's /health. Three failures in a row send an alert (push from here, email if the backend can); recovery sends another. */
export async function healthCheck(env: Env): Promise<void> {
  let ok = false
  let why = ''
  try {
    const res = await fetch(`${env.BACKEND_URL}/health`, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'sayd-admin health check' } })
    ok = res.ok && ((await res.json().catch(() => null)) as { ok?: boolean } | null)?.ok === true
    if (!ok) why = `It answered with ${res.status}.`
  } catch (e) {
    why = String((e as Error)?.name === 'TimeoutError' ? 'It took more than 8 seconds to answer.' : "It couldn't be reached.")
  }
  const get = await settingsOf(env, ['health_fails', 'health_down_since', 'alerts_off'])
  const fails = Number(get('health_fails') ?? '0')
  const downSince = Number(get('health_down_since') ?? '0')
  const on = !(get('alerts_off') ?? '').split(',').includes('health')

  if (ok) {
    if (fails) await put(env, 'health_fails', '0')
    if (downSince) {
      await put(env, 'health_down_since', '0')
      const mins = Math.max(1, Math.round((nowSec() - downSince) / 60))
      if (on) await send(env, false, `Sign-in and the cloud work again, after about ${mins} minutes.`)
    }
    return
  }
  await put(env, 'health_fails', String(fails + 1))
  if (fails + 1 === 3 && !downSince) {
    await put(env, 'health_down_since', String(nowSec() - 10 * 60))
    if (on) await send(env, true, `${env.BACKEND_URL}/health didn't answer 3 checks in a row. ${why} Sign-in and the cloud may be offline; dictation keeps working on each Mac.`)
  }
}

async function send(env: Env, down: boolean, detail: string) {
  const title = down ? "Sayd's server isn't answering" : "Sayd's server is back"
  const pushed = await pushAll(env.DB, { title, body: detail, url: '/infrastructure', tag: 'health' })
  // The backend sends the email when it can (and logs both); if it's down, this Worker logs the push alone.
  const emailed = await env.ADMIN_RPC?.healthEmail(down, detail, pushed).catch(() => false)
  if (!emailed) {
    await env.DB.prepare("INSERT INTO alerts_log (kind, dedupe, title, body, emailed, pushed, created_at) VALUES ('health', ?, ?, ?, 0, ?, ?)")
      .bind(String(Date.now()), title, detail, pushed, nowSec())
      .run()
      .catch(() => null)
  }
}
