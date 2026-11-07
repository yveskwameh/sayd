import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useCanGoBack, useParams, useRouter } from '@tanstack/react-router'
import { api } from '../api'
import { Bars } from '../ui/charts'
import { Icon } from '../ui/icons'
import { ago, dayYear, initials, minutes, money, n, plural } from '../ui/format'
import { FREE_WEEKLY_WORDS, type PersonCost, type UserDetail } from '../../shared/types'
import { DeletedPill, METHOD, PlanPill, TestPill, daysLeft, deletedWhy } from './Users'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMe } from '../me'
import { macName } from '../ui/macs'
import { ActionsCard, eventText } from './UserActions'

// The full page for one person (Yves chose this over the side sheet, 6 Nov 2026).

function Back() {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  return canGoBack ? (
    <button className="crumb-back" onClick={() => router.history.back()}>
      <Icon name="back" size={16} />
      Users
    </button>
  ) : (
    <Link to="/users" className="crumb-back">
      <Icon name="back" size={16} />
      Users
    </Link>
  )
}

function Field({ label, children, faint }: { label: string; children: React.ReactNode; faint?: boolean }) {
  return (
    <div>
      <span className="sub">{label}</span>
      <b style={faint ? { color: 'var(--faint)', fontWeight: 500 } : undefined}>{children}</b>
    </div>
  )
}

function planFields(u: UserDetail) {
  if (u.plan === 'pro' && u.comped)
    return (
      <>
        <Field label="Plan">Pro, given for free</Field>
        <Field label="Free Pro ends">{u.compUntil ? dayYear(u.compUntil) : 'Never'}</Field>
        <Field label="Income">None, comped</Field>
      </>
    )
  if (u.plan === 'pro' && u.billing === 'pass')
    return (
      <>
        <Field label="Plan">Pro pass, paid once</Field>
        <Field label="Pass ends">{u.endsAt ? dayYear(u.endsAt) : 'Not known yet'}</Field>
        <Field label="Last pass paid">{money(u.priceCents ?? 0)}</Field>
      </>
    )
  if (u.plan === 'pro') {
    const price = u.priceCents ?? 0
    return (
      <>
        <Field label="Plan">Pro, {u.billing === 'yearly' ? 'yearly' : 'monthly'}</Field>
        <Field label={u.endsAt ? 'Pro ends' : 'Renews'}>
          {u.endsAt ? dayYear(u.endsAt) : u.renewsAt ? `${dayYear(u.renewsAt)}, ${money(price)}` : 'Not known yet'}
        </Field>
        <Field label="Status">{u.endsAt ? 'Cancelled, keeps Pro until then' : 'Active'}</Field>
      </>
    )
  }
  if (u.plan === 'founder')
    return (
      <>
        <Field label="Plan">Founding member, Pro for life</Field>
        <Field label="Founding place">{u.founderSeat ? `No. ${u.founderSeat}` : 'No seat number'}</Field>
        <Field label="Paid">{money(u.priceCents ?? 0)} once</Field>
      </>
    )
  return (
    <>
      <Field label="Plan">Free</Field>
      <Field label="This week">
        {n(u.words)} of {n(FREE_WEEKLY_WORDS)}
      </Field>
      <Field label="Status">{u.words >= FREE_WEEKLY_WORDS ? 'Private mode until Monday' : 'Under the limit'}</Field>
    </>
  )
}

/** AI cost that is fractions of a cent per call: "$0.0042", "$0.31". */
const aiUsd = (d: number) => (d === 0 ? '$0' : d < 0.01 ? `$${d.toFixed(4)}` : d < 1 ? `$${d.toFixed(3)}` : `$${d.toFixed(2)}`)

