import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { api } from '../api'
import { ago, n } from '../ui/format'

// Every email Sayd sent, newest first, with Resend's latest delivery status.

const STATUS: Record<string, { label: string; cls: string }> = {
  delivered: { label: 'Delivered', cls: 'pro' },
  opened: { label: 'Opened', cls: 'pro' },
  clicked: { label: 'Clicked', cls: 'pro' },
  sent: { label: 'Sent', cls: 'free' },
  queued: { label: 'Queued', cls: 'free' },
  scheduled: { label: 'Scheduled', cls: 'free' },
  delivery_delayed: { label: 'Delayed', cls: 'lim' },
  bounced: { label: 'Bounced', cls: 'bad' },
  complained: { label: 'Marked spam', cls: 'bad' },
  failed: { label: 'Failed', cls: 'bad' },
  canceled: { label: 'Cancelled', cls: 'free' },
}
const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'ok', label: 'Delivered', match: (s: string) => ['delivered', 'opened', 'clicked'].includes(s) },
  { key: 'wait', label: 'On the way', match: (s: string) => ['sent', 'queued', 'scheduled', 'delivery_delayed'].includes(s) },
  { key: 'bad', label: 'Problems', match: (s: string) => ['bounced', 'complained', 'failed'].includes(s) },
]

export function EmailsPage() {
  const [filter, setFilter] = useState('all')
  const q = useInfiniteQuery({
    queryKey: ['emails'],
    queryFn: ({ pageParam }) => api.emails(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore && last.emails.length ? last.emails.at(-1)!.id : undefined),
  })
  const all = q.data?.pages.flatMap((p) => p.emails) ?? []
  const problem = q.data?.pages[0]?.error
  const f = FILTERS.find((x) => x.key === filter)!
  const rows = all.filter((e) => f.match(e.status))

  return (
    <>
      <div className="top">
        <h1 className="serif">Emails</h1>
      </div>
      {q.error && <div className="card err">Couldn't load emails. {q.error.message}</div>}
      {problem && <div className="note" style={{ marginBottom: 14 }}>{problem}</div>}

      <div className="chips" role="tablist">
        {FILTERS.map((x) => (
          <button key={x.key} role="tab" aria-selected={filter === x.key} className={`chip${filter === x.key ? ' on' : ''}`} onClick={() => setFilter(x.key)}>
            {x.label} <span className="c">{q.data ? n(all.filter((e) => x.match(e.status)).length) : ''}</span>
          </button>
        ))}
      </div>

      {q.data && rows.length === 0 && !problem && <div className="card sub" style={{ textAlign: 'center', padding: 32 }}>No emails here.</div>}

      {rows.length > 0 && (
        <>
          <div className="card hide-m" style={{ padding: '4px 8px' }}>
            <table>
              <thead>
                <tr>
                  <th>Sent</th>
                  <th>To</th>
                  <th>Subject</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody className="static">
                {rows.map((e) => {
                  const s = STATUS[e.status] ?? { label: e.status, cls: 'free' }
                  return (
                    <tr key={e.id}>
                      <td className="sub">{ago(e.createdAt)}</td>
                      <td style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.to}</td>
                      <td style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.subject}</td>
                      <td>
                        <span className={`pill ${s.cls}`}>{s.label}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="show-m">
            <div className="card" style={{ padding: '4px 16px' }}>
              {rows.map((e) => {
                const s = STATUS[e.status] ?? { label: e.status, cls: 'free' }
                return (
                  <div key={e.id} className="mrow">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ fontWeight: 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.subject}</b>
                      <div className="sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {e.to} · {ago(e.createdAt)}
                      </div>
                    </div>
                    <span className={`pill ${s.cls}`}>{s.label}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      {q.hasNextPage && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
          <button className="btn" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
            {q.isFetchingNextPage ? 'Loading…' : 'Show older emails'}
          </button>
        </div>
      )}
    </>
  )
}
