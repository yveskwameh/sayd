import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { api } from '../api'
import { Bars, StackBars } from '../ui/charts'
import { n } from '../ui/format'
import { PlanPill } from './Users'
import { FREE_WEEKLY_WORDS } from '../../shared/types'

/** This week's AI cost, which is fractions of a cent per call: "$0.0042", "$0.31". */
const aiUsd = (d: number) => (d === 0 ? '$0' : d < 0.01 ? `$${d.toFixed(4)}` : d < 1 ? `$${d.toFixed(3)}` : `$${d.toFixed(2)}`)

export function UsagePage() {
  const { data: d, error } = useQuery({ queryKey: ['usage'], queryFn: api.usage, refetchInterval: 120_000 })
  const week = d?.weeks.at(-1)
  const prev = d?.weeks.at(-2)
  const total = (w?: { free: number; paid: number }) => (w ? w.free + w.paid : 0)
  const change = week && prev && total(prev) > 0 ? Math.round(((total(week) - total(prev)) / total(prev)) * 100) : null
  const dictToday = d?.dictationsByDay.at(-1)
  const sk = d ? '' : ' skel'

  return (
    <>
      <div className="top">
        <h1 className="serif">Usage</h1>
      </div>
      {error && !d && <div className="card err">Couldn't load usage. {error.message}</div>}

      <div className="bento">
        <div className="card">
          <div className="lbl">Cloud words this week</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '8px 0 4px' }}>
            <span className={`big${sk}`}>{n(total(week))}</span>
            {change !== null && <span className={`delta${change < 0 ? ' down' : ''}`}>{change >= 0 ? '+' : ''}{change}%</span>}
          </div>
          <div className="sub">{week ? `${n(week.paid)} from Pro and founders` : ''}</div>
        </div>
        <div className="card">
          <div className="lbl">People dictating</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{n(week?.people ?? 0)}</div>
          <div className="sub">used cloud words this week</div>
        </div>
        <div className="card">
          <div className="lbl">Cloud dictations today</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{n(dictToday?.transcribe ?? 0)}</div>
          <div className="sub">{dictToday ? `${n(dictToday.chat)} cloud rewrites` : ''}</div>
        </div>
        <div className="card">
          <div className="lbl">Free at the limit</div>
          <div className={`big${sk}`} style={{ margin: '8px 0 4px' }}>{n(d?.freeAtLimit ?? 0)}</div>
          <div className="sub">{d ? `of ${n(d.freeUsers)} Free people reached ${n(FREE_WEEKLY_WORDS)} words` : ''}</div>
        </div>

        <div className="card t-wide">
          <div className="ucard-row">
            <span className="lbl">Cloud words a week</span>
            <span className="legend">
              <i className="lg a" /> Pro and founders <i className="lg b" /> Free
            </span>
          </div>
          <div style={{ marginTop: 14 }}>
            <StackBars a={d?.weeks.map((w) => w.paid) ?? Array(12).fill(0)} b={d?.weeks.map((w) => w.free) ?? Array(12).fill(0)} height={110} labels={d?.weeks.map((w) => `${w.week}: ${n(w.free + w.paid)}`)} />
          </div>
          <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <span>12 weeks ago</span>
            <span>This week</span>
          </div>
        </div>

        <div className="card t-wide">
          <div className="ucard-row">
            <span className="lbl">Cloud dictations a day</span>
            <span className="sub">Last 14 days (UTC)</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <Bars values={d?.dictationsByDay.map((x) => x.transcribe) ?? Array(14).fill(0)} height={110} />
          </div>
          <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <span>14 days ago</span>
            <span>Today</span>
          </div>
        </div>
      </div>

      <section className="card" style={{ marginTop: 14 }}>
        <div className="ucard-row" style={{ marginBottom: 6 }}>
          <span className="lbl">Most cloud words this week</span>
          {d?.top.some((t) => t.aiCost !== null) && <span className="sub">AI cost at paid-plan prices</span>}
        </div>
        {d && d.top.length === 0 && <div className="sub">Nobody has used cloud words this week yet.</div>}
        {d?.top.map((t, i) => {
          const max = d.top[0]?.words || 1
          return (
            <div key={i} className="lrow">
              <span className="sub num" style={{ width: 20 }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {t.id ? (
                    <Link to="/users/$id" params={{ id: t.id }} className="plink">
                      {t.name}
                    </Link>
                  ) : (
                    <span style={{ fontWeight: 600 }}>{t.name}</span>
                  )}
                  <PlanPill u={{ plan: t.plan, founderSeat: null }} />
                </div>
                <div className="bar" style={{ marginTop: 6, height: 6 }}>
                  <b style={{ width: `${(t.words / max) * 100}%` }} />
                </div>
              </div>
              <div style={{ textAlign: 'right', flex: 'none' }}>
                <div className="num" style={{ fontWeight: 600 }}>{n(t.words)}</div>
                {t.aiCost !== null && <div className="sub num">{aiUsd(t.aiCost)} AI</div>}
              </div>
            </div>
          )
        })}
      </section>
    </>
  )
}
