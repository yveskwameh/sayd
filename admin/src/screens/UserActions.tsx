import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { api } from '../api'
import { Icon, type IconName } from '../ui/icons'
import { dayYear, n, plural } from '../ui/format'
import { useMe } from '../me'
import { FREE_WEEKLY_WORDS, type UserActionRequest, type UserDetail, type UserEvent } from '../../shared/types'

// Phase 2 (Yves, 6 Nov 2026): owners act on an account from its page. Each action opens a panel in the card that
// says exactly what will happen (from the Meetup and Basecamp confirmations), asks for a reason that goes into the
// history, and for a delete asks for the email to be typed (from Laravel Cloud). Nothing happens until the
// "Yes, ..." button.

type Kind = UserActionRequest['action']

const DAY = 86_400
const COMP_LENGTHS = [
  { label: '1 month', days: 30 },
  { label: '3 months', days: 91 },
  { label: '1 year', days: 365 },
  { label: 'For good', days: 0 },
]

export function Panel({ u, kind, onDone }: { u: UserDetail; kind: Kind; onDone: (msg: string) => void }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const thisWeek = u.weeks[u.weeks.length - 1]?.words ?? 0
  const [reason, setReason] = useState('')
  const [length, setLength] = useState(30)
  const [words, setWords] = useState('0')
  const [name, setName] = useState(u.name)
  const [email, setEmail] = useState(u.email)
  const [confirm, setConfirm] = useState('')
  const [days, setDays] = useState('7')
  const daysN = Math.round(Number(days.replace(/[^\d]/g, '')) || 0)

  const until = length ? Math.floor(Date.now() / 1000) + length * DAY : null
  const wordsN = Math.max(0, Math.round(Number(words.replace(/[^\d]/g, '')) || 0))
  const nameChanged = name.trim() !== u.name
  const emailChanged = email.trim().toLowerCase() !== u.email
  const signIns = u.sessions.length

  const run = useMutation({
    mutationFn: (a: UserActionRequest) => api.userAction(u.id, a),
    onSuccess: (_r, a) => {
      qc.invalidateQueries({ queryKey: ['users'] })
      qc.invalidateQueries({ queryKey: ['overview'] })
      qc.invalidateQueries({ queryKey: ['finance'] })
      if (a.action === 'delete') {
        qc.removeQueries({ queryKey: ['user', u.id] })
        navigate({ to: '/users' })
        return
      }
      qc.invalidateQueries({ queryKey: ['user', u.id] })
      qc.invalidateQueries({ queryKey: ['orders', u.id] })
      onDone(DONE[a.action])
    },
  })

  const spec: { title: string; icon: IconName; yes: string; danger?: boolean; points: string[]; fields?: React.ReactNode; ready: boolean; request: () => UserActionRequest } = (() => {
    const r = reason.trim()
    switch (kind) {
      case 'comp':
        return {
          title: 'Give Pro for free',
          icon: 'gift',
          yes: length ? `Yes, give Pro until ${dayYear(until!)}` : 'Yes, give Pro for good',
          points: [
            'They get Pro straight away: unlimited cloud words, Polish and Structure, AI summary.',
            'It shows as Comped and never counts as income.',
            length ? `On ${dayYear(until!)} they go back to Free by themselves.` : 'It lasts until you end it here.',
            'No email is sent. Sayd shows Pro the next time it checks the account.',
          ],
          fields: (
            <div className="field">
              <span className="lbl">For how long</span>
              <div className="chips" style={{ margin: 0 }}>
                {COMP_LENGTHS.map((l) => (
                  <button type="button" key={l.label} className={`chip${length === l.days ? ' on' : ''}`} aria-pressed={length === l.days} onClick={() => setLength(l.days)}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          ),
          ready: r.length >= 3,
          request: () => ({ action: 'comp', until, reason: r }),
        }
      case 'uncomp':
        return {
          title: 'End free Pro',
          icon: 'gift',
          yes: 'Yes, end free Pro now',
          points: ['They go back to Free now, with 4,000 cloud words a week.', 'Their history, Dictionary and settings stay on their Mac.', 'No email is sent.'],
          ready: r.length >= 3,
          request: () => ({ action: 'uncomp', reason: r }),
        }
      case 'words':
        return {
          title: "Set this week's cloud words",
          icon: 'reset',
          yes: `Yes, set to ${n(wordsN)}`,
          points: [
            `This week's count goes from ${n(thisWeek)} to ${n(wordsN)}.`,
            u.plan === 'free'
              ? `Free allows ${n(FREE_WEEKLY_WORDS)} a week, so they'll have ${n(Math.max(0, FREE_WEEKLY_WORDS - wordsN))} left until Monday.`
              : 'Their plan has no weekly limit, so this only changes the count.',
            'The count starts again on Monday anyway.',
          ],
          fields: (
            <>
              <div className="chips" style={{ marginBottom: 10 }}>
                <button type="button" className={`chip${wordsN === 0 ? ' on' : ''}`} onClick={() => setWords('0')}>Reset to 0</button>
                <button type="button" className={`chip${wordsN === Math.max(0, thisWeek - 1000) && thisWeek > 0 ? ' on' : ''}`} onClick={() => setWords(String(Math.max(0, thisWeek - 1000)))}>
                  Give back 1,000
                </button>
              </div>
              <label className="field">
                <span className="lbl">Words used this week</span>
                <input inputMode="numeric" value={words} onChange={(e) => setWords(e.target.value)} aria-label="Words used this week" />
              </label>
            </>
          ),
          ready: r.length >= 3 && wordsN !== thisWeek,
          request: () => ({ action: 'words', words: wordsN, reason: r }),
        }
      case 'edit':
        return {
          title: 'Edit name or email',
          icon: 'edit',
          yes: emailChanged ? 'Yes, change the email' : 'Yes, save the name',
          points: emailChanged
            ? [
                `They're signed out of Sayd on ${signIns === 1 ? 'their Mac' : `every Mac (${signIns})`} and sign in again with ${email.trim().toLowerCase() || 'the new email'}, which confirms it.`,
                'Both addresses get an email saying what changed, so they can reply if they didn\'t ask for it.',
                'Polar keeps sending receipts to the old address until they change it in the billing portal.',
              ]
            : ['The new name shows in Sayd and in emails from now on.', 'They stay signed in. No email is sent.'],
          fields: (
            <>
              <label className="field">
                <span className="lbl">Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
              </label>
              <label className="field">
                <span className="lbl">Email</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              </label>
            </>
          ),
          ready: r.length >= 3 && (nameChanged || emailChanged) && !!name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()),
          request: () => ({ action: 'edit', ...(nameChanged ? { name: name.trim() } : {}), ...(emailChanged ? { email: email.trim() } : {}), reason: r }),
        }
      case 'signout':
        return {
          title: 'Sign out everywhere',
          icon: 'signout',
          yes: 'Yes, sign them out everywhere',
          points: [
            signIns ? `${plural(signIns, 'sign-in')} ${signIns === 1 ? 'ends' : 'end'} straight away.` : "They aren't signed in anywhere right now, so nothing changes.",
            'They sign in again with Google or an email code. Their plan and words stay as they are.',
          ],
          ready: r.length >= 3,
          request: () => ({ action: 'signout', reason: r }),
        }
      case 'suspend':
        return {
          title: 'Suspend',
          icon: 'pause',
          yes: 'Yes, suspend',
          danger: true,
          points: [
            'Cloud dictation, polishing and summaries stop for this account straight away.',
            'Sayd keeps working privately on their Mac, and they can still sign in.',
            'Payments aren\'t touched. Cancel or refund from Plan and billing if that\'s needed too.',
            'You can unsuspend at any time.',
          ],
          ready: r.length >= 3,
          request: () => ({ action: 'suspend', reason: r }),
        }
      case 'unsuspend':
        return {
          title: 'Unsuspend',
          icon: 'play',
          yes: 'Yes, unsuspend',
          points: ['The cloud works again for this account straight away.'],
          ready: r.length >= 3,
          request: () => ({ action: 'unsuspend', reason: r }),
        }
      case 'delete':
        return {
          title: 'Delete account',
          icon: 'trash',
          yes: 'Yes, delete this account',
          danger: true,
          points: [
            'They\'re signed out everywhere and their account disappears from Sayd straight away.',
            'It\'s kept for 30 days under Users, Deleted, with your reason, so you can restore it on the free plan. After that it\'s erased for good.',
            ...(u.plan === 'pro' && u.paying ? [`Their Pro subscription is cancelled in ${u.store === 'play' ? 'Google Play' : 'Polar'} first, so they aren\'t charged again. No refund is made; refund first from Plan and billing if needed.`] : []),
            ...(u.plan === 'founder' ? ['Their founding place and Pro for life are given up.'] : []),
            'Their history, Dictionary and settings stay on their Mac.',
            'The Team history keeps a line saying you deleted it, with your reason.',
          ],
          fields: (
            <label className="field">
              <span className="lbl">To confirm, type {u.email}</span>
              <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder={u.email} />
            </label>
          ),
          ready: r.length >= 3 && confirm.trim().toLowerCase() === u.email,
          request: () => ({ action: 'delete', reason: r, confirm: confirm.trim() }),
        }
      case 'billing_cancel':
        return {
          title: 'Cancel at period end',
          icon: 'calendar',
          yes: 'Yes, stop renewal',
          points: [
            u.store === 'play' ? 'Google Play stops renewing the subscription. Nothing is refunded.' : 'Polar stops renewing the subscription. Nothing is refunded.',
            `They keep Pro until ${u.renewsAt ? dayYear(u.renewsAt) : 'the end of the time they paid for'}, then go back to Free by themselves.`,
            u.store === 'play' ? 'Google emails them that it was cancelled. They can turn renewal back on in Google Play.' : 'They can turn renewal back on from Keep Pro in Sayd.',
          ],
          ready: r.length >= 3,
          request: () => ({ action: 'billing_cancel', reason: r }),
        }
      case 'billing_refund':
        return {
          title: u.plan === 'founder' ? 'Refund the founding place' : 'Refund and end Pro now',
          icon: 'refund',
          yes: u.plan === 'founder' ? 'Yes, refund and take the place back' : 'Yes, refund and end Pro',
          danger: true,
          points: [
            u.store === 'play'
              ? 'Google Play refunds the latest payment in full to their card, in their currency. Google takes back its fee too.'
              : 'Polar refunds the latest payment in full. Polar keeps its own fee.',
            u.plan === 'founder' ? 'Their founding place goes back to the pool and they go back to Free now.' : 'Pro ends now and the subscription is stopped, so they aren\'t charged again.',
            'Earlier payments aren\'t refunded. Refund those in the store itself if needed.',
            'Banks take 5 to 10 business days to show the money.',
          ],
          ready: r.length >= 3,
          request: () => ({ action: 'billing_refund', reason: r }),
        }
      case 'billing_extend':
        return {
          title: 'Give extra days',
          icon: 'gift',
          yes: `Yes, add ${plural(daysN, 'day')}`,
          points: [
            `Their next payment moves ${plural(daysN, 'day')} later${u.renewsAt ? `, from ${dayYear(u.renewsAt)} to ${dayYear(u.renewsAt + daysN * DAY)}` : ''}.`,
            'They keep Pro for those days at no charge. Google Play emails them the new date.',
          ],
          fields: (
            <>
              <div className="chips" style={{ marginBottom: 10 }}>
                {[7, 14, 30].map((d) => (
                  <button type="button" key={d} className={`chip${daysN === d ? ' on' : ''}`} aria-pressed={daysN === d} onClick={() => setDays(String(d))}>
                    {plural(d, 'day')}
                  </button>
                ))}
              </div>
              <label className="field">
                <span className="lbl">Days to add (1 to 365)</span>
                <input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days to add" />
              </label>
            </>
          ),
          ready: r.length >= 3 && daysN >= 1 && daysN <= 365,
          request: () => ({ action: 'billing_extend', days: daysN, reason: r }),
        }
      case 'restore':
        return {
          title: 'Restore account',
          icon: 'reset',
          yes: 'Yes, restore on Free',
          points: [
            `${u.email} can sign in again with ${u.method === 'google' ? 'Google' : 'an email code'}, with the same name.`,
            'They come back on the free plan, with their weekly word counts. A plan, pass or founding place doesn\'t come back; they upgrade again in Sayd.',
            'No email is sent, so tell them yourself.',
          ],
          ready: r.length >= 3,
          request: () => ({ action: 'restore', reason: r }),
        }
    }
  })()

  return (
    <form
      className="act-panel"
      onSubmit={(e) => {
        e.preventDefault()
        if (spec.ready && !run.isPending) run.mutate(spec.request())
      }}
    >
      <div className="act-head">
        <span className={`lrow-ic${spec.danger ? ' dng' : ''}`}>
          <Icon name={spec.icon} size={18} />
        </span>
        <h3 className="serif">{spec.title}</h3>
      </div>
      <div className="lbl" style={{ margin: '14px 0 6px' }}>What happens</div>
      <ul className="act-points">
        {spec.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {spec.fields}
      <label className="field">
        <span className="lbl">Reason (goes into the history)</span>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder={PLACEHOLDER[kind]} />
      </label>
      {run.error && <div className="signin-err">{run.error.message}</div>}
      <div className="price-acts" style={{ marginTop: 0 }}>
        <button className={`btn ${spec.danger ? 'dng-fill' : 'pri'}`} disabled={!spec.ready || run.isPending}>
          {run.isPending ? 'Working…' : spec.yes}
        </button>
        <button type="button" className="btn" onClick={() => onDone('')}>Never mind</button>
      </div>
    </form>
  )
}

const PLACEHOLDER: Record<Kind, string> = {
  comp: 'Tester, a friend, a make-good after an outage…',
  uncomp: 'Testing is over…',
  words: 'Hit the limit because of a bug…',
  edit: 'They asked by email on 6 November…',
  signout: 'Lost their Mac…',
  suspend: 'Shared account, calling the server from outside the app…',
  unsuspend: 'Sorted out by email…',
  delete: 'Deletion request by email on 6 November…',
  restore: 'They asked to come back by email…',
  billing_cancel: 'They asked to cancel by email…',
  billing_refund: 'Asked for a refund within 30 days…',
  billing_extend: 'Make-good after the outage on 20 November…',
}

const DONE: Record<Kind, string> = {
  comp: 'Pro given for free.',
  uncomp: 'Free Pro ended.',
  words: "This week's words are set.",
  edit: 'Saved.',
  signout: 'Signed out everywhere.',
  suspend: 'Suspended. The cloud is off for this account.',
  unsuspend: 'Unsuspended. The cloud works again.',
  delete: 'Deleted.',
  restore: 'Restored on the free plan.',
  billing_cancel: 'Renewal stopped. They keep Pro until the end of the paid time.',
  billing_refund: 'Refunded. Pro ended.',
  billing_extend: 'Extra days added. The next payment moved later.',
}

/**
 * The action buttons under the person's name (option A, Yves 20 Nov 2026): always there, whichever tab is open.
 * On phones they fold into one Actions button. Choosing one opens its panel right under the row.
 */
export function ActionsBar({ u }: { u: UserDetail }) {
  const me = useMe()
  const [open, setOpen] = useState<Kind | null>(null)
  const [menu, setMenu] = useState(false)
  const [done, setDone] = useState('')
  const owner = me.role === 'owner'
  const paysForPro = (u.plan === 'pro' && !u.comped && u.paying) || u.plan === 'founder'

  const buttons: { kind: Kind; label: string; icon: IconName; disabled?: string; danger?: boolean }[] = u.deleted ? [{ kind: 'restore', label: 'Restore account', icon: 'reset' }] : [
    u.comped
      ? { kind: 'uncomp', label: 'End free Pro', icon: 'gift' }
      : { kind: 'comp', label: 'Give Pro for free', icon: 'gift', disabled: paysForPro ? (u.plan === 'founder' ? 'Founding members have Pro for life.' : 'Already pays for Pro. Use Give extra days in Plan and billing.') : undefined },
    { kind: 'words', label: "Set this week's words", icon: 'reset' },
    { kind: 'edit', label: 'Edit name or email', icon: 'edit' },
    { kind: 'signout', label: 'Sign out everywhere', icon: 'signout' },
    u.suspended ? { kind: 'unsuspend', label: 'Unsuspend', icon: 'play' } : { kind: 'suspend', label: 'Suspend', icon: 'pause' },
    { kind: 'delete', label: 'Delete account', icon: 'trash', danger: true },
  ]
  const pick = (k: Kind) => {
    setDone('')
    setMenu(false)
    setOpen(k)
  }

  return (
    <div className="actbar">
      <div className="actbar-row" role="toolbar" aria-label="Account actions">
        {buttons.map((b) => (
          <button key={b.kind} className={`btn${b.danger ? ' dng' : ''}${open === b.kind ? ' on' : ''}`} disabled={!owner || !!b.disabled} title={b.disabled} onClick={() => pick(b.kind)}>
            <Icon name={b.icon} size={16} />
            {b.label}
          </button>
        ))}
      </div>
      <div className="actbar-phone">
        <button className="btn" aria-expanded={menu} onClick={() => setMenu((m) => !m)} disabled={!owner}>
          Actions
          <Icon name="down" size={16} />
        </button>
        {menu && (
          <div className="actbar-menu" role="menu">
            {buttons.map((b) => (
              <button key={b.kind} role="menuitem" className={`mrow${b.danger ? ' dng' : ''}`} disabled={!!b.disabled} onClick={() => pick(b.kind)}>
                <Icon name={b.icon} size={16} />
                <span>{b.label}</span>
                {b.disabled && <span className="sub" style={{ marginLeft: 'auto', fontSize: 12 }}>Not now</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      {!owner && <div className="sub" style={{ fontSize: 12 }}>Only owners can change accounts.</div>}
      {done && (
        <div className="ok-note" role="status">
          <Icon name="spark" size={16} />
          {done}
        </div>
      )}
      {open && (
        <section className="card actbar-panel">
          <Panel
            u={u}
            kind={open}
            onDone={(msg) => {
              setOpen(null)
              setDone(msg)
            }}
          />
        </section>
      )}
    </div>
  )
}

/** One line of the person's history, in words. */
export function eventText(e: UserEvent): { what: string; detail: string } {
  const d = e.detail as Record<string, any>
  const by = e.actor.split('@')[0]
  const why = e.reason ? ` · ${e.reason}` : ''
  const what: string = (() => {
    switch (e.action) {
      case 'comp':
        return d.until ? `Given Pro for free until ${dayYear(d.until)}` : 'Given Pro for free, for good'
      case 'uncomp':
        return 'Free Pro ended'
      case 'words':
        return `Cloud words set from ${n(d.before ?? 0)} to ${n(d.after ?? 0)}`
      case 'edit':
        return d.email ? `Email changed from ${d.email.from} to ${d.email.to}` : d.name ? `Name changed from ${d.name.from || 'no name'} to ${d.name.to}` : 'Edited'
      case 'signout':
        return `Signed out everywhere (${plural(d.sessions ?? 0, 'sign-in')})`
      case 'suspend':
        return 'Suspended'
      case 'unsuspend':
        return 'Unsuspended'
      case 'marked_test':
        return 'Marked as a test account'
      case 'unmarked_test':
        return 'Counted as a real account'
      case 'delete':
        return 'Deleted'
      case 'restore':
        return 'Restored on the free plan'
      case 'billing_cancel':
        return `Renewal stopped${d.store === 'play' ? ' on Google Play' : d.store === 'polar' ? ' on Polar' : ''}`
      case 'billing_refund':
        return `Refunded${d.orderId ? ` order ${d.orderId}` : ''} and ended ${d.store === 'play' ? 'on Google Play' : 'on Polar'}`
      case 'billing_extend':
        return `Gave ${plural(d.days ?? 0, 'extra day')}${d.until ? `, renews ${dayYear(d.until)}` : ''}`
      default:
        return e.action
    }
  })()
  return { what, detail: `By ${by}${why}` }
}