/** What this person costs this month and what they bring in (Money access only). */
function CostCard({ c, plan, note }: { c: PersonCost; plan: UserDetail['plan']; note: string | null }) {
  const month = new Date(`${c.month}-15T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
  return (
    <section className="card">
      <div className="ucard-row">
        <h2 className="serif ucard-h" style={{ margin: 0 }}>Cost</h2>
        <Link to="/money/costs" className="sub">{month}, at paid-plan prices</Link>
      </div>
      <div className="kv3" style={{ marginTop: 12 }}>
        <Field label="AI so far">{aiUsd(c.aiCost)}</Field>
        <Field label="Pays a month">{note ? note : plan === 'founder' ? 'Paid once' : plan === 'pro' ? `${money(c.paysCents)}, ${money(c.feeCents)} fee` : '$0'}</Field>
        <Field label="Profit this month">
          <span className={c.profitCents < 0 ? 'neg' : ''}>{c.profitCents < 0 ? `-${money(-c.profitCents)}` : money(c.profitCents)}</span>
        </Field>
      </div>
      {c.models.length > 0 ? (
        <div style={{ marginTop: 8 }}>
          {c.models.map((m) => (
            <div key={m.label} className="lrow">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{m.label}</div>
                <div className="sub">{m.kind === 'transcribe' ? 'Speech to text' : 'Writing'}, {plural(m.requests, 'call')}</div>
              </div>
              <span className="num" style={{ fontWeight: 600 }}>{aiUsd(m.cost)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="sub" style={{ marginTop: 8 }}>No cloud AI used this month yet.</div>
      )}
      <div className="sub" style={{ fontSize: 12, marginTop: 8 }}>
        {c.requests ? `${plural(c.requests, 'cloud call')}, ${minutes(c.audioSeconds)} of audio this month. ` : ''}Last month: {aiUsd(c.lastMonthAiCost)}.
      </div>
    </section>
  )
}

/** Owners mark test accounts: no income in the money figures, not counted as paying, no public founding place. */
function TestSwitch({ u }: { u: UserDetail }) {
  const me = useMe()
  const qc = useQueryClient()
  const flip = useMutation({
    mutationFn: () => api.setTestAccount(u.id, !u.isTest),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['user', u.id] })
      qc.invalidateQueries({ queryKey: ['users'] })
      qc.invalidateQueries({ queryKey: ['finance'] })
      qc.invalidateQueries({ queryKey: ['overview'] })
    },
  })
  const unpaidPro = (u.plan === 'pro' || u.plan === 'founder') && !u.isTest && !u.paying && !u.comped
  if (me.role !== 'owner' && !u.isTest && !unpaidPro && !u.comped) return null
  return (
    <div className="test-row">
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{u.isTest ? 'Test account' : u.comped ? 'Comped' : unpaidPro ? 'Not paying' : 'Real account'}</div>
        <div className="sub">
          {u.isTest
            ? 'Brings in no income in Finance and takes no founding place. Its AI use still counts as a cost.'
            : u.comped
              ? 'Pro given for free from the dashboard, so it brings in no income. Its AI use still counts as a cost.'
              : unpaidPro
              ? u.plan === 'founder'
                ? 'No paid founding order in Polar, so it brings in no income and takes no founding place.'
                : 'Pro without a Polar subscription, so it brings in no income in Finance.'
              : 'Counted as a customer in Finance.'}
        </div>
      </div>
      {me.role === 'owner' && (
        <button className="btn" onClick={() => flip.mutate()} disabled={flip.isPending}>
          {flip.isPending ? 'Saving…' : u.isTest ? 'Count as a real account' : 'Mark as test account'}
        </button>
      )}
      {flip.error && <div className="signin-err" style={{ width: '100%' }}>{flip.error.message}</div>}
    </div>
  )
}

export function UserPage() {
  const { id } = useParams({ from: '/users/$id' })
  const { data: u, error } = useQuery({ queryKey: ['user', id], queryFn: () => api.user(id) })
  const [copied, setCopied] = useState(false)

  if (error)
    return (
      <>
        <div className="top">
          <Back />
        </div>
        <div className="card err">{error.message === 'No such user' ? 'This account no longer exists.' : `Couldn't load this person. ${error.message}`}</div>
      </>
    )

  const sk = u ? '' : ' skel'
  const name = u ? u.name || u.email.split('@')[0] : 'Loading name'
  const thisWeek = u?.weeks[u.weeks.length - 1]?.words ?? 0
  const copy = async () => {
    if (!u) return
    try {
      await navigator.clipboard.writeText(u.email)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  const history: { what: string; detail: string; when: number | null }[] = u
    ? [
        ...u.history.map((e) => ({ ...eventText(e), when: e.createdAt })),
        ...(u.welcomedAt ? [{ what: 'Welcome email sent', detail: 'Sayd welcome email', when: u.welcomedAt }] : []),
        { what: 'Account created', detail: `${METHOD[u.method] ?? u.method} sign-in`, when: u.createdAt },
      ]
    : []

  return (
    <>
      <div className="top" style={{ marginBottom: 20 }}>
        <Back />
      </div>

      <div className="uhead">
        <div className="av" style={{ width: 64, height: 64, fontSize: 20 }}>{u ? initials(u.name, u.email) : ''}</div>
        <div style={{ minWidth: 0 }}>
          <h1 className={`serif${sk}`} style={{ overflowWrap: 'anywhere' }}>{name}</h1>
          <div className="uhead-meta">
            {u?.deleted && <DeletedPill />}
            {u && <PlanPill u={u} />}
            {u?.isTest && <TestPill />}
            {u?.comped && <span className="pill comp" title="Pro given for free from the dashboard">Comped</span>}
            {u?.suspended && <span className="pill bad" title="Cloud paused from the dashboard">Suspended</span>}
            {u?.billing && <span className="pill free">{u.billing === 'yearly' ? 'Yearly' : u.billing === 'pass' ? 'Pass' : 'Monthly'}</span>}
            {u?.endsAt && u.billing !== 'pass' && <span className="pill lim">Cancelling</span>}
            {u && <span className="pill free">{METHOD[u.method] ?? u.method} sign-in</span>}
            <button className={`email-copy${sk}`} onClick={copy} title="Copy email">
              {u?.email ?? 'loading@example.com'}
              <span className="copied">{copied ? 'Copied' : ''}</span>
            </button>
          </div>
        </div>
      </div>

      {u?.deleted && (
        <section className="card deleted-card">
          <div className="ucard-row">
            <h2 className="serif ucard-h" style={{ margin: 0 }}>{deletedWhy(u.deleted)}</h2>
            <span className="pill bad">Erased in {plural(daysLeft(u.deleted), 'day')}</span>
          </div>
          <div className="kv3" style={{ marginTop: 14 }}>
            <Field label="Deleted">{dayYear(u.deleted.at)}</Field>
            <Field label="By">{u.deleted.by === 'self' ? 'Them, in Sayd' : u.deleted.by.split('@')[0]}</Field>
            <Field label="Erased for good">{dayYear(u.deleted.eraseAt)}</Field>
          </div>
          {u.deleted.note && (
            <div className="note" style={{ marginTop: 14 }}>
              {u.deleted.by === 'self' ? 'In their words: ' : 'Reason: '}
              {u.deleted.note}
            </div>
          )}
          <div className="sub" style={{ marginTop: 12 }}>
            They were on {u.plan === 'founder' ? 'a founding membership' : u.plan === 'pro' ? 'Pro' : 'Free'}, joined {dayYear(u.createdAt)}
            {u.lastSeen ? ` and were last seen ${ago(u.lastSeen)}` : ''}. Restoring brings the account back on the free plan.
          </div>
        </section>
      )}

      <div className="ucols">
        <div className="ucol">
          {!u?.deleted && (
            <section className="card">
              <h2 className="serif ucard-h">Plan and billing</h2>
              <div className="kv3">{u ? planFields(u) : <Field label="Plan">…</Field>}</div>
              {u && <TestSwitch u={u} />}
            </section>
          )}

          <section className="card">
            <div className="ucard-row">
              <h2 className="serif ucard-h" style={{ margin: 0 }}>Cloud words</h2>
              <span className="sub">Last 12 weeks</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '14px 0 12px', flexWrap: 'wrap' }}>
              <span className={`big${sk}`}>{n(thisWeek)}</span>
              <span className="sub">this week{u ? (u.plan === 'free' ? `, of ${n(FREE_WEEKLY_WORDS)} on Free` : ', no limit') : ''}</span>
            </div>
            <Bars values={u?.weeks.map((w) => w.words) ?? Array(12).fill(0)} height={80} />
            <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
              <span>12 weeks ago</span>
              <span>This week</span>
            </div>
          </section>

          {u?.cost && !u.deleted && <CostCard c={u.cost} plan={u.plan} note={u.isTest ? 'Test account' : u.comped ? 'Comped' : u.plan !== 'free' && !u.paying ? 'Not paying' : null} />}

          {!u?.deleted && <section className="card">
            <div className="ucard-row">
              <h2 className="serif ucard-h" style={{ margin: 0 }}>Signed in</h2>
              <span className="sub">{u ? plural(u.sessions.length, 'active sign-in') : ''}</span>
            </div>
            <div style={{ marginTop: 10 }}>
              {u && u.sessions.length === 0 && <div className="sub">Not signed in anywhere right now.</div>}
              {u?.sessions.map((s, i) => (
                <div className="lrow" key={i}>
                  <span className="lrow-ic">
                    <Icon name="laptop" size={18} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{s.device ? macName(s.device).name : `Mac ${u.sessions.length > 1 ? i + 1 : ''}`}</div>
                    <div className="sub">
                      {[s.device && macName(s.device).os, s.appVersion && `Sayd ${s.appVersion}`, `signed in ${dayYear(s.createdAt)}`].filter(Boolean).join(' · ').replace(/^s/, 'S')}
                    </div>
                  </div>
                  <span className="sub" style={{ whiteSpace: 'nowrap' }}>Used {ago(s.lastUsedAt)}</span>
                </div>
              ))}
            </div>
            <div className="sub" style={{ fontSize: 12, marginTop: 8 }}>
              Last seen {u ? ago(u.lastSeen) : ''}.{u && u.sessions.some((x) => !x.device) ? ' The Mac model and app version show once they use an updated Sayd.' : ''}
            </div>
          </section>}
        </div>

        <div className="ucol">
          {u ? <ActionsCard u={u} /> : <section className="card"><div className="lbl">Actions</div></section>}

          <section className="card">
            <div className="lbl" style={{ marginBottom: 8 }}>History</div>
            {u?.suspended && u.suspendedAt && (
              <div className="note" style={{ marginBottom: 8 }}>
                Suspended since {dayYear(u.suspendedAt)}. Cloud dictation, polishing and summaries are off; Sayd still works privately on their Mac.
              </div>
            )}
            {history.map((h, i) => (
              <div key={i} className="hrow">
                <div style={{ fontWeight: 600 }}>{h.what}</div>
                <div className="sub">{h.detail}</div>
                <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>{h.when ? dayYear(h.when) : ''}</div>
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  )
}

