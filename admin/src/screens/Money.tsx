import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { api } from '../api'
import { useMe, can } from '../me'
import { Bars, Spark } from '../ui/charts'
import { day, money, n, plural } from '../ui/format'
import { PRICES, type MoneyOrder, type PlanPerson } from '../../shared/types'

const STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: 'Paid', cls: 'pro' },
  refunded: { label: 'Refunded', cls: 'lim' },
  partially_refunded: { label: 'Part refunded', cls: 'lim' },
  pending: { label: 'Pending', cls: 'free' },
}

const REASON: Record<string, string> = {
  purchase: 'One-time',
  subscription_create: 'New',
  subscription_cycle: 'Renewal',
  subscription_update: 'Change',
}

function Person({ id, name, email }: { id: string | null; name: string; email: string }) {
  const me = useMe()
  const label = name || email
  return (
    <div style={{ minWidth: 0 }}>
      {id && can(me, 'users') ? (
        <Link to="/users/$id" params={{ id }} className="plink">
          {label}
        </Link>
      ) : (
        <span style={{ fontWeight: 600 }}>{label}</span>
      )}
      {name && <div className="sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{email}</div>}
    </div>
  )
}

function PeopleList({ title, empty, people, verb }: { title: string; empty: string; people: PlanPerson[]; verb: string }) {
  return (
    <section className="card">
      <div className="ucard-row" style={{ marginBottom: 6 }}>
        <span className="lbl">{title}</span>
        <span className="sub">{people.length ? n(people.length) : ''}</span>
      </div>
      {people.length === 0 && <div className="sub" style={{ padding: '8px 0' }}>{empty}</div>}
      {people.slice(0, 8).map((p) => (
        <div key={p.id} className="lrow">
          <Person id={p.id} name={p.name} email={p.email} />
          <div style={{ marginLeft: 'auto', textAlign: 'right', flex: 'none' }}>
            <div className="num" style={{ fontWeight: 600 }}>{money(p.billing === 'yearly' ? PRICES.proYearly : PRICES.proMonthly)}</div>
            <div className="sub">{verb} {day(p.at)}</div>
          </div>
        </div>
      ))}
      {people.length > 8 && <div className="sub" style={{ paddingTop: 8 }}>And {plural(people.length - 8, 'more person', 'more people')}</div>}
    </section>
  )
}

function OrderRow({ o }: { o: MoneyOrder }) {
  const s = STATUS[o.status] ?? { label: o.status, cls: 'free' }
  return (
    <tr>
      <td className="sub">{day(o.createdAt)}</td>
      <td style={{ maxWidth: 260 }}>
        <Person id={o.userId} name="" email={o.email} />
      </td>
      <td>
        {o.product}
        <div className="sub">{REASON[o.reason] ?? o.reason}</div>
      </td>
      <td className="num" style={{ textAlign: 'right' }}>
        {money(o.totalCents)}
        <div className="sub">{money(o.netCents)} net</div>
      </td>
      <td>
        <span className={`pill ${s.cls}`}>{s.label}</span>
      </td>
    </tr>
  )
}

export function MoneyPage() {
  const [days, setDays] = useState(30)
  const { data: d, error } = useQuery({ queryKey: ['money', days], queryFn: () => api.money(days), placeholderData: keepPreviousData, refetchInterval: 120_000 })
  const p = d?.polar
  const lastMrr = p?.periods.at(-1)?.mrr
  const mrr = lastMrr ?? d?.plans.mrrCents ?? 0
  const refunds = p ? p.refunds.filter((r) => r.createdAt >= Date.now() / 1000 - days * 86400) : []
  const sk = d ? '' : ' skel'

  return (
    <>
      <div className="top">
        <h1 className="serif">Money</h1>
        <span className="sp" />
        <div className="chips" style={{ margin: 0, padding: 0 }}>
          {[7, 30, 90].map((v) => (
            <button key={v} className={`chip${days === v ? ' on' : ''}`} onClick={() => setDays(v)} aria-pressed={days === v}>
              {v} days
            </button>
          ))}
        </div>
      </div>

      {error && !d && <div className="card err">Couldn't load money. {error.message}</div>}
      {d?.polarError && <div className="note" style={{ marginBottom: 14 }}>{d.polarError} Plans and renewals below come from Sayd's own records.</div>}

      <div className="bento">
        <div className="card t-wide">
          <div className="lbl">MRR</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '8px 0 4px', flexWrap: 'wrap' }}>
            <span className={`big${sk}`}>{money(mrr)}</span>
            <span className="sub">{d ? `${n(d.plans.proMonthly)} monthly, ${n(d.plans.proYearly)} yearly` : ''}</span>
          </div>
          {p && p.periods.length > 1 ? (
            <>
              <div style={{ marginTop: 12 }}>
                <Spark values={p.periods.map((x) => x.mrr)} height={56} />
              </div>
              <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                <span>{day(Date.parse(p.periods[0].day) / 1000)}</span>
                <span>Today</span>
              </div>
            </>
          ) : (
            <div className="sub" style={{ marginTop: 12 }}>From Sayd's plans. Polar's trend shows here once it answers.</div>
          )}
        </div>

        <div className="card">
          <div className="lbl">Revenue</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{p ? money(p.totals.revenue) : '–'}</div>
          <div className="sub">{p ? `${money(p.totals.netRevenue)} after fees, ${plural(p.totals.orders, 'order')}` : `Last ${days} days`}</div>
        </div>

        <div className="card">
          <div className="lbl">Subscriptions</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{p ? `+${n(p.totals.newSubscriptions)}` : '–'}</div>
          <div className="sub">{p ? `${n(p.totals.canceledSubscriptions)} cancelled in ${days} days` : `Last ${days} days`}</div>
        </div>

        <div className="card t-wide">
          <div className="ucard-row">
            <span className="lbl">Revenue each day</span>
            <span className="sub">Last {days} days</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <Bars values={p?.periods.map((x) => x.revenue) ?? Array(days).fill(0)} height={96} />
          </div>
          <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <span>{days} days ago</span>
            <span>Today</span>
          </div>
        </div>

        <div className="card">
          <div className="lbl">Founders</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{d ? money(d.plans.founders * PRICES.founder) : '–'}</div>
          <div className="sub">{d ? `${plural(d.plans.founders, 'founding place')} at ${money(PRICES.founder)}` : ''}</div>
        </div>

        <div className="card">
          <div className="lbl">Refunds</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{p ? n(refunds.length) : '–'}</div>
          <div className="sub">{p ? (refunds.length ? `${money(refunds.reduce((a, r) => a + r.amountCents, 0))} back in ${days} days` : `None in ${days} days`) : ''}</div>
        </div>
      </div>

      <div className="two" style={{ marginTop: 14 }}>
        <PeopleList title="Renewing in the next 30 days" empty="No Pro renewals in the next 30 days." people={d?.renewals ?? []} verb="renews" />
        <PeopleList title="Cancelled, Pro ends" empty="Nobody is cancelling." people={d?.ending ?? []} verb="ends" />
      </div>

      {p && (
        <section className="card" style={{ marginTop: 14, padding: '14px 8px 4px' }}>
          <div className="lbl" style={{ padding: '0 10px 6px' }}>Latest orders</div>
          {p.orders.length === 0 ? (
            <div className="sub" style={{ padding: '6px 10px 14px' }}>No orders yet.</div>
          ) : (
            <>
            <div className="hide-m" style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>Product</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody className="static">
                  {p.orders.map((o) => (
                    <OrderRow key={o.id} o={o} />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="show-m" style={{ padding: '0 10px' }}>
              {p.orders.map((o) => {
                const st = STATUS[o.status] ?? { label: o.status, cls: 'free' }
                return (
                  <div key={o.id} className="mrow">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ fontWeight: 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.email}</b>
                      <div className="sub">{o.product} · {day(o.createdAt)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="num" style={{ fontWeight: 600 }}>{money(o.totalCents)}</div>
                      <span className={`pill ${st.cls}`}>{st.label}</span>
                    </div>
                  </div>
                )
              })}
            </div>
            </>
          )}
        </section>
      )}
    </>
  )
}
