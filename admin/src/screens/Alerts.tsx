import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { api } from '../api'
import { Icon, type IconName } from '../ui/icons'
import { ago, plural } from '../ui/format'
import { ALERT_INFO, ALERT_KINDS, type AlertKind, type Alerts } from '../../shared/types'

// Alerts (owners only, phase 2, Yves 6 Nov 2026): where alerts go (email, and push notifications on this phone or
// computer, from the fal and Cofounder settings screens), one switch per alert with a line saying when it fires
// (from Buffer), the morning digest's time, and what was sent recently.

const fromB64url = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}

/** "iPhone", "Mac, Chrome": enough to tell devices apart in the list. */
function deviceLabel() {
  const ua = navigator.userAgent
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Computer'
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  const installed = window.matchMedia('(display-mode: standalone)').matches
  return installed ? `${device}, home screen app` : browser ? `${device}, ${browser}` : device
}

type PushState = 'loading' | 'unsupported' | 'ios-install' | 'blocked' | 'off' | 'on'

function usePushState(endpoints: string[]): [PushState, string | null, () => void] {
  const [state, setState] = useState<PushState>('loading')
  const [endpoint, setEndpoint] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    ;(async () => {
      const ios = /iPhone|iPad/.test(navigator.userAgent)
      const standalone = window.matchMedia('(display-mode: standalone)').matches
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        if (alive) setState(ios && !standalone ? 'ios-install' : 'unsupported')
        return
      }
      if (Notification.permission === 'denied') {
        if (alive) setState('blocked')
        return
      }
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = await reg?.pushManager.getSubscription()
      if (!alive) return
      setEndpoint(sub?.endpoint ?? null)
      setState(sub && endpoints.includes(sub.endpoint) ? 'on' : 'off')
    })().catch(() => alive && setState('unsupported'))
    return () => {
      alive = false
    }
  }, [endpoints.join('|'), tick])
  return [state, endpoint, () => setTick((t) => t + 1)]
}

