import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { dayYear } from '../ui/format'
import type { CodePlan, Codes, CodeRow, NewCode, NewProCode, ProCodeRow } from '../../shared/types'

// Making a code (Yves, 9 Nov 2026): he types the code and picks everything.
// Free Pro: Pro for 1, 3, 6 or 12 months with no card, entered in the app's "Have a code?" box.
// Discount: money off in the checkout, on the plans he picks, for as long as he picks.
// Both: how many people can use it (one, a number, or no limit), once each, and an optional last day.
// From Mobbin: Whop's and Eventbrite's create panels (one column, quick-pick chips, "Unlimited / Limited to").

export type MakerType = 'free' | 'discount'

const PLANS: { id: CodePlan; label: string }[] = [
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
  { id: 'founder', label: 'Founding' },
  { id: 'pass3', label: '3-month pass' },
  { id: 'pass12', label: '12-month pass' },
]

const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40)
const randomCode = (prefix: string) => {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return prefix + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => abc[b % abc.length]).join('')
}

type Uses = 'one' | 'some' | 'any'

export function useMakerState(type: MakerType) {
  const [code, setCode] = useState('')
  const [months, setMonths] = useState(1)
  const [uses, setUses] = useState<Uses>(type === 'free' ? 'some' : 'any')
  const [count, setCount] = useState('50')
  const [lastDay, setLastDay] = useState('')
  const [note, setNote] = useState('')
  const [percent, setPercent] = useState('20')
  const [plans, setPlans] = useState<CodePlan[]>(['monthly', 'yearly'])
  const [lasts, setLasts] = useState<'once' | 'repeating' | 'forever'>('once')
  const [lastsMonths, setLastsMonths] = useState('3')
  return { code, setCode, months, setMonths, uses, setUses, count, setCount, lastDay, setLastDay, note, setNote, percent, setPercent, plans, setPlans, lasts, setLasts, lastsMonths, setLastsMonths }
}
type MakerState = ReturnType<typeof useMakerState>

function maxUses(s: MakerState): number | null {
  if (s.uses === 'one') return 1
  if (s.uses === 'any') return null
  const n = parseInt(s.count, 10)
  return Number.isFinite(n) && n > 0 ? n : null
}
const endsAt = (s: MakerState) => (s.lastDay ? Math.floor(new Date(`${s.lastDay}T23:59:59`).getTime() / 1000) : null)

/** One sentence that says what the code will do, under the form. */
function sentence(type: MakerType, s: MakerState): string {
  const code = clean(s.code) || 'This code'
  const who = s.uses === 'one' ? 'one person' : s.uses === 'any' ? 'anyone who has it' : `up to ${maxUses(s) ?? '…'} people`
  const until = s.lastDay ? `, until ${dayYear(endsAt(s)!)}` : ''
  if (type === 'free') return `${code} gives ${s.months === 12 ? '12 months' : s.months === 1 ? '1 month' : `${s.months} months`} of Pro, free and with no card, to ${who}${until}. Each person can use it once.`
  const names = PLANS.filter((x) => s.plans.includes(x.id)).map((x) => x.label)
  const on = names.length === 0 ? 'no plans yet' : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const subs = s.plans.some((p) => p === 'monthly' || p === 'yearly')
  const long = !subs ? '' : s.lasts === 'once' ? ' on the first payment' : s.lasts === 'forever' ? ' on every payment' : ` for ${s.lastsMonths} months`
  return `${code} takes ${s.percent || '…'}% off${long}, on ${on}, for ${who}${until}. Each person can use it once.`
}

function Choice<T extends string | number>({ value, on, set, children }: { value: T; on: T; set: (v: T) => void; children: React.ReactNode }) {
  return (
    <button type="button" className={`chip${value === on ? ' on' : ''}`} onClick={() => set(value)}>
      {children}
    </button>
  )
}

