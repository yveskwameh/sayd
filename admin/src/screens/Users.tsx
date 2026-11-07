import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { api } from '../api'
import { Icon } from '../ui/icons'
import { ago, day, initials, n } from '../ui/format'
import { DELETE_REASONS, FREE_WEEKLY_WORDS, type DeletedInfo, type UserFilter, type UserRow } from '../../shared/types'

export type UsersSearch = { f?: UserFilter; q?: string; p?: number }

const PAGE_SIZE = 25

const CHIPS: { f: UserFilter; label: string }[] = [
  { f: 'all', label: 'All' },
  { f: 'free', label: 'Free' },
  { f: 'pro', label: 'Pro' },
  { f: 'founder', label: 'Founders' },
  { f: 'limit', label: 'Hit the limit' },
  { f: 'week', label: 'Joined this week' },
  { f: 'test', label: 'Test accounts' },
  { f: 'deleted', label: 'Deleted' },
]

/** Why an account was deleted, in a few words: the reason picked in the app, or that it was deleted from the dashboard. */
export function deletedWhy(d: DeletedInfo): string {
  if (d.by !== 'self') return 'Deleted from the dashboard'
  return d.reason ? DELETE_REASONS[d.reason] ?? 'Something else' : 'No reason given'
}

/** Whole days until a deleted account is erased. */
export const daysLeft = (d: DeletedInfo) => Math.max(0, Math.ceil((d.eraseAt - Date.now() / 1000) / 86_400))

export function DeletedPill() {
  return <span className="pill bad" title="Deleted, kept 30 days so it can be restored">Deleted</span>
}

export const METHOD: Record<string, string> = { google: 'Google', email: 'Email' }

/** Grey "Test" pill for test accounts: they bring in no income and take no founding place. */
export function TestPill() {
  return <span className="pill test" title="Test account: not counted as paying">Test</span>
}

/** Comped and Suspended, after the plan pill in the list and on the user page. */
export function StatePills({ u }: { u: Pick<UserRow, 'comped' | 'suspended'> }) {
  return (
    <>
      {u.comped && <span className="pill comp" title="Pro given for free from the dashboard">Comped</span>}
      {u.suspended && <span className="pill bad" title="Cloud paused from the dashboard">Suspended</span>}
    </>
  )
}

export function PlanPill({ u }: { u: Pick<UserRow, 'plan' | 'founderSeat'> }) {
  if (u.plan === 'pro')
    return (
      <span className="pill pro">
        <Icon name="spark" />
        Pro
      </span>
    )
  if (u.plan === 'founder') return <span className="pill founder">Founder{u.founderSeat ? ` #${u.founderSeat}` : ''}</span>
  return <span className="pill free">Free</span>
}