function Channels({ d }: { d: Alerts }) {
  const qc = useQueryClient()
  const [state, endpoint, recheck] = usePushState(d.devices.map((x) => x.endpoint))
  const [msg, setMsg] = useState('')
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['alerts'] })
    recheck()
  }

  const turnOn = useMutation({
    mutationFn: async () => {
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications were not allowed. Allow them for this site in the browser settings, then try again.')
      const reg = await navigator.serviceWorker.ready
      const old = await reg.pushManager.getSubscription()
      if (old) await old.unsubscribe().catch(() => {})
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(d.vapidPublicKey) as BufferSource })
      await api.addDevice(sub.toJSON(), deviceLabel())
      await api.testAlert('push')
    },
    onSuccess: () => {
      setMsg('Notifications are on for this device. A test is on its way.')
      refresh()
    },
  })
  const turnOff = useMutation({
    mutationFn: async (ep: string) => {
      await api.removeDevice(ep)
      if (ep === endpoint) {
        const reg = await navigator.serviceWorker.getRegistration()
        await (await reg?.pushManager.getSubscription())?.unsubscribe().catch(() => {})
      }
    },
    onSuccess: () => {
      setMsg('')
      refresh()
    },
  })
  const test = useMutation({
    mutationFn: (what: 'push' | 'alert') => api.testAlert(what),
    onSuccess: (r, what) =>
      setMsg(what === 'push' ? (r.sent ? `Test sent to ${plural(r.sent, 'device')}.` : 'No device took it. Turn notifications off and on again here.') : r.sent ? `Test email sent to ${d.emailTo}.` : "The test email didn't go out."),
  })
  const err = turnOn.error ?? turnOff.error ?? test.error

  const others = d.devices.filter((x) => x.endpoint !== endpoint)
  return (
    <section className="card">
      <h2 className="serif ucard-h">Where alerts go</h2>
      <div className="chan">
        <span className="lrow-ic">
          <Icon name="mail" size={18} />
        </span>
        <div>
          <div style={{ fontWeight: 600 }}>Email</div>
          <div className="sub" style={{ overflowWrap: 'anywhere' }}>{d.emailTo ? `To ${d.emailTo}` : 'No address set on the server (ALERTS_TO).'}</div>
          <div className="acts-row">
            <button className="btn" onClick={() => test.mutate('alert')} disabled={test.isPending || !d.emailTo}>
              <Icon name="send" size={16} />
              Send a test email
            </button>
          </div>
        </div>
      </div>

      <div className="chan">
        <span className="lrow-ic">
          <Icon name="phone" size={18} />
        </span>
        <div>
          <div style={{ fontWeight: 600 }}>
            Notifications on this device
            {state === 'on' && <span className="ok-tag">On</span>}
          </div>
          <div className="sub">
            {state === 'loading' && 'Checking this browser…'}
            {state === 'on' && 'Alerts pop up here even when the dashboard is closed.'}
            {state === 'off' && 'Alerts pop up here even when the dashboard is closed. Your browser asks once.'}
            {state === 'blocked' && 'Notifications are blocked for admin.getsayd.xyz in this browser. Allow them in the site settings, then come back.'}
            {state === 'ios-install' && 'On iPhone, notifications need the dashboard on your Home Screen: tap Share, then Add to Home Screen, open Sayd Admin from there and come back to Alerts.'}
            {state === 'unsupported' && "This browser can't show notifications from websites. Try Chrome, Edge, Firefox or Safari, or the Home Screen app on iPhone."}
          </div>
          <div className="acts-row">
            {state === 'off' && (
              <button className="btn pri" onClick={() => turnOn.mutate()} disabled={turnOn.isPending || !d.vapidPublicKey}>
                <Icon name="bell" size={16} />
                {turnOn.isPending ? 'Turning on…' : 'Turn on for this device'}
              </button>
            )}
            {state === 'on' && (
              <>
                <button className="btn" onClick={() => test.mutate('push')} disabled={test.isPending}>
                  <Icon name="send" size={16} />
                  Send a test
                </button>
                <button className="btn" onClick={() => endpoint && turnOff.mutate(endpoint)} disabled={turnOff.isPending}>
                  Turn off here
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {msg && (
        <div className="ok-note" role="status" style={{ marginTop: 12, marginBottom: 0 }}>
          <Icon name="spark" size={16} />
          {msg}
        </div>
      )}
      {err && <div className="signin-err" style={{ marginTop: 12, marginBottom: 0 }}>{err.message}</div>}

      {others.length > 0 && (
        <>
          <div className="lbl" style={{ margin: '18px 0 2px' }}>Other devices</div>
          {others.map((x) => (
            <div className="lrow" key={x.endpoint}>
              <span className="lrow-ic">
                <Icon name={/iPhone|iPad|Android/.test(x.label ?? '') ? 'phone' : 'computer'} size={18} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{x.label ?? 'Device'}</div>
                <div className="sub">Added {ago(x.createdAt)}{x.lastOkAt ? `, last alert ${ago(x.lastOkAt)}` : ''}</div>
              </div>
              <button className="btn" onClick={() => turnOff.mutate(x.endpoint)} disabled={turnOff.isPending} aria-label={`Turn off notifications on ${x.label ?? 'this device'}`}>
                Remove
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  )
}

/** The digest's hour, shown in the browser's own time and saved in UTC. */
function DigestTime({ hourUtc }: { hourUtc: number }) {
  const qc = useQueryClient()
  const offset = -new Date().getTimezoneOffset() / 60
  const [local, setLocal] = useState(((hourUtc + offset) % 24 + 24) % 24)
  const save = useMutation({
    mutationFn: (h: number) => api.setDigestHour((((h - offset) % 24) + 24) % 24),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }),
  })
  const step = (by: number) => {
    const h = (local + by + 24) % 24
    setLocal(h)
    save.mutate(h)
  }
  const label = new Date(2026, 0, 1, local).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return (
    <div className="stepper" role="group" aria-label="Digest time">
      <button type="button" onClick={() => step(-1)} aria-label="One hour earlier">
        <Icon name="back" size={16} />
      </button>
      <span aria-live="polite">{label}</span>
      <button type="button" onClick={() => step(1)} aria-label="One hour later">
        <Icon name="next" size={16} />
      </button>
    </div>
  )
}

function AlertList({ d }: { d: Alerts }) {
  const qc = useQueryClient()
  const flip = useMutation({
    mutationFn: ({ kind, on }: { kind: AlertKind; on: boolean }) => api.setAlert(kind, on),
    onMutate: ({ kind, on }) => {
      qc.setQueryData<Alerts>(['alerts'], (old) => (old ? { ...old, on: { ...old.on, [kind]: on } } : old))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['alerts'] }),
  })
  const digest = useMutation({ mutationFn: () => api.testAlert('digest') })
  return (
    <section className="card">
      <h2 className="serif ucard-h" style={{ marginBottom: 4 }}>Alerts</h2>
      <p className="sub" style={{ marginBottom: 6 }}>Each one goes by email and to every device with notifications on.</p>
      {ALERT_KINDS.map((k) => (
        <div className="al-row" key={k}>
          <div>
            <div className="t">{ALERT_INFO[k].name}</div>
            <div className="sub">{ALERT_INFO[k].when}</div>
            {k === 'digest' && d.on.digest && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <DigestTime hourUtc={d.digestHourUtc} />
                <button className="btn" style={{ marginTop: 10 }} onClick={() => digest.mutate()} disabled={digest.isPending}>
                  {digest.isPending ? 'Sending…' : digest.data ? (digest.data.sent ? 'Sent' : "Didn't go out") : 'Send one now'}
                </button>
              </div>
            )}
          </div>
          <button
            className={`switch${d.on[k] ? ' on' : ''}`}
            role="switch"
            aria-checked={d.on[k]}
            aria-label={ALERT_INFO[k].name}
            onClick={() => flip.mutate({ kind: k, on: !d.on[k] })}
          />
        </div>
      ))}
      <div className="al-row">
        <div>
          <div className="t">Monthly AI budget</div>
          <div className="sub">
            {d.budgetSet ? 'Set. ' : 'Not set yet. '}
            At 80% and again at 100% of the budget. <Link to="/money/costs" className="inline-link">{d.budgetSet ? 'Change it in Finance' : 'Set it in Finance'}</Link>
          </div>
        </div>
      </div>
    </section>
  )
}

const KIND_ICON: Record<string, IconName> = {
  capacity: 'infra',
  errors: 'infra',
  health: 'infra',
  webhook: 'money',
  bounces: 'mail',
  refunds: 'money',
  budget: 'money',
  digest: 'clock',
  test: 'send',
}

function Recent({ d }: { d: Alerts }) {
  return (
    <section className="card">
      <div className="ucard-row">
        <h2 className="serif ucard-h" style={{ margin: 0 }}>Recent</h2>
        <span className="sub">Last 90 days</span>
      </div>
      <div style={{ marginTop: 10 }}>
        {d.log.length === 0 && <div className="sub">Nothing yet. Alerts and digests show here once they're sent.</div>}
        {d.log.map((l, i) => (
          <div className="log-row" key={i}>
            <span className="lrow-ic">
              <Icon name={KIND_ICON[l.kind] ?? 'bell'} size={18} />
            </span>
            <div>
              <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{l.title}</div>
              <div className="sub" style={{ overflowWrap: 'anywhere' }}>{l.body}</div>
              <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
                {ago(l.createdAt)} · {[l.emailed && 'Email', l.pushed && plural(l.pushed, 'device')].filter(Boolean).join(' and ') || 'Not delivered'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function AlertsPage() {
  const { data: d, error } = useQuery({ queryKey: ['alerts'], queryFn: api.alerts })
  return (
    <>
      <div className="top">
        <h1 className="serif">Alerts</h1>
      </div>
      {error && <div className="card err">Couldn't load alerts. {error.message}</div>}
      {!d && !error && <div className="card skel" style={{ height: 240 }} />}
      {d && (
        <div className="al-cols">
          <div className="ucol">
            <Channels d={d} />
            <Recent d={d} />
          </div>
          <div className="ucol">
            <AlertList d={d} />
          </div>
        </div>
      )}
    </>
  )
}
