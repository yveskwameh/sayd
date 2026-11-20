import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useCanGoBack, useParams, useRouter } from '@tanstack/react-router'
import { api } from '../api'
import { Bars } from '../ui/charts'
import { Icon } from '../ui/icons'
import { ago, dayYear, initials, minutes, money, n, plural } from '../ui/format'
import { FEEDBACK_REASONS, FEEDBACK_SOURCE, FREE_WEEKLY_WORDS, PLATFORM_NAME, type FeedbackItem, type PersonCost, type StoreOrder, type UserDetail, type UserOrders, type UserActionRequest } from '../../shared/types'
import { DeletedPill, METHOD, PlanPill, TestPill, daysLeft, deletedWhy } from './Users'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMe } from '../me'
import { macName } from '../ui/macs'
import { ActionsBar, Panel, eventText } from './UserActions'
import { Face, ANSWER_LABEL } from '../ui/face'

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
          {u.endsAt ? dayYear(u.endsAt) : u.renewsAt ? (u.store === 'play' ? `${dayYear(u.renewsAt)}, in their currency` : `${dayYear(u.renewsAt)}, ${money(price)}`) : 'Not known yet'}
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

const TABS = ['Overview', 'Plan and billing', 'Usage', 'Feedback', 'Activity', 'Notes'] as const
type Tab = (typeof TABS)[number]
const slug = (t: Tab) => t.toLowerCase().replace(/ /g, '-')
const fromSlug = (v: string | null): Tab => TABS.find((t) => slug(t) === v) ?? 'Overview'

const STORE_NAME = { play: 'Google Play', polar: 'Polar', app_store: 'App Store' } as const
const PLATFORM_ICON = { mac: 'laptop', windows: 'computer', android: 'phone', ios: 'phone' } as const

/** "NGN 8,970", "$6.00": an amount in a store's currency. */
export function amount(v: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: v % 1 ? 2 : 0 }).format(v)
  } catch {
    return `${currency} ${v.toLocaleString('en-US')}`
  }
}

const regions = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' })
  } catch {
    return null
  }
})()
/** "NG" → "Nigeria". */
const country = (code: string) => regions?.of(code.toUpperCase()) ?? code

/** What someone has paid so far, per currency, after refunds: "NGN 17,940" or "NGN 17,940 + $6". */
function paidSoFar(orders: StoreOrder[]) {
  const by = new Map<string, number>()
  for (const o of orders) {
    if (o.test || o.status === 'pending' || o.status === 'canceled') continue
    by.set(o.currency, (by.get(o.currency) ?? 0) + o.total - (o.refunded ?? 0))
  }
  const parts = [...by.entries()].filter(([, v]) => v > 0).map(([c, v]) => amount(v, c))
  return parts.length ? parts.join(' + ') : null
}

function useOrders(u: UserDetail | undefined) {
  const me = useMe()
  return useQuery({
    queryKey: ['orders', u?.id],
    queryFn: () => api.userOrders(u!.id),
    enabled: !!u && !u.deleted && me.access.includes('money'),
    staleTime: 60_000,
  })
}

// MARK: Overview

function Glance({ u, orders }: { u: UserDetail; orders: UserOrders | undefined }) {
  const me = useMe()
  const last = u.platforms[0]
  const thisWeek = u.weeks[u.weeks.length - 1]?.words ?? 0
  const signedUp = [METHOD[u.method] ?? u.method, u.signup && `on ${PLATFORM_NAME[u.signup.platform]}`].filter(Boolean).join(' ')
  const paid = orders ? paidSoFar(orders.orders) : null
  const paidCount = orders?.orders.filter((o) => !o.test && (o.status === 'paid' || o.status === 'partly_refunded')).length ?? 0
  return (
    <section className="card">
      <h2 className="serif ucard-h">At a glance</h2>
      <div className="kv3">
        <Field label="Signed up">
          {dayYear(u.createdAt)}, {signedUp}
          {u.signup?.device && <span className="sub fld-sub">{deviceName(u.signup.device)}</span>}
          {!u.signup && <span className="sub fld-sub">Device not recorded (joined before 20 Nov 2026)</span>}
        </Field>
        <Field label="Last used Sayd">
          {last ? `${ago(last.lastSeen)}, ${PLATFORM_NAME[last.platform]}` : u.lastSeen ? ago(u.lastSeen) : 'Never'}
        </Field>
        <Field label="Pays through">{u.comped ? 'Nothing, comped' : u.store ? STORE_NAME[u.store] : u.plan === 'free' ? 'Nothing, on Free' : u.billing === 'pass' ? 'Polar, a pass' : 'Not linked to a store'}</Field>
        <Field label="Plan">{u.plan === 'founder' ? 'Founding member' : u.plan === 'pro' ? (u.comped ? 'Pro, given for free' : u.billing === 'pass' ? 'Pro pass' : `Pro, ${u.billing === 'yearly' ? 'yearly' : 'monthly'}`) : 'Free'}</Field>
        <Field label="Paid so far" faint={!paid}>
          {!me.access.includes('money') ? 'Needs Finance access' : !orders ? '…' : paid ?? 'Nothing yet'}
          {paid && <span className="sub fld-sub">{plural(paidCount, 'order')}</span>}
        </Field>
        <Field label="This week">
          {n(thisWeek)} words{u.plan === 'free' ? ` of ${n(FREE_WEEKLY_WORDS)}` : ''}
        </Field>
      </div>
    </section>
  )
}

