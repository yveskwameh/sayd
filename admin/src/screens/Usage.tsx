import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { api } from '../api'
import { Bars, StackBars } from '../ui/charts'
import { n } from '../ui/format'
import { PlanPill } from './Users'
import { FREE_WEEKLY_WORDS, type AppUsage, type Count } from '../../shared/types'

/** This week's AI cost, which is fractions of a cent per call: "$0.0042", "$0.31". */
const aiUsd = (d: number) => (d === 0 ? '$0' : d < 0.01 ? `$${d.toFixed(4)}` : d < 1 ? `$${d.toFixed(3)}` : `$${d.toFixed(2)}`)

// Names for the Mac app's anonymous counts (Telemetry.swift sends fixed words; these say them in plain English).
const NAMES: Record<string, string> = {
  welcome: 'Opened Sayd', account: 'Signed in', mic: 'Microphone step', ax: 'Accessibility step', key: 'Talk key step',
  engine: 'Fast or private', rep1: 'First practice', rep2: 'Second practice', apps: 'Apps step', words: 'Words step', done: 'Finished setup',
  instant: 'Instant', polish: 'Polish', structure: 'Structure', pidgin: 'Pidgin to English',
  summary_week: 'Week in brief', summary_note: 'Summarize a dictation', dictionary_add: 'Added a word to the Dictionary', talk_key_changed: 'Changed the talk key',
  whisper_failed: "Whisper failed, Apple's words used", rewrite_failed: 'AI rewrite failed, Instant pasted',
  monthly: 'Pro monthly', yearly: 'Pro yearly', founder: 'Founding member',
  '1-9': '1 to 9 words', '10-29': '10 to 29 words', '30-99': '30 to 99 words', '100+': '100 words or more',
}
const name = (k: string) => NAMES[k] ?? k

function Rows({ title, rows, note, max, pct }: { title: string; rows: Count[]; note?: string; max?: number; pct?: boolean }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.count))
  const all = rows.reduce((a, r) => a + r.count, 0) || 1
  return (
    <section className="card">
      <div className="ucard-row" style={{ marginBottom: 4 }}>
        <span className="lbl">{title}</span>
        {note && <span className="sub">{note}</span>}
      </div>
      {rows.length === 0 && <div className="sub" style={{ marginTop: 8 }}>Nothing yet.</div>}
      {rows.map((r) => (
        <div key={r.key} className="lrow" style={{ display: 'block' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>{name(r.key)}</span>
            <span className="num" style={{ fontWeight: 600, flex: 'none' }}>
              {n(r.count)}
              {pct && <span className="sub"> · {Math.round((r.count / all) * 100)}%</span>}
            </span>
          </div>
          <div className="bar" style={{ marginTop: 6, height: 6 }}>
            <b style={{ width: `${(r.count / top) * 100}%` }} />
          </div>
        </div>
      ))}
    </section>
  )
}

/** "In the app": the Mac app's anonymous counts, last 30 finished days. */
function InTheApp({ a }: { a: AppUsage }) {
  const total = a.dictations.cloud + a.dictations.thisMac
  const lastDay = a.activeByDay.at(-1)?.macs ?? 0
  const empty = total === 0 && a.activeByDay.every((d) => d.macs === 0) && a.setup.length === 0
  const started = a.setup.find((s) => s.key === 'welcome')?.count ?? a.setup[0]?.count ?? 0
  return (
    <>
      <div className="ucard-row" style={{ margin: '28px 0 12px' }}>
        <h2 className="serif" style={{ fontSize: 24, margin: 0 }}>In the app</h2>
        <span className="sub">Anonymous counts from Macs that share usage data, last {a.days} days</span>
      </div>
      {empty ? (
        <div className="card">
          <div style={{ fontWeight: 600 }}>No app data yet</div>
          <p className="sub" style={{ marginTop: 4 }}>
            Each Mac sends the day's counts once the day is over, so numbers show here the day after people get the Sayd version that sends them. People can turn it off in Settings, AI and privacy.
          </p>
        </div>
      ) : (
        <div className="app-grid">
          <section className="card">
            <div className="lbl">Macs using Sayd</div>
            <div className="big" style={{ margin: '8px 0 4px' }}>{n(lastDay)}</div>
            <div className="sub">yesterday</div>
            <div style={{ marginTop: 14 }}>
              <Bars values={a.activeByDay.map((d) => d.macs)} height={70} floor={0} />
            </div>
            <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
              <span>{a.days} days ago</span>
              <span>Yesterday</span>
            </div>
          </section>
          <section className="card">
            <div className="lbl">Dictations</div>
            <div className="big" style={{ margin: '8px 0 4px' }}>{n(total)}</div>
            <div className="sub">
              {total ? `${Math.round((a.dictations.cloud / total) * 100)}% in the cloud, ${Math.round((a.dictations.thisMac / total) * 100)}% on the Mac. About ${n(Math.round(a.dictations.words / total))} words each.` : 'None yet.'}
            </div>
            {a.limitReached > 0 && <div className="sub" style={{ marginTop: 8 }}>{n(a.limitReached)} times a Free Mac reached the weekly cloud limit.</div>}
          </section>
          <Rows title="Setup" rows={a.setup} max={started || undefined} note={started ? `Of ${n(started)} who opened it` : undefined} />
          <Rows title="Length" rows={a.lengths} pct />
          <Rows title="Writing styles" rows={a.styles} pct />
          <Rows title="Features" rows={a.features} />
          <Rows title="Fallbacks" rows={a.fallbacks} note="When the cloud didn't answer" />
          <Rows title="Checkout opened" rows={a.checkouts} />
          <Rows title="Sayd versions" rows={a.versions} note="Macs, last 7 days" pct />
          <Rows title="macOS versions" rows={a.macos} pct />
        </div>
      )}
    </>
  )
}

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

      {d && <InTheApp a={d.app} />}
    </>
  )
}
