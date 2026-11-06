import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { api } from '../api'
import { FinanceTabs } from '../shell'
import { Icon } from '../ui/icons'
import { Bars } from '../ui/charts'
import { minutes, money, n, plural } from '../ui/format'
import { PlanPill, TestPill } from './Users'
import { PAYMENT_FEE } from '../../shared/costs'
import type { Finance, PeopleSort, Plan, ServiceCost } from '../../shared/types'

// Costs and profit: what Sayd earns this month, what it costs (AI per model and per person, services),
// and what is left. AI costs are fractions of a cent per call, so they show with more decimals.

export type CostsSearch = { plan?: Plan | 'test'; sort?: PeopleSort; p?: number }
const PAGE = 25

/** Dollars that may be tiny: "$0.0042", "$0.31", "$12.40". */
function usd(dollars: number) {
  if (dollars === 0) return '$0'
  if (Math.abs(dollars) < 0.01) return `$${dollars.toFixed(4)}`
  if (Math.abs(dollars) < 1) return `$${dollars.toFixed(3)}`
  return '$' + dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
const signed = (cents: number) => (cents < 0 ? `-${money(-cents)}` : money(cents))
const monthName = (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const tokens = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}K` : n(v))

function ServiceRow({ s, canEdit }: { s: ServiceCost; canEdit: boolean }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const refresh = () => qc.invalidateQueries({ queryKey: ['finance'] })
  const remove = useMutation({ mutationFn: () => api.removeService(s.id), onSuccess: refresh })
  if (editing) return <ServiceForm initial={s} onDone={() => setEditing(false)} />
  return (
    <div className="lrow svc-row">
      <div style={{ flex: '1 1 160px', minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{s.name}</div>
        {s.note && <div className="sub">{s.note}</div>}
      </div>
      <div style={{ textAlign: 'right', flex: 'none' }}>
        <div className="num" style={{ fontWeight: 600 }}>{s.cents ? money(s.cents) : 'Free'}</div>
        {s.cents > 0 && <div className="sub">{s.per === 'year' ? `a year, ${money(Math.round(s.cents / 12))} a month` : 'a month'}</div>}
      </div>
      {canEdit && (
        <div style={{ display: 'flex', gap: 4, flex: 'none' }}>
          <button className="link" onClick={() => setEditing(true)} aria-label={`Edit ${s.name}`}>Edit</button>
          {confirm ? (
            <button className="link dng-t" onClick={() => remove.mutate()} disabled={remove.isPending}>Yes, remove</button>
          ) : (
            <button className="link" onClick={() => setConfirm(true)} aria-label={`Remove ${s.name}`}>
              <Icon name="trash" size={15} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function ServiceForm({ initial, onDone }: { initial?: ServiceCost; onDone: () => void }) {
  const qc = useQueryClient()
  const [name, setName] = useState(initial?.name ?? '')
  const [amount, setAmount] = useState(initial ? String(initial.cents / 100) : '')
  const [per, setPer] = useState<'month' | 'year'>(initial?.per ?? 'month')
  const [note, setNote] = useState(initial?.note ?? '')
  const cents = Math.round(Number(amount.replace(/[$,\s]/g, '')) * 100)
  const ok = name.trim() && amount.trim() !== '' && Number.isFinite(cents) && cents >= 0
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), cents, per, note: note.trim() || null }
      return initial ? api.updateService(initial.id, body) : api.addService(body)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['finance'] })
      onDone()
    },
  })
  return (
    <form
      className="svc-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) save.mutate()
      }}
    >
      <label className="field">
        <span className="lbl">Service</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Domain getsayd.xyz" maxLength={80} autoFocus />
      </label>
      <div className="svc-amount">
        <label className="field">
          <span className="lbl">Amount</span>
          <span className="money-in">
            <span aria-hidden>$</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" aria-label="Amount in dollars" />
          </span>
        </label>
        <div className="field">
          <span className="lbl">Every</span>
          <div className="chips" style={{ margin: 0 }}>
            {(['month', 'year'] as const).map((p) => (
              <button type="button" key={p} className={`chip${per === p ? ' on' : ''}`} aria-pressed={per === p} onClick={() => setPer(p)}>
                {p === 'month' ? 'Month' : 'Year'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <label className="field">
        <span className="lbl">Note (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What it's for" maxLength={120} />
      </label>
      {save.error && <div className="signin-err">{save.error.message}</div>}
      <div className="price-acts" style={{ marginTop: 0 }}>
        <button className="btn pri" disabled={!ok || save.isPending}>{save.isPending ? 'Saving…' : initial ? 'Save' : 'Add cost'}</button>
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
      </div>
    </form>
  )
}

function GroqPlan({ d }: { d: Finance }) {
  const qc = useQueryClient()
  const save = useMutation({
    mutationFn: (v: 'free' | 'developer') => api.saveSetting('groq_plan', v),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance'] }),
  })
  return (
    <div className="lrow" style={{ flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>Groq plan</div>
        <div className="sub">{d.groqPlan === 'free' ? 'Free plan: Sayd pays nothing for Groq, within its daily limits.' : 'Developer plan: Sayd pays Groq for every call.'}</div>
      </div>
      <div className="chips" style={{ margin: 0 }}>
        {(['free', 'developer'] as const).map((v) => (
          <button key={v} className={`chip${d.groqPlan === v ? ' on' : ''}`} aria-pressed={d.groqPlan === v} disabled={!d.canEdit || save.isPending} onClick={() => save.mutate(v)}>
            {v === 'free' ? 'Free' : 'Developer'}
          </button>
        ))}
      </div>
    </div>
  )
}

function Budget({ d }: { d: Finance }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [amount, setAmount] = useState('')
  const [basis, setBasis] = useState<'paid' | 'actual'>(d.budget.basis)
  const cents = Math.round(Number(amount.replace(/[$,\s]/g, '')) * 100)
  const valid = Number.isFinite(cents) && cents >= 100 && cents <= 10_000_000
  const save = useMutation({
    mutationFn: async (v: { cents: number | null; basis: 'paid' | 'actual' }) => {
      await api.saveSetting('ai_budget_basis', v.basis)
      await api.saveSetting('ai_budget_cents', v.cents === null ? '' : String(v.cents))
    },
    onSuccess: () => {
      setEditing(false)
      qc.invalidateQueries({ queryKey: ['finance'] })
    },
  })
  const b = d.budget
  const pct = b.cents ? (b.spent * 10000) / b.cents : 0
  const tone = pct >= 100 ? 'bad' : pct >= 80 ? 'w' : ''
  const what = b.basis === 'paid' ? 'at paid-plan prices' : 'of what you pay today'
  return (
    <section className="card" style={{ marginTop: 14 }}>
      <div className="ucard-row">
        <span className="lbl">Monthly AI budget</span>
        {b.alerted && <span className={`pill ${b.alerted >= 100 ? 'bad' : 'lim'}`}>{b.alerted >= 100 ? 'Over budget, email sent' : `${b.alerted}% warning sent`}</span>}
      </div>
      {b.cents && !editing ? (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '10px 0 8px', flexWrap: 'wrap' }}>
            <span className="big">{usd(b.spent)}</span>
            <span className="sub">of {money(b.cents)} {what}</span>
          </div>
          <div className="bar">
            <b className={tone} style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <div className="sub" style={{ marginTop: 8 }}>
            {Math.round(pct)}% used, about {usd(b.projected)} by the end of the month. Sayd emails hello@getsayd.xyz at 80% and again at 100%.
          </div>
        </>
      ) : !editing ? (
        <p className="sub" style={{ marginTop: 6 }}>No budget yet. Set one and Sayd emails hello@getsayd.xyz when the month's AI cost reaches 80% of it, and again when it passes it.</p>
      ) : null}
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) save.mutate({ cents, basis })
          }}
          style={{ marginTop: 10 }}
        >
          <div className="svc-amount">
            <label className="field">
              <span className="lbl">Budget for a month</span>
              <span className="money-in">
                <span aria-hidden>$</span>
                <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={b.cents ? String(b.cents / 100) : '20'} aria-label="Monthly budget in dollars" autoFocus />
              </span>
            </label>
          </div>
          <div className="lbl" style={{ marginBottom: 8 }}>Watch</div>
          <div className="chips">
            <button type="button" className={`chip${basis === 'paid' ? ' on' : ''}`} aria-pressed={basis === 'paid'} onClick={() => setBasis('paid')}>Cost at paid-plan prices</button>
            <button type="button" className={`chip${basis === 'actual' ? ' on' : ''}`} aria-pressed={basis === 'actual'} onClick={() => setBasis('actual')}>What you pay today</button>
          </div>
          <div className="sub" style={{ fontSize: 12 }}>
            {basis === 'paid' ? 'Useful while Groq is free: it tells you what the month would cost once you pay.' : 'Only money that actually leaves your account.'}
          </div>
          {save.error && <div className="signin-err" style={{ marginTop: 10 }}>{save.error.message}</div>}
          <div className="price-acts">
            <button className="btn pri" disabled={!valid || save.isPending}>{save.isPending ? 'Saving…' : 'Save budget'}</button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        d.canEdit && (
          <div className="price-acts">
            <button className="btn" onClick={() => { setAmount(''); setBasis(b.basis); setEditing(true) }}>{b.cents ? 'Change budget' : 'Set a budget'}</button>
            {b.cents && <button className="btn dng" onClick={() => save.mutate({ cents: null, basis: b.basis })} disabled={save.isPending}>Remove</button>}
          </div>
        )
      )}
    </section>
  )
}

export function CostsPage() {
  const search = useSearch({ strict: false }) as CostsSearch
  const nav = useNavigate()
  const page = search.p ?? 1
  const [adding, setAdding] = useState(false)
  const { data: d, error, isFetching } = useQuery({
    queryKey: ['finance', search.plan, search.sort, page],
    queryFn: () => api.finance({ plan: search.plan, sort: search.sort, limit: PAGE, offset: (page - 1) * PAGE }),
    placeholderData: keepPreviousData,
    refetchInterval: 120_000,
  })
  const go = (s: CostsSearch) => nav({ to: '/money/costs', search: { ...search, ...s } })
  const sk = d ? '' : ' skel'
  const pages = d ? Math.max(1, Math.ceil(d.people.total / PAGE)) : 1
  const fees = d?.revenue.feesCents ?? 0
  const refunds = d?.revenue.refundsCents ?? 0
  const ai = d?.ai
  const pace = d ? d.daysInMonth / Math.max(1, d.days) : 1

  return (
    <>
      <div className="top">
        <h1 className="serif">Finance</h1>
        <span className="sp" />
        <span className="sub">{d ? `${monthName(d.month)}, day ${d.days} of ${d.daysInMonth}` : ''}</span>
      </div>
      <FinanceTabs />
      {error && !d && <div className="card err">Couldn't load costs. {error.message}</div>}
      {d?.revenue.note && <div className="note" style={{ marginBottom: 14 }}>{d.revenue.note}</div>}

      <div className="bento">
        <div className="card">
          <div className="lbl">Earned this month</div>
          <div className={`big${sk}${(d?.revenue.netCents ?? 0) < 0 ? ' neg' : ''}`} style={{ margin: '8px 0 4px' }}>{d ? signed(d.revenue.netCents ?? 0) : '$0'}</div>
          <div className="sub">
            {d
              ? [`${money(d.revenue.grossCents ?? 0)} paid`, refunds > 0 ? `${money(refunds)} refunded` : null, `${money(fees)} in Polar fees`].filter(Boolean).join(', ')
              : ''}
          </div>
        </div>
        <div className="card">
          <div className="lbl">AI this month</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{ai ? usd(ai.actualCost) : '$0'}</div>
          <div className="sub">{ai ? `${usd(ai.listCost)} at paid-plan prices` : ''}</div>
        </div>
        <div className="card">
          <div className="lbl">Services</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{d ? money(d.services.monthCents) : '$0'}</div>
          <div className="sub">a month, from the list below</div>
        </div>
        <div className="card">
          <div className="lbl">Profit so far</div>
          <div className={`big${sk}${d && d.profit.soFarCents < 0 ? ' neg' : ''}`} style={{ margin: '8px 0 4px' }}>{d ? signed(d.profit.soFarCents) : '$0'}</div>
          <div className="sub">{d ? `About ${signed(d.profit.expectedCents)} by the end of the month` : ''}</div>
        </div>

        <div className="card t-wide">
          <div className="ucard-row">
            <span className="lbl">AI cost each day, at paid-plan prices</span>
            <span className="sub">{ai ? `About ${usd(ai.listCost * pace)} for the month` : ''}</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <Bars values={ai?.byDay.map((x) => x.cost) ?? Array(30).fill(0)} height={96} floor={0} slots={d?.daysInMonth} />
          </div>
          <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <span>1st</span>
            <span>End of month</span>
          </div>
        </div>

        <div className="card t-wide">
          <div className="lbl" style={{ marginBottom: 6 }}>Who the AI costs go to</div>
          {ai?.byPlan.map((g) => (
            <div key={g.plan} className="lrow">
              {g.plan === 'test' ? <TestPill /> : <PlanPill u={{ plan: g.plan, founderSeat: null }} />}
              <span className="sub" style={{ flex: 1 }}>{plural(g.people, g.plan === 'test' ? 'test account' : 'person', g.plan === 'test' ? 'test accounts' : 'people')} used cloud AI</span>
              <span className="num" style={{ fontWeight: 600 }}>{usd(g.cost)}</span>
            </div>
          ))}
          {d && (
            <div className="sub" style={{ fontSize: 12, marginTop: 8 }}>
              If Sayd paid for every AI call, this month would end at about {signed(d.profit.atListPriceCents)} profit.
            </div>
          )}
        </div>
      </div>

      {d && <Budget d={d} />}

      <section className="card" style={{ marginTop: 14, padding: '14px 8px 4px' }}>
        <div className="lbl" style={{ padding: '0 10px 6px' }}>AI by model this month</div>
        {ai && ai.models.length === 0 && <div className="sub" style={{ padding: '6px 10px 14px' }}>No AI calls counted yet this month. Counting per model and per person starts with this update.</div>}
        {ai && ai.models.length > 0 && (
          <div className="show-m" style={{ padding: '0 10px' }}>
            {ai.models.map((m) => (
              <div key={m.key} className="mrow">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontWeight: 600 }}>{m.label}</b>
                  <div className="sub">{n(m.requests)} calls, {m.kind === 'transcribe' ? minutes(m.audioSeconds) : `${tokens(m.inputTokens + m.outputTokens)} tokens`}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="num" style={{ fontWeight: 600 }}>{usd(m.actualCost)}</div>
                  <div className="sub">{usd(m.listCost)} paid plan</div>
                </div>
              </div>
            ))}
          </div>
        )}
        {ai && ai.models.length > 0 && (
          <div className="hide-m" style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th style={{ textAlign: 'right' }}>Calls</th>
                  <th style={{ textAlign: 'right' }}>Used</th>
                  <th style={{ textAlign: 'right' }}>At paid prices</th>
                  <th style={{ textAlign: 'right' }}>You pay</th>
                </tr>
              </thead>
              <tbody className="static">
                {ai.models.map((m) => (
                  <tr key={m.key}>
                    <td>
                      <b style={{ fontWeight: 600 }}>{m.label}</b>
                      <div className="sub">{m.kind === 'transcribe' ? 'Speech to text' : 'Writing'}{m.free ? `, ${m.free}` : ''}</div>
                    </td>
                    <td className="num" style={{ textAlign: 'right' }}>{n(m.requests)}</td>
                    <td className="num sub" style={{ textAlign: 'right' }}>{m.kind === 'transcribe' ? minutes(m.audioSeconds) : `${tokens(m.inputTokens + m.outputTokens)} tokens`}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{usd(m.listCost)}</td>
                    <td className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{usd(m.actualCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" style={{ marginTop: 14, padding: '14px 8px 4px' }}>
        <div className="ucard-row" style={{ padding: '0 10px 8px' }}>
          <span className="lbl">Each person this month</span>
          <span className="sub">{d ? plural(d.people.total, 'person', 'people') : ''}{isFetching && d ? ' · updating' : ''}</span>
        </div>
        <div className="chips" style={{ padding: '0 10px' }}>
          {([undefined, 'free', 'pro', 'founder', 'test'] as (Plan | 'test' | undefined)[]).map((p) => (
            <button key={p ?? 'all'} className={`chip${search.plan === p ? ' on' : ''}`} aria-pressed={search.plan === p} onClick={() => go({ plan: p, p: undefined })}>
              {p === undefined ? 'Everyone' : p === 'free' ? 'Free' : p === 'pro' ? 'Pro' : p === 'founder' ? 'Founders' : 'Test accounts'}
            </button>
          ))}
          <span style={{ flex: 1 }} />
          <button className={`chip${search.sort !== 'profit' ? ' on' : ''}`} onClick={() => go({ sort: undefined, p: undefined })}>Highest cost</button>
          <button className={`chip${search.sort === 'profit' ? ' on' : ''}`} onClick={() => go({ sort: 'profit', p: undefined })}>Lowest profit</button>
        </div>
        {d && d.people.rows.length === 0 && <div className="sub" style={{ padding: '6px 10px 14px' }}>Nobody here yet this month.</div>}
        {d && d.people.rows.length > 0 && (
          <div className="show-m" style={{ padding: '0 10px' }}>
            {d.people.rows.map((p) => (
              <div key={p.id} className="mrow">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0 }}>
                    {p.name !== null ? (
                      <Link to="/users/$id" params={{ id: p.id }} className="plink" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name || p.email}
                      </Link>
                    ) : (
                      <span className="sub">Hidden</span>
                    )}
                    <PlanPill u={{ plan: p.plan, founderSeat: null }} />
                        {p.isTest && <TestPill />}
                  </div>
                  <div className="sub">
                    {p.isTest ? 'Test account' : !p.paying ? 'Not paying' : p.plan === 'founder' ? 'Paid once' : p.paysCents ? `Pays ${money(p.paysCents)}` : 'Pays $0'}, AI {usd(p.aiCost)}
                  </div>
                </div>
                <div className={`num${p.profitCents < 0 ? ' neg' : ''}`} style={{ fontWeight: 600 }}>{signed(p.profitCents)}</div>
              </div>
            ))}
          </div>
        )}
        {d && d.people.rows.length > 0 && (
          <div className="hide-m" style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Person</th>
                  <th style={{ textAlign: 'right' }}>Pays a month</th>
                  <th style={{ textAlign: 'right' }} className="hide-c">Cloud use</th>
                  <th style={{ textAlign: 'right' }}>AI cost</th>
                  <th style={{ textAlign: 'right' }}>Profit</th>
                </tr>
              </thead>
              <tbody className="static">
                {d.people.rows.map((p) => (
                  <tr key={p.id}>
                    <td style={{ maxWidth: 240 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0 }}>
                        {p.name !== null ? (
                          <Link to="/users/$id" params={{ id: p.id }} className="plink" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {p.name || p.email}
                          </Link>
                        ) : (
                          <span className="sub">Hidden</span>
                        )}
                        <PlanPill u={{ plan: p.plan, founderSeat: null }} />
                        {p.isTest && <TestPill />}
                      </div>
                    </td>
                    <td className="num" style={{ textAlign: 'right' }}>
                      {p.isTest ? <span className="sub">Test</span> : !p.paying ? <span className="sub">Not paying</span> : p.plan === 'founder' ? <span className="sub">Paid once</span> : p.paysCents ? money(p.paysCents) : <span className="sub">$0</span>}
                      {p.feeCents > 0 && <div className="sub">{money(p.feeCents)} fee</div>}
                    </td>
                    <td className="num sub hide-c" style={{ textAlign: 'right' }}>{p.requests ? `${n(p.requests)} calls, ${minutes(p.audioSeconds)}` : 'None'}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{usd(p.aiCost)}</td>
                    <td className={`num${p.profitCents < 0 ? ' neg' : ''}`} style={{ textAlign: 'right', fontWeight: 600 }}>{signed(p.profitCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="pager" style={{ padding: '0 10px', margin: '10px 0' }}>
            <span className="sub">Page {page} of {pages}</span>
            <div className="pager-btns">
              <button className="pg" onClick={() => go({ p: page - 1 > 1 ? page - 1 : undefined })} disabled={page === 1} aria-label="Previous page">
                <Icon name="back" size={16} />
              </button>
              <button className="pg" onClick={() => go({ p: page + 1 })} disabled={page === pages} aria-label="Next page">
                <Icon name="next" size={16} />
              </button>
            </div>
          </div>
        )}
        <div className="sub" style={{ fontSize: 12, padding: '4px 10px 12px' }}>
          AI cost is at paid-plan prices. Profit is what they pay a month, less Polar's {PAYMENT_FEE.percent}% + {money(PAYMENT_FEE.fixedCents)} fee, less their AI cost. Founders paid once, so a month with cloud use shows as a cost.
        </div>
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <div className="ucard-row" style={{ marginBottom: 4 }}>
          <span className="lbl">Services Sayd pays for</span>
          {d?.canEdit && !adding && (
            <button className="btn" onClick={() => setAdding(true)}>
              <Icon name="plus" size={16} />
              Add a cost
            </button>
          )}
        </div>
        {adding && <ServiceForm onDone={() => setAdding(false)} />}
        {d && <GroqPlan d={d} />}
        {d?.services.items.map((s) => <ServiceRow key={s.id} s={s} canEdit={d.canEdit} />)}
        <div className="sub" style={{ fontSize: 12, marginTop: 8 }}>
          Polar's fees come off each payment, so they're already out of "Earned". Workers AI is free up to 10,000 Neurons a day.
        </div>
      </section>
    </>
  )
}
