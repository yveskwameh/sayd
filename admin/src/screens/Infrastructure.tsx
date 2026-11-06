import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { Bars } from '../ui/charts'
import { ago, minutes, ms, n, timeIn } from '../ui/format'
import type { AiRoute, ProviderLimit, Service } from '../../shared/types'

const STATUS: Record<Service['status'], string> = { up: 'Up', slow: 'Slow', down: 'Down', unchecked: 'Not checked' }
const PROVIDERS: Record<string, string> = { groq: 'Groq', 'workers-ai': 'Workers AI', cerebras: 'Cerebras', gemini: 'Gemini', anthropic: 'Anthropic', moonshot: 'Moonshot' }
const KIND: Record<string, string> = { transcribe: 'Speech to text', chat: 'Writing' }
const short = (model: string) => model.replace(/^@cf\/openai\//, '').replace(/^openai\//, '')

function LimitRow({ l }: { l: ProviderLimit }) {
  const reset = l.resetAt !== null && l.resetAt <= Date.now() / 1000
  const used = l.limitRequests && l.remainingRequests !== null && !reset ? l.limitRequests - l.remainingRequests : 0
  const pct = l.limitRequests ? (used / l.limitRequests) * 100 : 0
  return (
    <div className="lim-row">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <span>
          <b style={{ fontWeight: 600 }}>{short(l.model)}</b> <span className="sub">{PROVIDERS[l.provider] ?? l.provider}</span>
        </span>
        <span className="sub num">
          {l.limitRequests ? `${n(used)} of ${n(l.limitRequests)} requests today` : 'No limit reported'}
        </span>
      </div>
      <div className="bar" style={{ margin: '8px 0 6px' }}>
        <b className={pct >= 70 ? 'w' : ''} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <div className="sub" style={{ fontSize: 12 }}>
        {l.resetAt && !reset ? `Resets ${timeIn(l.resetAt)}` : 'Reset since the last request'}
        {l.limitTokens ? ` · ${n(l.remainingTokens ?? 0)} of ${n(l.limitTokens)} tokens left this minute` : ''} · checked {ago(l.updatedAt)}
      </div>
    </div>
  )
}

function Routes({ rows }: { rows: AiRoute[] }) {
  if (rows.length === 0) return <div className="sub" style={{ padding: '6px 10px 14px' }}>No AI calls yet.</div>
  return (
    <div style={{ overflowX: 'auto' }}>
      <table>
        <thead>
          <tr>
            <th>Model</th>
            <th>Job</th>
            <th style={{ textAlign: 'right' }}>Calls</th>
            <th style={{ textAlign: 'right' }}>Failed</th>
            <th style={{ textAlign: 'right' }}>Average</th>
            <th style={{ textAlign: 'right' }} className="hide-c">Audio</th>
          </tr>
        </thead>
        <tbody className="static">
          {rows.map((r) => (
            <tr key={r.provider + r.model + r.kind}>
              <td>
                <b style={{ fontWeight: 600 }}>{short(r.model)}</b>
                <div className="sub">{PROVIDERS[r.provider] ?? r.provider}</div>
              </td>
              <td className="sub">{KIND[r.kind] ?? r.kind}</td>
              <td className="num" style={{ textAlign: 'right' }}>{n(r.requests)}</td>
              <td className="num" style={{ textAlign: 'right' }}>
                {r.errors ? <span className="pill lim">{n(r.errors)}</span> : <span className="sub">0</span>}
              </td>
              <td className="num" style={{ textAlign: 'right' }}>{ms(r.avgMs)}</td>
              <td className="num sub hide-c" style={{ textAlign: 'right' }}>{r.kind === 'transcribe' ? minutes(r.audioSeconds) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function InfrastructurePage() {
  const { data: d, error, dataUpdatedAt } = useQuery({ queryKey: ['infrastructure'], queryFn: api.infrastructure, refetchInterval: 60_000 })
  const down = d?.services.filter((s) => s.status === 'down').length ?? 0
  const slow = d?.services.filter((s) => s.status === 'slow').length ?? 0
  const todayCalls = d?.days.at(-1)
  const errRate = todayCalls && todayCalls.requests ? (todayCalls.errors / todayCalls.requests) * 100 : 0

  return (
    <>
      <div className="top">
        <h1 className="serif">Infrastructure</h1>
        <span className="sp" />
        <span className="sub">{d ? `Checked ${ago(Math.floor(dataUpdatedAt / 1000))}, every minute` : ''}</span>
      </div>
      {error && !d && <div className="card err">Couldn't load infrastructure. {error.message}</div>}

      <div className={`card health ${down ? 'bad' : slow ? 'warn' : 'good'}`}>
        <span className={`dot ${down ? 'down' : slow ? 'slow' : ''}`} style={{ width: 10, height: 10 }} />
        <b style={{ fontWeight: 600 }}>{!d ? 'Checking…' : down ? `${n(down)} ${down === 1 ? 'service is' : 'services are'} down` : slow ? `${n(slow)} slow, the rest running` : 'Everything is running'}</b>
      </div>

      <div className="svc-grid">
        {(d?.services ?? []).map((s) => (
          <div key={s.name} className="card svc-tile">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className={`dot ${s.status}`} />
              <span style={{ fontWeight: 600 }}>{s.name}</span>
            </div>
            <div className="big num" style={{ fontSize: 22, marginTop: 10 }}>{s.ms !== null ? ms(s.ms) : s.status === 'down' ? 'Down' : '–'}</div>
            <div className="sub" title={s.note}>{s.status === 'unchecked' ? 'Used only when Groq fails' : s.note ?? STATUS[s.status]}</div>
          </div>
        ))}
      </div>

      <div className="two" style={{ marginTop: 14 }}>
        <section className="card">
          <div className="lbl" style={{ marginBottom: 4 }}>Groq's free plan today</div>
          {d && d.limits.length === 0 && <div className="sub">Shows after the next cloud dictation.</div>}
          {d?.limits.map((l) => <LimitRow key={l.provider + l.model} l={l} />)}
        </section>
        <section className="card">
          <div className="ucard-row">
            <span className="lbl">AI calls, last 14 days</span>
            <span className="sub">{todayCalls ? `${n(todayCalls.requests)} today${todayCalls.errors ? `, ${errRate.toFixed(1)}% failed` : ''}` : ''}</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <Bars values={d?.days.map((x) => x.requests) ?? Array(14).fill(0)} height={88} />
          </div>
          <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <span>14 days ago</span>
            <span>Today (UTC)</span>
          </div>
          <div className="sub" style={{ marginTop: 10 }}>
            {d ? `${minutes(d.days.at(-1)?.audioSeconds ?? 0)} of audio today, average ${ms(d.days.at(-1)?.avgMs ?? 0)} a call` : ''}
          </div>
        </section>
      </div>

      <section className="card" style={{ marginTop: 14, padding: '14px 8px 4px' }}>
        <div className="lbl" style={{ padding: '0 10px 6px' }}>Models today</div>
        {d && <Routes rows={d.today} />}
      </section>
      <section className="card" style={{ marginTop: 14, padding: '14px 8px 4px' }}>
        <div className="lbl" style={{ padding: '0 10px 6px' }}>Models, last 7 days</div>
        {d && <Routes rows={d.week} />}
      </section>
    </>
  )
}