function Words({ u }: { u: UserRow }) {
  if (u.plan !== 'free')
    return (
      <span>
        <span className="num">{n(u.words)}</span> <span className="sub">no limit</span>
      </span>
    )
  const lim = u.words >= FREE_WEEKLY_WORDS
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div className="bar wbar">
        <b className={lim ? 'w' : ''} style={{ width: `${Math.min(100, (u.words / FREE_WEEKLY_WORDS) * 100)}%` }} />
      </div>
      <span className="num">{n(u.words)}</span>
      {lim && <span className="pill lim">Limit</span>}
    </div>
  )
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function Users() {
  const search = useSearch({ from: '/users' })
  const navigate = useNavigate({ from: '/users' })
  const filter = search.f ?? 'all'
  const [typed, setTyped] = useState(search.q ?? '')
  const q = useDebounced(typed, 250)
  const page = search.p ?? 1

  useEffect(() => {
    // A new search starts again at page 1
    if ((search.q ?? '') !== q) navigate({ search: (s: UsersSearch) => ({ ...s, q: q || undefined, p: undefined }), replace: true })
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  const { data, error, isFetching } = useQuery({
    queryKey: ['users', filter, q, page],
    queryFn: () => api.users(filter, q, PAGE_SIZE, (page - 1) * PAGE_SIZE),
    placeholderData: keepPreviousData,
  })
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  // A page number past the end (after a filter change, say) goes to the last page
  useEffect(() => {
    if (data && page > pages) navigate({ search: (s: UsersSearch) => ({ ...s, p: pages > 1 ? pages : undefined }), replace: true })
  }, [data, page, pages]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = (id: string) => navigate({ to: '/users/$id', params: { id } })
  const setFilter = (f: UserFilter) => navigate({ search: (s: UsersSearch) => ({ ...s, f: f === 'all' ? undefined : f, p: undefined }) })
  const goTo = (p: number) => {
    navigate({ search: (s: UsersSearch) => ({ ...s, p: p > 1 ? p : undefined }) })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const rows = data?.rows ?? []
  return (
    <>
      <div className="top">
        <h1 className="serif">Users</h1>
        <span className="sp" />
        <label className="search">
          <Icon name="search" size={16} />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search name or email" aria-label="Search users" />
        </label>
      </div>
      <div className="chips" role="tablist">
        {CHIPS.map((c) => (
          <button key={c.f} role="tab" aria-selected={filter === c.f} className={`chip${filter === c.f ? ' on' : ''}`} onClick={() => setFilter(c.f)}>
            {c.label} <span className="c">{data ? n(data.counts[c.f]) : ''}</span>
          </button>
        ))}
      </div>

      <div>
        <div style={{ minWidth: 0 }}>
          {error && !data ? (
            <div className="card err">Couldn't load users. {error.message}</div>
          ) : data && rows.length === 0 ? (
            <div className="card sub" style={{ textAlign: 'center', padding: 32 }}>
              {q ? `No one matches "${q}".` : filter === 'deleted' ? 'No accounts deleted in the last 30 days.' : 'No one here yet.'}
            </div>
          ) : (
            <>
              <div className="card hide-m" style={{ padding: '4px 8px', overflowX: 'auto', opacity: isFetching && data ? 0.7 : 1, transition: 'opacity .15s' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Person</th>
                      <th>{filter === 'deleted' ? 'Was on' : 'Plan'}</th>
                      <th className="hide-c">Sign-in</th>
                      <th>{filter === 'deleted' ? 'Why' : 'Cloud words this week'}</th>
                      <th className="hide-c">{filter === 'deleted' ? 'Deleted' : 'Joined'}</th>
                      <th>{filter === 'deleted' ? 'Erased in' : 'Last seen'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data ? rows : skeletonRows).map((u) => (
                      <tr key={u.id} onClick={() => data && open(u.id)}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div className="av">{data ? initials(u.name, u.email) : ''}</div>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600 }} className={data ? '' : 'skel'}>{u.name || u.email.split('@')[0]}</div>
                              <div className={`sub${data ? '' : ' skel'}`}>{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>{data && (<span style={{ display: 'inline-flex', gap: 6 }}>{u.deleted && <DeletedPill />}<PlanPill u={u} />{u.isTest && <TestPill />}<StatePills u={u} /></span>)}</td>
                        <td className="sub hide-c">{METHOD[u.method] ?? u.method}</td>
                        <td>{data && (u.deleted ? <span className="why">{deletedWhy(u.deleted)}</span> : <Words u={u} />)}</td>
                        <td className="sub hide-c">{data ? day(u.deleted ? u.deleted.at : u.createdAt) : ''}</td>
                        <td className="sub">{data ? (u.deleted ? `${daysLeft(u.deleted)} days` : ago(u.lastSeen)) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="show-m">
                <div className="card" style={{ padding: '4px 16px' }}>
                  {rows.map((u) => (
                    <Link key={u.id} to="/users/$id" params={{ id: u.id }} className="mrow">
                      <div className="av">{initials(u.name, u.email)}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <b style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name || u.email.split('@')[0]}</b>
                          {u.deleted && <DeletedPill />}
                          <PlanPill u={u} />
                          {u.isTest && <TestPill />}
                          <StatePills u={u} />
                        </div>
                        <div className="sub" style={{ marginTop: 2 }}>
                          {u.deleted ? `${deletedWhy(u.deleted)} · erased in ${daysLeft(u.deleted)} days` : `${n(u.words)} words this week · ${ago(u.lastSeen)}`}
                        </div>
                      </div>
                      {u.plan === 'free' && u.words >= FREE_WEEKLY_WORDS && <span className="pill lim">Limit</span>}
                    </Link>
                  ))}
                </div>
              </div>
              {data && data.total > 0 && <Pager page={page} pages={pages} total={data.total} shown={rows.length} busy={isFetching} goTo={goTo} />}
            </>
          )}
        </div>
      </div>
    </>
  )
}

// Page numbers with gaps: 1 … 4 5 6 … 52
function pageList(page: number, pages: number): (number | null)[] {
  const keep = new Set([1, pages, page - 1, page, page + 1])
  if (page <= 3) [2, 3, 4].forEach((p) => keep.add(p))
  if (page >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach((p) => keep.add(p))
  const list = [...keep].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b)
  const out: (number | null)[] = []
  list.forEach((p, i) => {
    if (i > 0 && p - list[i - 1] > 1) out.push(null)
    out.push(p)
  })
  return out
}

function Pager({ page, pages, total, shown, busy, goTo }: { page: number; pages: number; total: number; shown: number; busy: boolean; goTo: (p: number) => void }) {
  const from = (page - 1) * PAGE_SIZE + 1
  return (
    <nav className="pager" aria-label="Pages">
      <span className="sub num">
        {n(from)} to {n(from + shown - 1)} of {n(total)}
      </span>
      {pages > 1 && (
        <div className="pager-btns">
          <button className="pg" onClick={() => goTo(page - 1)} disabled={page === 1 || busy} aria-label="Previous page">
            <Icon name="back" size={16} />
          </button>
          {pageList(page, pages).map((p, i) =>
            p === null ? (
              <span key={`gap${i}`} className="pg-gap">…</span>
            ) : (
              <button key={p} className={`pg num hide-m${p === page ? ' on' : ''}`} onClick={() => goTo(p)} aria-current={p === page ? 'page' : undefined} disabled={busy && p !== page}>
                {n(p)}
              </button>
            ),
          )}
          <span className="sub num show-m-inline">
            Page {n(page)} of {n(pages)}
          </span>
          <button className="pg" onClick={() => goTo(page + 1)} disabled={page === pages || busy} aria-label="Next page">
            <Icon name="next" size={16} />
          </button>
        </div>
      )}
    </nav>
  )
}

const skeletonRows: UserRow[] = Array.from({ length: 8 }, (_, i) => ({
  id: `sk${i}`, name: 'Loading name', email: 'loading@example.com', method: '', plan: 'free', billing: null, founderSeat: null,
  createdAt: 0, renewsAt: null, endsAt: null, words: 0, lastSeen: null, priceCents: null, isTest: false, paying: false, suspended: false, comped: false, compUntil: null,
}))