/** The fields, with an optional explanation for each (the two-column layout shows it on the left). */
export function MakerFields({ type, s, explain }: { type: MakerType; s: MakerState; explain?: boolean }) {
  const row = (label: string, why: string, body: React.ReactNode) => (
    <div className={explain ? 'mk-row two' : 'mk-row'}>
      <div className="mk-l">
        <span className="lbl">{label}</span>
        {explain && <span className="sub">{why}</span>}
      </div>
      <div className="mk-c">{body}</div>
    </div>
  )
  const subs = s.plans.some((p) => p === 'monthly' || p === 'yearly')
  return (
    <>
      {row(
        'Code',
        type === 'free' ? 'What people type in Sayd, under Plan and account, Have a code?' : 'What people type in the checkout.',
        <div className="mk-code">
          <input className="mono" value={s.code} onChange={(e) => s.setCode(clean(e.target.value))} placeholder={type === 'free' ? 'SAYDTRIAL' : 'LAUNCH50'} maxLength={40} />
          <button type="button" className="link" onClick={() => s.setCode(randomCode(type === 'free' ? 'PRO' : 'SAVE'))}>Make one up</button>
        </div>
      )}
      {type === 'free' &&
        row(
          'Pro for',
          'Pro starts when they enter it and ends by itself. Nothing to cancel.',
          <div className="mk-chips">
            {[1, 3, 6, 12].map((m) => (
              <Choice key={m} value={m} on={s.months} set={s.setMonths}>{m === 1 ? '1 month' : `${m} months`}</Choice>
            ))}
          </div>
        )}
      {type === 'discount' && (
        <>
          {row(
            'Discount',
            'Percentage off. 100% makes that purchase free.',
            <div className="mk-chips">
              {['10', '20', '30', '50', '100'].map((p) => (
                <Choice key={p} value={p} on={s.percent} set={s.setPercent}>{p}%</Choice>
              ))}
              <span className="mk-num">
                <input inputMode="numeric" value={s.percent} onChange={(e) => s.setPercent(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-label="Percentage off" />%
              </span>
            </div>
          )}
          {row(
            'Works on',
            'The plans this code can be used for.',
            <div className="mk-chips">
              {PLANS.map((p) => {
                const on = s.plans.includes(p.id)
                return (
                  <button key={p.id} type="button" className={`chip${on ? ' on' : ''}`} onClick={() => s.setPlans(on ? s.plans.filter((x) => x !== p.id) : [...s.plans, p.id])}>
                    {p.label}
                  </button>
                )
              })}
            </div>
          )}
          {subs &&
            row(
              'On Monthly and Yearly',
              'How many payments the discount lasts for.',
              <div className="mk-chips">
                <Choice value="once" on={s.lasts} set={s.setLasts}>First payment</Choice>
                <Choice value="repeating" on={s.lasts} set={s.setLasts}>A number of months</Choice>
                <Choice value="forever" on={s.lasts} set={s.setLasts}>Every payment</Choice>
                {s.lasts === 'repeating' && (
                  <span className="mk-num">
                    <input inputMode="numeric" value={s.lastsMonths} onChange={(e) => s.setLastsMonths(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label="Months" />months
                  </span>
                )}
              </div>
            )}
        </>
      )}
      {row(
        'Who can use it',
        'Each person can use it once, whichever you pick.',
        <div className="mk-chips">
          <Choice value="one" on={s.uses} set={s.setUses}>One person</Choice>
          <Choice value="some" on={s.uses} set={s.setUses}>A number of people</Choice>
          <Choice value="any" on={s.uses} set={s.setUses}>No limit</Choice>
          {s.uses === 'some' && (
            <span className="mk-num">
              <input inputMode="numeric" value={s.count} onChange={(e) => s.setCount(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-label="How many people" />people
            </span>
          )}
        </div>
      )}
      {row(
        'Last day',
        'Optional. After this day the code stops working.',
        <div className="mk-date">
          <input type="date" value={s.lastDay} min={new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)} onChange={(e) => s.setLastDay(e.target.value)} />
          {s.lastDay && <button type="button" className="link" onClick={() => s.setLastDay('')}>No last day</button>}
        </div>
      )}
      {row(
        'Who it’s for',
        'Optional, only you see it.',
        <input className="mk-note" value={s.note} onChange={(e) => s.setNote(e.target.value)} placeholder={type === 'free' ? 'University tech club' : 'Launch week'} maxLength={200} />
      )}
    </>
  )
}

/** Makes the code. Returns the mutation and what to send. */
export function useMakeCode(type: MakerType, s: MakerState, onMade: (code: string) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (type === 'free') {
        const input: NewProCode = { code: clean(s.code), months: s.months, maxUses: maxUses(s), endsAt: endsAt(s), note: s.note || undefined }
        return { free: await api.addProCode(input) }
      }
      const input: NewCode = {
        kind: 'custom', code: clean(s.code), name: s.note || undefined, endsAt: endsAt(s), percent: parseInt(s.percent, 10), plans: s.plans,
        duration: s.plans.some((p) => p === 'monthly' || p === 'yearly') ? s.lasts : 'once', months: s.lasts === 'repeating' ? parseInt(s.lastsMonths, 10) : null, maxUses: maxUses(s),
      }
      return { discount: await api.addCode(input) }
    },
    onSuccess: (r: { free?: ProCodeRow; discount?: CodeRow }) => {
      qc.setQueryData<Codes>(['codes'], (d) =>
        d ? { ...d, proCodes: r.free ? [r.free, ...d.proCodes] : d.proCodes, codes: r.discount ? [r.discount, ...d.codes] : d.codes } : d
      )
      onMade((r.free?.code ?? r.discount?.code) || '')
    },
  })
}

export function ready(type: MakerType, s: MakerState) {
  if (clean(s.code).length < 3) return false
  if (s.uses === 'some' && !maxUses(s)) return false
  if (type === 'discount') {
    const p = parseInt(s.percent, 10)
    if (!(p >= 1 && p <= 100) || !s.plans.length) return false
    if (s.lasts === 'repeating' && !(parseInt(s.lastsMonths, 10) >= 1)) return false
  }
  return true
}

export { sentence }
