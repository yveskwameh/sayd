import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { api } from '../api'
import { useMe } from '../me'
import { Bars, Ring, Spark } from '../ui/charts'
import { money, n, plural } from '../ui/format'
import type { Capacity, Overview as O, Service } from '../../shared/types'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function JoinedDelta({ today, lastWeek }: { today: number; lastWeek: number }) {
  if (lastWeek === 0) return today > 0 ? <span className="delta">+{n(today)}</span> : null
  const pct = Math.round(((today - lastWeek) / lastWeek) * 100)
  return <span className={`delta${pct < 0 ? ' down' : ''}`}>{pct >= 0 ? '+' : ''}{pct}%</span>
}

const shortDay = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'))

const hours = (sec: number) => (sec / 3600 >= 10 ? Math.round(sec / 3600).toString() : (Math.round((sec / 3600) * 10) / 10).toString())

function resetText(at: number | null) {
  if (!at) return ''
  const left = at - Date.now() / 1000
  if (left <= 0) return 'Resets any moment'
  if (left < 3600) return `Resets in ${Math.max(1, Math.round(left / 60))} min`
  return `Resets in ${Math.round(left / 3600)} h`
}

function CapacityTile({ label, c, loading, kind }: { label: string; c: Capacity | null; loading: boolean; kind: 'whisper' | 'writing' }) {
  const warn = c !== null && c.pct >= 70
  const audioLeads = kind === 'whisper' && c?.audioSeconds !== undefined && c.audioLimit && c.audioSeconds / c.audioLimit > c.requestsUsed / c.requestsLimit
  return (
    <Link to="/infrastructure" className="card rc">
      <div className="lbl">{label}</div>
      <Ring pct={loading ? 0 : c ? c.pct : null} color={warn ? 'var(--warn)' : 'var(--accent)'} />
      <div className={`sub${loading ? ' skel' : ''}`}>
        {loading
          ? 'Loading'
          : !c
            ? 'Not measured yet. Starts with the next dictation after the backend update.'
            : audioLeads
              ? `${hours(c.audioSeconds!)} of ${hours(c.audioLimit!)} hours of audio. ${resetText(c.resetAt)}`
              : `${n(c.requestsUsed)} of ${n(c.requestsLimit)} requests. ${resetText(c.resetAt)}`}
      </div>
    </Link>
  )
}

const STATUS: Record<Service['status'], string> = { up: 'Up', slow: 'Slow', down: 'Down', unchecked: 'Not checked' }

function serviceLine(s: Service) {
  if (s.status === 'unchecked') return STATUS.unchecked
  if (s.status === 'down') return s.note ?? 'Down'
  return s.ms === null ? STATUS[s.status] : s.ms >= 1000 ? `${(s.ms / 1000).toFixed(1)} s` : `${s.ms} ms`
}

export function Overview() {
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ['overview'], queryFn: api.overview, refetchInterval: 60_000 })
  const me = useMe()
  const first = me.name.split(/\s+/)[0]

  return (
    <>
      <div className="top">
        <h1 className="serif">{greeting()}{first ? `, ${first}` : ''}.</h1>
      </div>
      {error && !data ? (
        <div className="card err" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>Couldn't load the overview. {error.message}</span>
          <button className="btn" onClick={() => refetch()} disabled={isFetching}>
            Try again
          </button>
        </div>
      ) : (
        <Bento d={data} />
      )}
    </>
  )
}

