import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { api } from '../api'
import { useMe } from '../me'
import { Icon } from '../ui/icons'
import { n, plural } from '../ui/format'
import { PLATFORM_NAME, type FeedbackItem, type FeedbackRange, type Platform } from '../../shared/types'
import { FeedbackRow } from './User'

// Feedback from the apps (Yves picked option B, Results, 20 Nov 2026): totals on top, the week answers over
// 8 weeks, what got in the way, then every message. From R8 (survey results) and R9 (results review).

const RANGES: { key: FeedbackRange; label: string }[] = [
  { key: '8w', label: '8 weeks' },
  { key: '30d', label: '30 days' },
  { key: 'all', label: 'All time' },
]
const PLATFORMS: (Platform | 'all')[] = ['all', 'android', 'mac', 'windows', 'ios']
const STATUSES = [
  { key: 'open', label: 'Open' },
  { key: 'done', label: 'Done' },
  { key: 'all', label: 'Every message' },
]
const PAGE = 50

export function FeedbackPage() {
  const me = useMe()
  const qc = useQueryClient()
  const [range, setRange] = useState<FeedbackRange>('8w')
  const [platform, setPlatform] = useState<Platform | 'all'>('all')
  const [status, setStatus] = useState('open')
  const [page, setPage] = useState(0)
  const { data: d, error, isFetching } = useQuery({
    queryKey: ['feedback', range, platform, status, page],
    queryFn: () => api.feedback(range, platform, status, PAGE, page * PAGE),
    placeholderData: (prev) => prev,
  })
  const flip = useMutation({
    mutationFn: (f: FeedbackItem) => api.feedbackDone(f.id, f.status !== 'done'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feedback'] }),
  })
  const t = d?.totals
  const maxWeek = Math.max(1, ...(d?.weeks ?? []).map((w) => w.great + w.okay + w.bad))
  const topReason = Math.max(1, ...(d?.reasons ?? []).map((r) => r.share))

  return (
    <>
      <div className="top" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="serif">Feedback</h1>
          <div className="sub" style={{ marginTop: 4 }}>The week question, thumbs and Send feedback, from every app.</div>
        </div>
        <div className="fb-filters" role="group" aria-label="Filters">
          {RANGES.map((r) => (
            <button key={r.key} className={`chip${range === r.key ? ' on' : ''}`} aria-pressed={range === r.key} onClick={() => { setRange(r.key); setPage(0) }}>{r.label}</button>
          ))}
          <span className="sep" />
          {PLATFORMS.map((p) => (
            <button key={p} className={`chip${platform === p ? ' on' : ''}`} aria-pressed={platform === p} onClick={() => { setPlatform(p); setPage(0) }}>{p === 'all' ? 'Every app' : PLATFORM_NAME[p]}</button>
          ))}
        </div>
      </div>
      {error && !d && <div className="card err">Couldn't load feedback. {error.message}</div>}

      <div className="fb-stats">
        <section className="card">
          <span className="sub">Great this week</span>
          <span className={`big num${d ? '' : ' skel'}`}>{t?.greatThisWeek === null || t === undefined ? '–' : `${t.greatThisWeek}%`}</span>
          {t?.greatChange != null ? <span className={t.greatChange < 0 ? 'dn' : 'up'}>{t.greatChange >= 0 ? '+' : ''}{t.greatChange} points on last week</span> : <span className="sub" style={{ fontSize: 12 }}>No answers last week to compare</span>}
        </section>
        <section className="card">
          <span className="sub">Thumbs up</span>
          <span className={`big num${d ? '' : ' skel'}`}>{t?.thumbsUp == null ? '–' : `${t.thumbsUp}%`}</span>
          <span className="sub" style={{ fontSize: 12 }}>of {plural(t?.thumbsAsked ?? 0, 'dictation')} asked</span>
        </section>
        <section className="card">
          <span className="sub">Sent to Google's review card</span>
          <span className={`big num${d ? '' : ' skel'}`}>{n(t?.sentToReview ?? 0)}</span>
          <span className="sub" style={{ fontSize: 12 }}>said Great to the week question</span>
        </section>
        <section className="card">
          <span className="sub">Open messages</span>
          <span className={`big num${d ? '' : ' skel'}`}>{n(t?.open ?? 0)}</span>
          {t && t.openOld > 0 ? <span className="dn">{plural(t.openOld, 'is', 'are')} older than 2 days</span> : <span className="sub" style={{ fontSize: 12 }}>None waiting long</span>}
        </section>
      </div>

      <div className="grid2">
        <section className="card">
          <h2 className="serif ucard-h" style={{ margin: 0 }}>How was this week with Sayd?</h2>
          <div className="wk" role="img" aria-label="Week answers over the last 8 weeks">
            {(d?.weeks ?? Array.from({ length: 8 }, (_, i) => ({ week: String(i), great: 0, okay: 0, bad: 0 }))).map((w) => {
              const tot = w.great + w.okay + w.bad
              const h = (tot / maxWeek) * 100
              return (
                <div key={w.week} title={`${w.week}: ${w.great} Great, ${w.okay} Okay, ${w.bad} Not good`}>
                  <span style={{ display: 'flex', flexDirection: 'column-reverse', height: `${h}%` }}>
                    <s style={{ height: tot ? `${(w.great / tot) * 100}%` : 0, background: 'var(--accent)' }} />
                    <s style={{ height: tot ? `${(w.okay / tot) * 100}%` : 0, background: 'var(--warn)', opacity: 0.8 }} />
                    <s style={{ height: tot ? `${(w.bad / tot) * 100}%` : 0, background: 'var(--bad)', opacity: 0.85 }} />
                  </span>
                </div>
              )
            })}
          </div>
          <div className="wk-days">
            {(d?.weeks ?? []).map((w, i) => <span key={w.week}>{i === (d?.weeks.length ?? 0) - 1 ? 'This week' : `W${w.week.slice(-2)}`}</span>)}
          </div>
          <div className="lgd">
            <span><i style={{ background: 'var(--accent)' }} />Great</span>
            <span><i style={{ background: 'var(--warn)' }} />Okay</span>
            <span><i style={{ background: 'var(--bad)' }} />Not good</span>
          </div>
        </section>
        <section className="card">
          <h2 className="serif ucard-h" style={{ margin: 0 }}>What got in the way</h2>
          {d && d.reasons.every((r) => !r.count) && <div className="sub" style={{ marginTop: 12 }}>Nobody has ticked a reason in this range.</div>}
          <div style={{ marginTop: 8 }}>
            {d?.reasons.filter((r) => r.count).map((r) => (
              <div key={r.key} className="hb">
                <span>{r.label}</span>
                <i><b style={{ width: `${(r.share / topReason) * 100}%` }} /></i>
                <span className="sub num">{r.share}%</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="ucard-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h2 className="serif ucard-h" style={{ margin: 0 }}>Messages</h2>
          <div className="fb-filters">
            {STATUSES.map((s) => (
              <button key={s.key} className={`chip${status === s.key ? ' on' : ''}`} aria-pressed={status === s.key} onClick={() => { setStatus(s.key); setPage(0) }}>{s.label}</button>
            ))}
          </div>
        </div>
        {d && d.items.length === 0 && <div className="sub" style={{ marginTop: 12 }}>{status === 'open' ? 'Nothing waiting. Every message is read.' : 'Nothing here yet. Feedback from build 22 on Android shows here as it comes in.'}</div>}
        <div style={{ marginTop: 4, opacity: isFetching ? 0.6 : 1, transition: 'opacity .15s' }}>
          {d?.items.map((f) => (
            <FeedbackRow
              key={f.id}
              f={f}
              who={<Link to="/users/$id" params={{ id: f.userId }} search={{ tab: 'feedback' } as never} className="fb-who">{f.name || f.email?.split('@')[0] || 'Deleted account'}</Link>}
              onDone={me.role === 'owner' && (f.status === 'open' || f.message || f.reasons.length) ? () => flip.mutate(f) : undefined}
              busy={flip.isPending}
            />
          ))}
        </div>
        {d && d.total > PAGE && (
          <div className="btn-row" style={{ alignItems: 'center' }}>
            <button className="btn" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><Icon name="back" size={16} />Newer</button>
            <span className="sub">{n(page * PAGE + 1)} to {n(Math.min(d.total, (page + 1) * PAGE))} of {n(d.total)}</span>
            <button className="btn" disabled={(page + 1) * PAGE >= d.total} onClick={() => setPage((p) => p + 1)}>Older<Icon name="next" size={16} /></button>
          </div>
        )}
        {flip.error && <div className="signin-err">{flip.error.message}</div>}
      </section>
    </>
  )
}
