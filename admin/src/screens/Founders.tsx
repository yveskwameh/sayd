import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { api } from '../api'
import { can, useMe } from '../me'
import { Ring } from '../ui/charts'
import { ago, day, initials, money, n } from '../ui/format'

export function FoundersPage() {
  const me = useMe()
  const navigate = useNavigate()
  const { data: d, error } = useQuery({ queryKey: ['founders'], queryFn: api.founders })
  const linkable = can(me, 'users')
  const open = (id: string) => linkable && navigate({ to: '/users/$id', params: { id } })
  const qc = useQueryClient()
  const check = useMutation({
    mutationFn: api.checkFounders,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['founders'] })
      qc.invalidateQueries({ queryKey: ['finance'] })
      qc.invalidateQueries({ queryKey: ['overview'] })
    },
  })
  const pill = (f: { isTest: boolean; noPayment: boolean; seat: number | null }) =>
    f.isTest ? <span className="pill test">Test</span>
    : f.noPayment ? <span className="pill lim" title="No paid founding order in Polar">Unpaid</span>
    : <span className="pill founder">{f.seat ? `#${f.seat}` : '–'}</span>

  return (
    <>
      <div className="top">
        <h1 className="serif">Founders</h1>
      </div>
      {error && !d && <div className="card err">Couldn't load founders. {error.message}</div>}

      <section className="card fhead">
        <Ring pct={d ? (d.taken / d.places) * 100 : 0} size={96} stroke={10} label={d ? n(d.taken) : ''} />
        <div>
          <div className="big num">{d ? `${n(d.taken)} of ${n(d.places)}` : '–'}</div>
          <div className="sub">
            founding places taken{d ? `, ${n(d.places - d.taken)} left` : ''}
            {d?.revenueCents !== null && d?.revenueCents !== undefined ? `. ${money(d.revenueCents)} so far` : ''}
          </div>
        </div>
      </section>

      <section className="card check-row" style={{ marginTop: 14 }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>Checked against Polar</div>
          <div className="sub">
            {d?.checkedAt
              ? `Last checked ${ago(d.checkedAt)}. Founders without a paid founding order show "Unpaid" and don't take a place.`
              : 'Not checked yet. Until the first check, every founder counts. Sayd checks every night.'}
          </div>
          {check.data && (
            <div className="sub" style={{ marginTop: 4 }}>
              {n(check.data.orders)} paid orders in Polar, {n(check.data.linked)} of {n(check.data.founders)} founders matched{check.data.withoutOrder ? `, ${n(check.data.withoutOrder)} without a payment` : ''}.
            </div>
          )}
          {check.error && <div className="signin-err" style={{ marginTop: 6, marginBottom: 0 }}>{check.error.message}</div>}
        </div>
        {d?.canCheck && (
          <button className="btn" onClick={() => check.mutate()} disabled={check.isPending}>
            {check.isPending ? 'Checking…' : 'Check with Polar'}
          </button>
        )}
      </section>

      {d && d.founders.length === 0 && <div className="card sub" style={{ marginTop: 14, textAlign: 'center', padding: 32 }}>No founding members yet.</div>}

      {d && d.founders.length > 0 && (
        <>
          <div className="card hide-m" style={{ marginTop: 14, padding: '4px 8px' }}>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 70 }}>Place</th>
                  <th>Person</th>
                  <th>Joined</th>
                  <th>Cloud words this week</th>
                  <th>Last seen</th>
                </tr>
              </thead>
              <tbody className={linkable ? '' : 'static'}>
                {d.founders.map((f) => (
                  <tr key={f.id} onClick={() => open(f.id)}>
                    <td>
                      {pill(f)}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div className="av">{initials(f.name, f.email)}</div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{f.name || f.email.split('@')[0]}</div>
                          <div className="sub">{f.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="sub">{day(f.joinedAt)}</td>
                    <td className="num">{n(f.words)}</td>
                    <td className="sub">{ago(f.lastSeen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="show-m" style={{ marginTop: 14 }}>
            <div className="card" style={{ padding: '4px 16px' }}>
              {d.founders.map((f) => {
                const body = (
                  <>
                    {pill(f)}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ fontWeight: 600 }}>{f.name || f.email.split('@')[0]}</b>
                      <div className="sub">
                        {n(f.words)} words this week · {ago(f.lastSeen)}
                      </div>
                    </div>
                  </>
                )
                return linkable ? (
                  <Link key={f.id} to="/users/$id" params={{ id: f.id }} className="mrow">
                    {body}
                  </Link>
                ) : (
                  <div key={f.id} className="mrow">
                    {body}
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}
    </>
  )
}