function Bento({ d }: { d?: O }) {
  const sk = d ? '' : ' skel'
  const svcProblems = d ? d.services.filter((s) => s.status === 'down' || s.status === 'slow').length : 0
  const limitPct = d && d.limit.free > 0 ? (d.limit.hit / d.limit.free) * 100 : 0
  const foundPct = d ? (d.founders.taken / d.founders.places) * 100 : 0
  const m = d?.money
  const monthlyShare = m && m.pro > 0 ? (m.proMonthly / m.pro) * 100 : 0

  return (
    <div className="bento">
      <Link to="/users" search={{ f: 'week' }} className="card t-wide" style={{ display: 'block' }}>
        <div className="lbl">Joined today</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '8px 0 4px' }}>
          <span className={`big${sk}`} style={{ fontSize: 54 }}>{d ? n(d.users.joinedToday) : '00'}</span>
          {d && <JoinedDelta today={d.users.joinedToday} lastWeek={d.users.joinedSameDayLastWeek} />}
        </div>
        <div className={`sub${sk}`}>{d ? `${plural(d.users.total, 'person', 'people')} in all` : 'Loading'}</div>
        <div style={{ marginTop: 18 }}>
          <Bars values={d?.users.joinedByDay ?? Array(14).fill(0)} height={64} />
        </div>
        <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
          <span>14 days ago</span>
          <span>Today</span>
        </div>
      </Link>

      <CapacityTile label="Whisper today" c={d?.capacity.whisper ?? null} loading={!d} kind="whisper" />
      <CapacityTile label="Writing today" c={d?.capacity.writing ?? null} loading={!d} kind="writing" />

      {(!d || m) && (
      <div className="card t-wide">
        <div className="lbl">MRR</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '8px 0 4px' }}>
          <span className={`big${sk}`}>{m ? money(m.mrrCents) : '$000'}</span>
        </div>
        <div className={`sub${sk}`}>
          {d
            ? m!.pro === 0
              ? 'No one on Pro yet'
              : `${plural(m!.pro, 'person', 'people')} on Pro: ${n(m!.proMonthly)} monthly, ${n(m!.proYearly)} yearly${m!.cancelling ? `. ${n(m!.cancelling)} cancelling` : ''}`
            : 'Loading'}
        </div>
        {d && d.mrrHistory.length >= 2 ? (
          <>
            <div style={{ marginTop: 14 }}>
              <Spark values={d.mrrHistory.map((h) => h.mrrCents)} />
            </div>
            <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
              <span>{shortDay(d.mrrHistory[0].day)}</span>
              <span>Today</span>
            </div>
          </>
        ) : (
          <>
            <div className="bar" style={{ marginTop: 16, height: 10 }} aria-label="Monthly and yearly split">
              {m && m.pro > 0 && (
                <>
                  <b className="split" style={{ width: `${monthlyShare}%` }} />
                  <b className="split" style={{ width: `${100 - monthlyShare}%` }} />
                </>
              )}
            </div>
            <div className="sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
              <span>Monthly</span>
              <span>Yearly</span>
            </div>
          </>
        )}
      </div>
      )}

      <Link to="/users" search={{ f: 'founder' }} className="card rc">
        <div className="lbl">Founding places</div>
        <Ring pct={d ? foundPct : 0} label={d ? n(d.founders.taken) : ''} />
        <div className={`sub${sk}`}>{d ? `${n(d.founders.taken)} of ${n(d.founders.places)} taken${d.founders.revenueCents !== null ? `, ${money(d.founders.revenueCents)} so far` : ''}` : 'Loading'}</div>
      </Link>

      <Link to="/users" search={{ f: 'limit' }} className="card rc-m" style={{ display: 'block' }}>
        <div className="lbl">Hit the word limit</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '8px 0 6px' }}>
          <span className={`big${sk}`}>{d ? n(d.limit.hit) : '00'}</span>
          <span className="sub">this week</span>
        </div>
        <div className="bar" style={{ margin: '10px 0 8px' }}>
          <b className="w" style={{ width: `${Math.min(100, limitPct)}%` }} />
        </div>
        <div className={`sub${sk}`}>{d ? (d.limit.hit === 0 ? 'No Free user is at 4,000 words yet' : `${n(Math.round(limitPct))}% of ${n(d.limit.free)} Free users`) : 'Loading'}</div>
      </Link>

      <div className="card t-wide">
        <div className="lbl">Active this week</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '8px 0 12px', flexWrap: 'wrap' }}>
          <span className={`big${sk}`}>{d ? n(d.active.week) : '000'}</span>
          <span className="sub">{d ? `used Sayd since Monday, ${n(d.cloudWords.week)} cloud words` : ''}</span>
        </div>
        <Bars values={d?.active.lastSeenByDay ?? []} slots={7} height={48} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }} className="sub">
          <span>Mon</span>
          <span>Last seen each day</span>
          <span>Sun</span>
        </div>
      </div>

      <Link to="/infrastructure" className="card t-wide" style={{ display: 'block' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, gap: 12 }}>
          <span className="lbl">Services</span>
          <span className="sub">{d ? (svcProblems === 0 ? 'All running' : `${svcProblems} need a look`) : ''}</span>
        </div>
        <div className="svc">
          {(d?.services ?? Array.from({ length: 7 }, (_, i) => ({ name: `s${i}`, status: 'up', ms: null }) as Service)).map((s) => (
            <div key={s.name}>
              <span className={`dot ${d ? s.status : 'unchecked'}`} />
              <span className={sk}>{d ? s.name : 'Service'}</span>
              <span className={`st${sk}`}>{d ? serviceLine(s) : '00 ms'}</span>
            </div>
          ))}
        </div>
      </Link>
    </div>
  )
}
