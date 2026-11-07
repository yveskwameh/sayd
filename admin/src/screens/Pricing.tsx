import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { FinanceTabs } from '../shell'
import { Icon } from '../ui/icons'
import { dayYear, money, n, plural } from '../ui/format'
import { PRICE_NAMES, type PlacesChangeResult, type PriceChangeResult, type PriceKey, type Pricing } from '../../shared/types'

// One place for every price. A change goes to Polar first, then the website, the Mac app and the emails
// read it within a minute. People already paying get an email and move after the notice period.

const KEYS: PriceKey[] = ['pro_monthly', 'pro_yearly', 'founder']
const PER: Record<PriceKey, string> = { pro_monthly: 'a month', pro_yearly: 'a year', founder: 'once' }
const DAY = 86_400

/** "8", "8.5", "$8.50" → 850 cents; anything else → null. */
function toCents(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '')
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}

/** What the yearly price means next to the monthly one, the way the website and the app say it. */
function yearlyLine(yearly: number, monthly: number) {
  const perMonth = Math.round(yearly / 12)
  const saving = Math.round((1 - yearly / (monthly * 12)) * 100)
  if (saving <= 0) return { text: `${money(perMonth)} a month, no saving on 12 monthly payments`, warn: true }
  return { text: `${money(perMonth)} a month, ${saving}% off 12 monthly payments`, warn: false }
}

function effects(p: Pricing, key: PriceKey, cents: number) {
  const from = p.prices[key]
  const rise = cents > from
  const lines: string[] = [
    `New buyers pay ${money(cents)} ${PER[key]} on Polar's checkout from now on.`,
    `Sayd's emails use ${money(cents)} straight away, the Mac app the next time its window opens, and the website once it rebuilds, in about 2 minutes.`,
  ]
  if (key === 'founder') {
    lines.push(p.founders ? `The ${plural(p.founders, 'founding member')} who already paid keep what they paid.` : 'Nobody has bought a founding place yet.')
  } else {
    const people = p.payers[key]
    if (!people) lines.push(`Nobody pays for Pro ${key === 'pro_yearly' ? 'yearly' : 'monthly'} yet, so no one else is affected.`)
    else if (rise) {
      const date = dayYear(Math.floor(Date.now() / 1000) + p.noticeDays * DAY)
      lines.push(`${plural(people, 'person', 'people')} already paying get an email today and pay ${money(cents)} from their first renewal after ${date}, ${p.noticeDays} days' notice as your Terms promise.`)
    } else lines.push(`${plural(people, 'person', 'people')} already paying get an email today and pay ${money(cents)} from their next renewal.`)
  }
  return lines
}