/** "Android samsung SM-G970F" → "Samsung SM-G970F"; Mac model ids through macName. */
function deviceName(d: string) {
  if (/^Android /i.test(d)) return d.replace(/^Android\s+/i, '').replace(/^\w/, (c) => c.toUpperCase())
  if (/macOS/.test(d)) return `${macName(d).name}, ${macName(d).os}`
  return d
}

function Platforms({ u }: { u: UserDetail }) {
  return (
    <section className="card">
      <div className="ucard-row">
        <h2 className="serif ucard-h" style={{ margin: 0 }}>Where they use Sayd</h2>
        <span className="sub">{plural(u.platforms.length, 'platform')}</span>
      </div>
      <div style={{ marginTop: 10 }}>
        {u.platforms.length === 0 && <div className="sub">Not recorded yet. It fills in the next time they open an updated Sayd.</div>}
        {u.platforms.map((p) => (
          <div className="lrow" key={p.platform}>
            <span className="lrow-ic">
              <Icon name={PLATFORM_ICON[p.platform]} size={18} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{PLATFORM_NAME[p.platform]}</div>
              <div className="sub" style={{ overflowWrap: 'anywhere' }}>
                {[p.appVersion && `Sayd ${p.appVersion.replace(/^(Windows|android-)\s*/i, '')}`, p.device && deviceName(p.device), `since ${dayYear(p.firstSeen)}`].filter(Boolean).join(' · ')}
              </div>
            </div>
            <span className="sub" style={{ whiteSpace: 'nowrap' }}>{ago(p.lastSeen)}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

// MARK: Plan and billing

type BillingKind = Extract<UserActionRequest['action'], 'billing_cancel' | 'billing_refund' | 'billing_extend'>

function BillingCard({ u }: { u: UserDetail }) {
  const me = useMe()
  const owner = me.role === 'owner'
  const [open, setOpen] = useState<BillingKind | null>(null)
  const [done, setDone] = useState('')
  const paying = !!u.store && !u.comped
  const canCancel = paying && u.plan === 'pro' && !u.endsAt
  const canExtend = u.store === 'play' && u.plan === 'pro' && !u.endsAt
  const canRefund = paying
  const consoleLink = u.store === 'play' ? 'https://play.google.com/console/' : u.store === 'polar' ? 'https://polar.sh/dashboard' : null
  return (
    <section className="card">
      {open ? (
        <Panel u={u} kind={open} onDone={(m) => { setOpen(null); setDone(m) }} />
      ) : (
        <>
          <div className="ucard-row">
            <h2 className="serif ucard-h" style={{ margin: 0 }}>Billing</h2>
            {u.store && <span className="pill free">Paid through {STORE_NAME[u.store]}</span>}
          </div>
          <div className="kv3" style={{ marginTop: 14 }}>{planFields(u)}</div>
          {done && (
            <div className="ok-note" role="status" style={{ marginTop: 14 }}>
              <Icon name="spark" size={16} />
              {done}
            </div>
          )}
          {paying ? (
            <div className="btn-row">
              <button className="btn" disabled={!owner || !canExtend} title={u.store === 'polar' ? "Polar can't move a renewal date. Give a discount code instead." : undefined} onClick={() => { setDone(''); setOpen('billing_extend') }}>
                <Icon name="gift" size={16} />Give extra days
              </button>
              <button className="btn" disabled={!owner || !canCancel} title={u.endsAt ? 'Already set to end.' : undefined} onClick={() => { setDone(''); setOpen('billing_cancel') }}>
                <Icon name="calendar" size={16} />Cancel at period end
              </button>
              <button className="btn dng" disabled={!owner || !canRefund} onClick={() => { setDone(''); setOpen('billing_refund') }}>
                <Icon name="refund" size={16} />{u.plan === 'founder' ? 'Refund the founding place' : 'Refund and end Pro now'}
              </button>
              {consoleLink && (
                <a className="btn" href={consoleLink} target="_blank" rel="noreferrer">
                  Open {u.store === 'play' ? 'Play Console' : 'Polar'}
                  <Icon name="external" size={16} />
                </a>
              )}
            </div>
          ) : (
            <div className="sub" style={{ marginTop: 12 }}>
              {u.comped ? 'Pro is given for free from the dashboard. End it with End free Pro above.' : u.billing === 'pass' ? 'Passes are paid once on Polar. Refund one in Polar, and its months come off by themselves.' : u.plan === 'free' ? 'On Free, so there is nothing to manage here.' : 'This plan isn\'t linked to a store order, so the store buttons don\'t apply.'}
            </div>
          )}
          <TestSwitch u={u} />
        </>
      )}
    </section>
  )
}

const STATUS_TEXT: Record<StoreOrder['status'], string> = { paid: 'Paid', refunded: 'Refunded', partly_refunded: 'Part refunded', pending: 'Pending', canceled: 'Cancelled' }

function OrdersCard({ u, q }: { u: UserDetail; q: ReturnType<typeof useOrders> }) {
  const me = useMe()
  const [openId, setOpenId] = useState<string | null>(null)
  const [copied, setCopied] = useState('')
  if (!me.access.includes('money'))
    return (
      <section className="card">
        <h2 className="serif ucard-h">Orders</h2>
        <div className="sub">Orders need Finance access.</div>
      </section>
    )
  const orders = q.data?.orders ?? []
  return (
    <section className="card">
      <div className="ucard-row">
        <h2 className="serif ucard-h" style={{ margin: 0 }}>Orders</h2>
        <span className="sub">Google Play, App Store and Polar</span>
      </div>
      {q.isLoading && <div className="sub" style={{ marginTop: 12 }}>Asking the stores…</div>}
      {q.error && <div className="card err" style={{ marginTop: 12 }}>{q.error.message}</div>}
      {q.data?.problems.map((p) => (
        <div key={p} className="note" style={{ marginTop: 12 }}>{p}</div>
      ))}
      {q.data && orders.length === 0 && <div className="sub" style={{ marginTop: 12 }}>{u.plan === 'free' && !u.store ? 'No orders. They have never paid.' : 'No orders found in Google Play or Polar.'}</div>}
      {orders.length > 0 && (
        <div className="orders">
          <div className="orow ohead" aria-hidden="true">
            <span>Date</span><span>What</span><span className="o-store">Store</span><span className="o-id">Order ID</span><span className="o-amt">Paid</span><span>Status</span>
          </div>
          {orders.map((o) => {
            const isOpen = openId === o.id
            return (
              <div key={o.id} className={`oitem${isOpen ? ' open' : ''}`}>
                <button className="orow" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : o.id)}>
                  <span>{o.at ? dayYear(o.at) : '–'}</span>
                  <span>{o.what}{o.renewal ? <span className="sub">, renewal</span> : null}{o.test ? <span className="sub">, test</span> : null}</span>
                  <span className="o-store">{STORE_NAME[o.store]}</span>
                  <span className="o-id mono">{o.id}</span>
                  <span className="o-amt num">{amount(o.total, o.currency)}</span>
                  <span className={`o-st ${o.status}`}>{STATUS_TEXT[o.status]}</span>
                </button>
                {isOpen && (
                  <div className="odetail">
                    <div className="kv3">
                      <Field label="Paid">{amount(o.total, o.currency)}</Field>
                      <Field label="Tax" faint={o.tax === null}>{o.tax === null ? 'Not given' : amount(o.tax, o.currency)}</Field>
                      <Field label={`${STORE_NAME[o.store]}'s fee`} faint={o.fee === null}>{o.fee === null ? (o.status === 'refunded' ? 'Returned with the refund' : 'Not given') : amount(o.fee, o.currency)}</Field>
                      <Field label="Sayd keeps" faint={o.net === null}>{o.net === null ? 'Not given' : amount(o.net, o.currency)}</Field>
                      <Field label="Refunded" faint={!o.refunded}>{o.refunded ? amount(o.refunded, o.currency) : 'Nothing'}</Field>
                      <Field label="Country" faint={!o.country}>{o.country ? country(o.country) : 'Not given'}</Field>
                    </div>
                    <div className="btn-row">
                      <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(o.id); setCopied(o.id); setTimeout(() => setCopied(''), 1500) } catch { /* blocked */ } }}>
                        <Icon name="copy" size={16} />{copied === o.id ? 'Copied' : 'Copy order ID'}
                      </button>
                      <span className="sub" style={{ alignSelf: 'center' }}>
                        {o.store === 'play' ? 'In Play Console: Order management, then search this ID.' : o.store === 'polar' ? 'In Polar: Sales, Orders, then search this ID.' : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

// MARK: Feedback

export function FeedbackRow({ f, who, onDone, busy }: { f: FeedbackItem; who?: React.ReactNode; onDone?: () => void; busy?: boolean }) {
  const icon = f.answer === 'great' || f.answer === 'okay' || f.answer === 'bad' ? <Face answer={f.answer} size={30} /> : (
    <span className={`lrow-ic${f.answer === 'down' ? ' dng' : ''}`}><Icon name={f.answer === 'up' ? 'thumbup' : f.answer === 'down' ? 'thumbdown' : 'chat'} size={17} /></span>
  )
  return (
    <div className="fb-row">
      {icon}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="fb-top">
          {who}
          <b>{f.answer ? ANSWER_LABEL[f.answer] : FEEDBACK_SOURCE[f.source] ?? 'Feedback'}</b>
          <span className="sub">{FEEDBACK_SOURCE[f.source] ?? f.source}{f.style || f.app ? ` · ${[f.style, f.app].filter(Boolean).join(' in ')}` : ''}</span>
        </div>
        {f.message && <div className="fb-msg">{f.message}</div>}
        {f.reasons.length > 0 && (
          <div className="chips" style={{ margin: '8px 0 0' }}>
            {f.reasons.map((r) => <span key={r} className="chip">{FEEDBACK_REASONS[r] ?? r}</span>)}
          </div>
        )}
        <div className="sub fb-meta">
          {[ago(f.createdAt), f.platform && PLATFORM_NAME[f.platform], f.appVersion && `Sayd ${f.appVersion}`, f.device && deviceName(f.device), f.lastError && `last error ${f.lastError}`, f.reviewed && 'opened Google\'s review card'].filter(Boolean).join(' · ')}
        </div>
      </div>
      {onDone && (
        <button className={`btn${f.status === 'done' ? '' : ' pri'}`} onClick={onDone} disabled={busy} style={{ flex: 'none' }}>
          <Icon name="done" size={16} />{f.status === 'done' ? 'Open again' : 'Mark done'}
        </button>
      )}
      {!onDone && f.status === 'done' && <span className="pill free" style={{ flex: 'none' }}>Done</span>}
    </div>
  )
}

function FeedbackTab({ u }: { u: UserDetail }) {
  const me = useMe()
  const qc = useQueryClient()
  const flip = useMutation({
    mutationFn: (f: FeedbackItem) => api.feedbackDone(f.id, f.status !== 'done'),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['user', u.id] }); qc.invalidateQueries({ queryKey: ['feedback'] }) },
  })
  return (
    <section className="card">
      <div className="ucard-row">
        <h2 className="serif ucard-h" style={{ margin: 0 }}>Feedback</h2>
        <span className="sub">{plural(u.feedback.length, 'message')}</span>
      </div>
      {u.feedback.length === 0 && <div className="sub" style={{ marginTop: 12 }}>Nothing from them yet. The week question, thumbs and Send feedback show here.</div>}
      <div style={{ marginTop: 6 }}>
        {u.feedback.map((f) => (
          <FeedbackRow key={f.id} f={f} onDone={me.role === 'owner' && (f.status === 'open' || f.message || f.reasons.length) ? () => flip.mutate(f) : undefined} busy={flip.isPending} />
        ))}
      </div>
      {flip.error && <div className="signin-err">{flip.error.message}</div>}
      {u.feedback.length > 0 && (
        <a className="btn" style={{ marginTop: 12 }} href={`mailto:${u.email}?subject=${encodeURIComponent('Your Sayd feedback')}`}>
          <Icon name="reply" size={16} />Reply by email
        </a>
      )}
    </section>
  )
}

// MARK: Activity and notes

function ActivityTab({ u, history }: { u: UserDetail; history: { what: string; detail: string; when: number | null }[] }) {
  return (
    <div className="grid2">
      <section className="card">
        <div className="lbl" style={{ marginBottom: 8 }}>History</div>
        {u.suspended && u.suspendedAt && (
          <div className="note" style={{ marginBottom: 8 }}>
            Suspended since {dayYear(u.suspendedAt)}. Cloud dictation, polishing and summaries are off; Sayd still works privately on their devices.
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
      {!u.deleted && (
        <section className="card">
          <div className="ucard-row">
            <h2 className="serif ucard-h" style={{ margin: 0 }}>Signed in</h2>
            <span className="sub">{plural(u.sessions.length, 'active sign-in')}</span>
          </div>
          <div style={{ marginTop: 10 }}>
            {u.sessions.length === 0 && <div className="sub">Not signed in anywhere right now.</div>}
            {u.sessions.map((s, i) => (
              <div className="lrow" key={i}>
                <span className="lrow-ic">
                  <Icon name={s.device && /^Android/i.test(s.device) ? 'phone' : s.device && /Windows/.test(s.device) ? 'computer' : 'laptop'} size={18} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{s.device ? deviceName(s.device).split(',')[0] : `Device ${u.sessions.length > 1 ? i + 1 : ''}`}</div>
                  <div className="sub">{[s.appVersion && `Sayd ${s.appVersion}`, `signed in ${dayYear(s.createdAt)}`].filter(Boolean).join(' · ').replace(/^s/, 'S')}</div>
                </div>
                <span className="sub" style={{ whiteSpace: 'nowrap' }}>Used {ago(s.lastUsedAt)}</span>
              </div>
            ))}
          </div>
          <div className="sub" style={{ fontSize: 12, marginTop: 8 }}>Last seen {ago(u.lastSeen)}.</div>
        </section>
      )}
    </div>
  )
}

function NotesTab({ u }: { u: UserDetail }) {
  const me = useMe()
  const qc = useQueryClient()
  const [text, setText] = useState(u.note?.body ?? '')
  const [saved, setSaved] = useState(false)
  const save = useMutation({
    mutationFn: () => api.saveNote(u.id, text),
    onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 1800); qc.invalidateQueries({ queryKey: ['user', u.id] }) },
  })
  const owner = me.role === 'owner'
  return (
    <section className="card">
      <h2 className="serif ucard-h">Notes</h2>
      <div className="sub" style={{ marginBottom: 10 }}>Only the team sees this. It is never shown to {u.name?.split(' ')[0] || 'them'} or sent anywhere.</div>
      <textarea className="note-box" value={text} onChange={(e) => setText(e.target.value)} rows={7} maxLength={4000} readOnly={!owner} placeholder={owner ? 'Met at the Lagos meetup. Wants Pidgin in Slack…' : 'No note yet.'} />
      {save.error && <div className="signin-err">{save.error.message}</div>}
      <div className="btn-row" style={{ alignItems: 'center' }}>
        {owner && (
          <button className="btn pri" disabled={save.isPending || text.trim() === (u.note?.body ?? '')} onClick={() => save.mutate()}>
            {save.isPending ? 'Saving…' : saved ? 'Saved' : 'Save note'}
          </button>
        )}
        {u.note && <span className="sub">Last changed by {u.note.updatedBy.split('@')[0]}, {ago(u.note.updatedAt)}</span>}
      </div>
    </section>
  )
}

// MARK: The page

export function UserPage() {
  const { id } = useParams({ from: '/users/$id' })
  const { data: u, error } = useQuery({ queryKey: ['user', id], queryFn: () => api.user(id) })
  const orders = useOrders(u)
  const [copied, setCopied] = useState(false)
  const [tab, setTabState] = useState<Tab>(() => fromSlug(new URLSearchParams(location.search).get('tab')))
  const [tabMenu, setTabMenu] = useState(false)
  const setTab = (t: Tab) => {
    setTabState(t)
    setTabMenu(false)
    const url = new URL(location.href)
    if (t === 'Overview') url.searchParams.delete('tab')
    else url.searchParams.set('tab', slug(t))
    window.history.replaceState(window.history.state, "", url)
  }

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
  const openFeedback = u?.feedback.filter((f) => f.status === 'open').length ?? 0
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
        { what: 'Account created', detail: `${METHOD[u.method] ?? u.method} sign-in${u.signup ? ` on ${PLATFORM_NAME[u.signup.platform]}` : ''}`, when: u.createdAt },
      ]
    : []
  const tabs = u?.deleted ? (['Overview', 'Usage', 'Activity'] as Tab[]) : [...TABS]
  const shown: Tab = tabs.includes(tab) ? tab : 'Overview'

  return (
    <>
      <div className="top" style={{ marginBottom: 20 }}>
        <Back />
      </div>

      <div className="uhead" style={{ marginBottom: 18 }}>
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
            {u?.store && <span className="pill free">{STORE_NAME[u.store]}</span>}
            {u && <span className="pill free">{METHOD[u.method] ?? u.method} sign-in</span>}
            <button className={`email-copy${sk}`} onClick={copy} title="Copy email">
              {u?.email ?? 'loading@example.com'}
              <span className="copied">{copied ? 'Copied' : ''}</span>
            </button>
          </div>
        </div>
      </div>

      {u ? <ActionsBar u={u} /> : <div className="actbar"><div className="actbar-row"><span className="btn skel">Loading actions</span></div></div>}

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

      <nav className="utabs" role="tablist" aria-label="Sections of this person's page">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={shown === t} className={shown === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t}
            {t === 'Feedback' && openFeedback > 0 && <span className="n">{openFeedback}</span>}
          </button>
        ))}
      </nav>
      <div className="utabs-phone">
        <button className="utabs-pick" aria-expanded={tabMenu} onClick={() => setTabMenu((m) => !m)}>
          {shown}
          <span className="sub">{tabs.length} groups</span>
          <Icon name="down" size={16} />
        </button>
        {tabMenu && (
          <div className="actbar-menu" role="menu">
            {tabs.map((t) => (
              <button key={t} role="menuitem" className={`mrow${shown === t ? ' on' : ''}`} onClick={() => setTab(t)}>
                <span>{t}</span>
                {t === 'Feedback' && openFeedback > 0 && <span className="n" style={{ marginLeft: 'auto' }}>{openFeedback}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="utab-body" role="tabpanel" aria-label={shown}>
        {!u && <section className="card"><div className="lbl skel">Loading</div></section>}
        {u && shown === 'Overview' && (
          <>
            <Glance u={u} orders={orders.data} />
            <Platforms u={u} />
          </>
        )}
        {u && shown === 'Plan and billing' && (
          <>
            <BillingCard u={u} />
            <OrdersCard u={u} q={orders} />
          </>
        )}
        {u && shown === 'Usage' && (
          <div className="grid2">
            <section className="card">
              <div className="ucard-row">
                <h2 className="serif ucard-h" style={{ margin: 0 }}>Cloud words</h2>
                <span className="sub">Last 12 weeks</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '14px 0 12px', flexWrap: 'wrap' }}>
                <span className="big">{n(thisWeek)}</span>
                <span className="sub">this week{u.plan === 'free' ? `, of ${n(FREE_WEEKLY_WORDS)} on Free` : ', no limit'}</span>
              </div>
              <Bars values={u.weeks.map((w) => w.words)} height={80} />
              <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                <span>12 weeks ago</span>
                <span>This week</span>
              </div>
            </section>
            {u.cost && !u.deleted ? (
              <CostCard c={u.cost} plan={u.plan} note={u.isTest ? 'Test account' : u.comped ? 'Comped' : u.plan !== 'free' && !u.paying ? 'Not paying' : null} />
            ) : (
              <section className="card"><h2 className="serif ucard-h">Cost</h2><div className="sub">{u.deleted ? 'Not kept for deleted accounts.' : 'Cost needs Finance access.'}</div></section>
            )}
          </div>
        )}
        {u && shown === 'Feedback' && <FeedbackTab u={u} />}
        {u && shown === 'Activity' && <ActivityTab u={u} history={history} />}
        {u && shown === 'Notes' && <NotesTab u={u} />}
      </div>
    </>
  )
}