function PriceCard({ k, p }: { k: PriceKey; p: Pricing }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [review, setReview] = useState(false)
  const [done, setDone] = useState<PriceChangeResult | null>(null)
  const cents = toCents(text)
  const valid = cents !== null && cents >= 100 && cents <= 100_000 && cents !== p.prices[k]
  const save = useMutation({
    mutationFn: () => api.setPrice(k, cents!),
    onSuccess: (r) => {
      setDone(r)
      setEditing(false)
      setReview(false)
      qc.invalidateQueries({ queryKey: ['pricing'] })
      qc.invalidateQueries({ queryKey: ['money'] })
    },
  })
  const close = () => {
    setEditing(false)
    setReview(false)
    save.reset()
  }
  const pending = p.pending.filter((x) => x.key === k)
  const updated = p.updated[k]
  const yl = k === 'pro_yearly' ? yearlyLine(editing && cents ? cents : p.prices.pro_yearly, p.prices.pro_monthly) : null
  const people = k === 'founder' ? `${n(p.founders)} of ${n(p.places)} places taken` : `${plural(p.payers[k], 'person pays', 'people pay')} this way`
  const hint = cents === null ? '' : cents === p.prices[k] ? "That's the price today." : cents < 100 || cents > 100_000 ? 'Use an amount between $1 and $1,000.' : ''

  return (
    <section className="card price-card">
      <div className="ucard-row">
        <span className="lbl">{PRICE_NAMES[k]}</span>
        <span className="sub">{people}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '10px 0 4px' }}>
        <span className="big">{money(p.prices[k])}</span>
        <span className="sub">{PER[k]}</span>
      </div>
      {yl && !editing && <div className={`sub${yl.warn ? ' warn-t' : ''}`}>{yl.text}</div>}
      {k === 'founder' && !editing && <div className="sub">Pro for life, first {n(p.places)} people</div>}
      {pending.map((x) => (
        <div key={x.toCents} className="price-pending">
          <Icon name="clock" size={14} />
          {plural(x.people, 'person moves', 'people move')} to {money(x.toCents)} {x.dueAt * 1000 > Date.now() ? `after ${dayYear(x.dueAt)}` : 'at their next renewal'}
        </div>
      ))}

      {done && (
        <div className="card ok-card price-done">
          <b style={{ fontWeight: 600 }}>Changed to {money(done.toCents)}</b>
          <div className="sub">
            {done.subscribers ? `${plural(done.subscribers, 'person', 'people')} already paying ${done.subscribers === 1 ? 'is' : 'are'} being emailed. ` : 'Polar, the app and the emails use it now. '}
            {done.websiteRebuilding ? 'The website is rebuilding with it, about 2 minutes.' : "The website didn't rebuild: add its rebuild link below."}
          </div>
          <button className="link" style={{ marginTop: 6 }} onClick={() => setDone(null)}>
            Done
          </button>
        </div>
      )}

      {k === 'founder' && !editing && <FoundingPlaces p={p} />}

      {editing ? (
        <form
          className="price-edit"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) setReview(true)
          }}
        >
          {!review ? (
            <>
              <label className="field" style={{ marginBottom: 6 }}>
                <span className="lbl">New price, in US dollars, {PER[k]}</span>
                <span className="money-in">
                  <span aria-hidden>$</span>
                  <input inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={(p.prices[k] / 100).toString()} aria-label={`New ${PRICE_NAMES[k]} price in dollars`} />
                </span>
              </label>
              <div className={`sub${hint || yl?.warn ? ' warn-t' : ''}`} style={{ minHeight: 18, fontSize: 12 }}>
                {hint || (yl && cents ? yl.text : 'Before tax. Polar adds sales tax or VAT where it applies.')}
              </div>
              <div className="price-acts">
                <button className="btn pri" disabled={!valid}>Review change</button>
                <button type="button" className="btn" onClick={close}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              <div className="price-from">
                <span className="sub">{money(p.prices[k])}</span>
                <Icon name="next" size={14} />
                <b>{money(cents!)} {PER[k]}</b>
              </div>
              <ul className="price-effects">
                {effects(p, k, cents!).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              {save.error && <div className="signin-err" style={{ marginTop: 10, marginBottom: 0 }}>{save.error.message}</div>}
              <div className="price-acts">
                <button type="button" className="btn pri" onClick={() => save.mutate()} disabled={save.isPending}>
                  {save.isPending ? 'Changing…' : `Yes, change to ${money(cents!)}`}
                </button>
                <button type="button" className="btn" onClick={() => setReview(false)} disabled={save.isPending}>
                  Back
                </button>
              </div>
            </>
          )}
        </form>
      ) : (
        <div className="price-foot">
          <span className="sub" style={{ fontSize: 12 }}>
            {updated?.at ? `Changed ${dayYear(updated.at)}${updated.by ? ` by ${updated.by.split('@')[0]}` : ''}` : 'Launch price'}
          </span>
          {p.canEdit && (
            <button
              className="btn"
              onClick={() => {
                setText('')
                setDone(null)
                setEditing(true)
              }}
            >
              <Icon name="tag" size={16} />
              Change price
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/** How many founding places there are, changed by owners (Yves, 7 Nov 2026). Never below the places already taken. */
function FoundingPlaces({ p }: { p: Pricing }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [review, setReview] = useState(false)
  const [done, setDone] = useState<PlacesChangeResult | null>(null)
  const t = text.replace(/[,\s]/g, '')
  const num = /^\d{1,5}$/.test(t) ? Number(t) : null
  const hint =
    num === null ? (t ? 'Use a whole number.' : '')
    : num === p.places ? "That's the number today."
    : num < Math.max(1, p.founders) ? (p.founders ? `${n(p.founders)} ${p.founders === 1 ? 'place is' : 'places are'} taken, so use ${n(p.founders)} or more.` : 'Use 1 or more.')
    : num > 10_000 ? 'Use 10,000 or fewer.'
    : ''
  const valid = num !== null && !hint
  const save = useMutation({
    mutationFn: () => api.setFoundingPlaces(num!),
    onSuccess: (r) => {
      setDone(r)
      setEditing(false)
      setReview(false)
      for (const q of ['pricing', 'overview', 'founders']) qc.invalidateQueries({ queryKey: [q] })
    },
  })
  const close = () => {
    setEditing(false)
    setReview(false)
    save.reset()
  }
  const left = (x: number) => Math.max(0, x - p.founders)

  return (
    <div className="places">
      {done && (
        <div className="card ok-card price-done">
          <b style={{ fontWeight: 600 }}>{n(done.places)} founding places</b>
          <div className="sub">
            {n(left(done.places))} left. The apps and emails use it now.{' '}
            {done.websiteRebuilding ? 'The website is rebuilding with it, about 2 minutes.' : "The website didn't rebuild: add its rebuild link below."}
          </div>
          <button className="link" style={{ marginTop: 6 }} onClick={() => setDone(null)}>Done</button>
        </div>
      )}
      {editing ? (
        <form
          className="price-edit"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) setReview(true)
          }}
        >
          {!review ? (
            <>
              <label className="field" style={{ marginBottom: 6 }}>
                <span className="lbl">Number of founding places</span>
                <input inputMode="numeric" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={String(p.places)} aria-label="Number of founding places" />
              </label>
              <div className={`sub${hint ? ' warn-t' : ''}`} style={{ minHeight: 18, fontSize: 12 }}>
                {hint || (num !== null ? `${n(left(num))} would be left to buy.` : `${n(p.founders)} taken today.`)}
              </div>
              <div className="price-acts">
                <button className="btn pri" disabled={!valid}>Review change</button>
                <button type="button" className="btn" onClick={close}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              <div className="price-from">
                <span className="sub">{n(p.places)} places</span>
                <Icon name="next" size={14} />
                <b>{n(num!)} places</b>
              </div>
              <ul className="price-effects">
                <li>{n(p.founders)} {p.founders === 1 ? 'is' : 'are'} taken, so {n(left(num!))} {left(num!) === 1 ? 'is' : 'are'} left to buy. Checkout says sold out once all {n(num!)} are taken.</li>
                <li>The Mac and Windows apps show it the next time their window opens, and the website once it rebuilds, in about 2 minutes.</li>
                <li>The founding member email says "No. N of {n(num!)}". Founders who already joined keep their number.</li>
              </ul>
              {save.error && <div className="signin-err" style={{ marginTop: 10, marginBottom: 0 }}>{save.error.message}</div>}
              <div className="price-acts">
                <button type="button" className="btn pri" onClick={() => save.mutate()} disabled={save.isPending}>
                  {save.isPending ? 'Changing…' : `Yes, change to ${n(num!)} places`}
                </button>
                <button type="button" className="btn" onClick={() => setReview(false)} disabled={save.isPending}>Back</button>
              </div>
            </>
          )}
        </form>
      ) : (
        <div className="price-foot">
          <span className="sub" style={{ fontSize: 12 }}>
            {n(p.places)} places, {n(left(p.places))} left.{' '}
            {p.placesUpdated ? `Changed ${dayYear(p.placesUpdated.at)}${p.placesUpdated.by ? ` by ${p.placesUpdated.by.split('@')[0]}` : ''}` : 'Launch number'}
          </span>
          {p.canEdit && (
            <button
              className="btn"
              onClick={() => {
                setText('')
                setDone(null)
                setEditing(true)
              }}
            >
              <Icon name="users" size={16} />
              Change places
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Owners paste the website's Cloudflare deploy hook here, so a price change rebuilds getsayd.xyz. Works from a phone. */
function WebsiteLink({ p }: { p: Pricing }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const save = useMutation({
    mutationFn: (v: string) => api.saveSetting('web_deploy_hook', v),
    onSuccess: () => {
      setEditing(false)
      setValue('')
      qc.invalidateQueries({ queryKey: ['pricing'] })
    },
  })
  return (
    <section className="card" style={{ marginTop: 14 }}>
      <div className="ucard-row">
        <span className="lbl">Website rebuild link</span>
        <span className={`pill ${p.webHook.set ? 'pro' : 'lim'}`}>{p.webHook.set ? `Saved, ends ${p.webHook.ending}` : 'Not saved yet'}</span>
      </div>
      <p className="sub" style={{ marginTop: 6 }}>
        The website builds its prices in, so it rebuilds after a change. Cloudflare dashboard, Workers & Pages, sayd-web, Settings, Builds, Deploy Hooks: create one for the landing-page branch and paste its link here.
      </p>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate(value.trim())
          }}
        >
          <label className="field" style={{ marginTop: 10, marginBottom: 6 }}>
            <span className="lbl">Deploy hook link</span>
            <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/…" autoFocus autoComplete="off" spellCheck={false} />
          </label>
          {save.error && <div className="signin-err">{save.error.message}</div>}
          <div className="price-acts">
            <button className="btn pri" disabled={!value.trim() || save.isPending}>{save.isPending ? 'Saving…' : 'Save link'}</button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        p.canEdit && (
          <div className="price-acts">
            <button className="btn" onClick={() => setEditing(true)}>{p.webHook.set ? 'Replace link' : 'Add link'}</button>
            {p.webHook.set && (
              <button className="btn dng" onClick={() => save.mutate('')} disabled={save.isPending}>Remove</button>
            )}
          </div>
        )
      )}
    </section>
  )
}

export function PricingPage() {
  const { data: p, error } = useQuery({ queryKey: ['pricing'], queryFn: api.pricing, refetchInterval: 120_000 })

  return (
    <>
      <div className="top">
        <h1 className="serif">Finance</h1>
      </div>
      <FinanceTabs />
      <p className="sub" style={{ margin: '0 0 16px', maxWidth: 640 }}>
        One place for every price. A change goes to Polar, the website, the Mac app and Sayd's emails.
        {p && !p.canEdit ? ' Only owners can change a price.' : ''}
      </p>
      {error && !p && <div className="card err">Couldn't load pricing. {error.message}</div>}

      <div className="price-grid">
        {p
          ? KEYS.map((k) => <PriceCard key={k} k={k} p={p} />)
          : KEYS.map((k) => (
              <section key={k} className="card price-card">
                <span className="lbl">{PRICE_NAMES[k]}</span>
                <div className="big skel" style={{ margin: '10px 0 4px', width: 80 }}>$0</div>
              </section>
            ))}
      </div>

      {p?.canEdit && <WebsiteLink p={p} />}

      <section className="card" style={{ marginTop: 14 }}>
        <div className="lbl" style={{ marginBottom: 6 }}>Changes</div>
        {p && p.history.length === 0 && <div className="sub" style={{ padding: '8px 0' }}>No price changes yet. Today's prices are the launch prices.</div>}
        {p?.history.map((h) => (
          <div key={h.id} className="lrow price-hist">
            <div className="lrow-ic">
              <Icon name="tag" size={16} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div>
                <b style={{ fontWeight: 600 }}>{PRICE_NAMES[h.key]}</b> {money(h.fromCents)} to {money(h.toCents)}
              </div>
              <div className="sub">
                {dayYear(h.at)}
                {h.by ? `, ${h.by.split('@')[0]}` : ''}
                {h.key !== 'founder' && h.subscribers ? `, ${plural(h.subscribers, 'person', 'people')} told` : ''}
              </div>
            </div>
            {h.movesAt && h.subscribers > 0 && (
              <span className={`pill hist-pill ${h.movesAt * 1000 > Date.now() ? 'lim' : 'free'}`}>
                {h.movesAt * 1000 > Date.now() ? `Moves ${dayYear(h.movesAt)}` : 'Moved'}
              </span>
            )}
          </div>
        ))}
      </section>
    </>
  )
}
