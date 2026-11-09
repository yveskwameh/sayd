import { Fragment, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { FinanceTabs } from '../shell'
import { Icon, type IconName } from '../ui/icons'
import { dayYear, money, n, plural } from '../ui/format'
import type { CodeKind, CodeRow, Codes, GiftRow, NewCode, ProCodeRow } from '../../shared/types'
import { MakerFields, ready, sentence, useMakeCode, useMakerState, type MakerType } from './CodeMaker'
import { Link } from '@tanstack/react-router'

// Finance > Codes (Yves, 7 Nov 2026): student, creator and test discount codes, made on Polar from here.
// Student: 30% off Pro for the first 12 months, one use. Creator: 20% off the first Pro payment, and the
// creator earns 20% of what Sayd receives from it, paid by hand each month. Test: 100% off one purchase.

type MakeKind = Exclude<NewCode['kind'], 'custom'>
const KIND: Record<CodeKind, { label: string; icon: IconName; pill: string }> = {
  creator: { label: 'Creator', icon: 'star', pill: 'pro' },
  student: { label: 'Student', icon: 'user', pill: 'free' },
  test: { label: 'Test', icon: 'laptop', pill: 'test' },
  custom: { label: 'Discount', icon: 'tag', pill: 'free' },
  other: { label: 'Other', icon: 'tag', pill: 'free' },
}
const PRESET: Record<MakeKind, { title: string; what: string; button: string }> = {
  student: { title: 'Student code', what: '30% off Pro for a year. One use, for one student.', button: 'Make a student code' },
  creator: { title: 'Creator code', what: '20% off the first Pro payment for their audience. They earn 20% of what it brings in.', button: 'Make a creator code' },
  test: { title: 'Test code', what: '100% off one purchase of any plan, for your test accounts. One use.', button: 'Make a test code' },
}

const owed = (r: CodeRow, which: 'thisMonth' | 'lastMonth') => Math.round(((r.sales?.[which] ?? 0) * (r.commissionPct ?? 20)) / 100)

function CopyCode({ code, big }: { code: string | null; big?: boolean }) {
  const [copied, setCopied] = useState(false)
  if (!code) return <span className="sub">No code, link only</span>
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      /* clipboard blocked */
    }
  }
  return (
    <button className={`code-chip${big ? ' big' : ''}`} onClick={copy} title="Copy code">
      <span className="mono">{code}</span>
      <span className="code-copy">{copied ? 'Copied' : <Icon name="copy" size={big ? 16 : 14} />}</span>
    </button>
  )
}

function useCodes() {
  return useQuery({ queryKey: ['codes'], queryFn: api.codes, refetchInterval: 120_000 })
}
function useMake(onMade?: (r: CodeRow) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (c: NewCode) => api.addCode(c),
    onSuccess: (r) => {
      qc.setQueryData<Codes>(['codes'], (d) => (d ? { ...d, codes: [r, ...d.codes] } : d))
      onMade?.(r)
    },
  })
}
function useEnd() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.endCode(id),
    onSuccess: (_r, id) => qc.setQueryData<Codes>(['codes'], (d) => (d ? { ...d, codes: d.codes.map((c) => (c.id === id ? { ...c, off: true, endsAt: Math.floor(Date.now() / 1000) } : c)) } : d)),
  })
}

function TurnOff({ r }: { r: CodeRow }) {
  const end = useEnd()
  const [sure, setSure] = useState(false)
  if (r.off || (r.maxUses && r.used >= r.maxUses)) return null
  if (!sure)
    return (
      <button className="link" onClick={(e) => { e.stopPropagation(); setSure(true) }}>
        Turn off
      </button>
    )
  return (
    <span className="off-confirm" onClick={(e) => e.stopPropagation()}>
      <button className="btn dng sm" disabled={end.isPending} onClick={() => end.mutate(r.id)}>
        {end.isPending ? 'Turning off…' : 'Turn off'}
      </button>
      <button className="link" onClick={() => setSure(false)}>Keep</button>
    </span>
  )
}

/** The form that makes a code: the creator's name for creator codes, an optional note and end date otherwise. */
function MakeForm({ kind, onDone, compact }: { kind: MakeKind; onDone?: (r: CodeRow) => void; compact?: boolean }) {
  const [name, setName] = useState('')
  const [made, setMade] = useState<CodeRow | null>(null)
  const make = useMake((r) => {
    setMade(r)
    setName('')
    onDone?.(r)
  })
  const ready = kind !== 'creator' || name.trim().length >= 2
  return (
    <form
      className={`make-form${compact ? ' compact' : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) make.mutate({ kind, name: name.trim() || undefined })
      }}
    >
      {kind === 'creator' && (
        <label className="field" style={{ marginBottom: 10 }}>
          <span className="lbl">Creator's name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tolu Builds" maxLength={60} />
          <span className="sub" style={{ fontSize: 12 }}>
            {name.trim() ? (
              <>The code will be <b className="mono">{name.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || '…'}</b></>
            ) : (
              'The code is their name in capitals, letters and numbers only.'
            )}
          </span>
        </label>
      )}
      <button className={`btn pri${compact ? '' : ' wide'}`} disabled={!ready || make.isPending}>
        {make.isPending ? 'Making it on Polar…' : PRESET[kind].button}
      </button>
      {make.error && <div className="sub warn-t" style={{ marginTop: 8 }}>{make.error.message}</div>}
      {made && !make.error && (
        <div className="made">
          <span className="sub">Ready to send:</span>
          <CopyCode code={made.code} big />
        </div>
      )}
    </form>
  )
}


// MARK: New code (Yves, 9 Nov 2026): free Pro codes and discount codes he sets up himself

// Yves picked option A (9 Nov 2026): New code opens a panel from the right (from Whop and Eventbrite on Mobbin).

function TypeSwitch({ type, set }: { type: MakerType; set: (t: MakerType) => void }) {
  const opt = (t: MakerType, title: string, sub: string, icon: 'gift' | 'tag') => (
    <button type="button" className={`mk-type${type === t ? ' on' : ''}`} onClick={() => set(t)}>
      <span className="lrow-ic"><Icon name={icon} size={16} /></span>
      <span><b>{title}</b><span className="sub">{sub}</span></span>
    </button>
  )
  return (
    <div className="mk-types">
      {opt('free', 'Free Pro', 'Pro for a while, no card', 'gift')}
      {opt('discount', 'Discount', 'Money off in the checkout', 'tag')}
    </div>
  )
}

function Maker({ type, explain, onClose }: { type: MakerType; explain: boolean; onClose?: () => void }) {
  const s = useMakerState(type)
  const [made, setMade] = useState<string | null>(null)
  const make = useMakeCode(type, s, (code) => { setMade(code); s.setCode('') })
  const ok = ready(type, s)
  return (
    <form className={`mk-form${explain ? ' explain' : ''}`} onSubmit={(e) => { e.preventDefault(); if (ok) make.mutate() }}>
      <div className="mk-fields"><MakerFields type={type} s={s} explain={explain} /></div>
      <div className="mk-foot">
        <p className="mk-say">{sentence(type, s)}</p>
        {make.error && <div className="sub warn-t">{make.error.message}</div>}
        {made && !make.error && (
          <div className="made"><span className="sub">Made. Ready to send:</span><CopyCode code={made} big /></div>
        )}
        <div className="mk-btns">
          {onClose && <button type="button" className="btn" onClick={onClose}>Close</button>}
          <button className="btn pri" disabled={!ok || make.isPending}>
            {make.isPending ? 'Making it…' : type === 'free' ? 'Make the free Pro code' : 'Make the discount code'}
          </button>
        </div>
      </div>
    </form>
  )
}

function NewCodeSheet({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<MakerType>('free')
  return (
    <div className="mk-dim" onClick={onClose}>
      <aside className="mk-sheet" onClick={(e) => e.stopPropagation()} aria-label="New code">
        <div className="mk-head">
          <b className="serif" style={{ fontSize: 22, fontWeight: 400 }}>New code</b>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <TypeSwitch type={type} set={setType} />
        <Maker key={type} type={type} explain={false} onClose={onClose} />
      </aside>
    </div>
  )
}

function usedText(used: number, max: number | null) {
  return max === null ? `${n(used)} used, no limit` : `${n(used)} of ${n(max)} used`
}

function ProOff({ r }: { r: ProCodeRow }) {
  const qc = useQueryClient()
  const end = useMutation({
    mutationFn: () => api.endProCode(r.id),
    onSuccess: () => qc.setQueryData<Codes>(['codes'], (d) => (d ? { ...d, proCodes: d.proCodes.map((c) => (c.id === r.id ? { ...c, off: true } : c)) } : d)),
  })
  const [sure, setSure] = useState(false)
  if (r.off) return <span className="pill free">Ended</span>
  if (!sure) return <button className="link" onClick={(e) => { e.stopPropagation(); setSure(true) }}>Turn off</button>
  return (
    <span className="off-confirm" onClick={(e) => e.stopPropagation()}>
      <button className="btn dng sm" disabled={end.isPending} onClick={() => end.mutate()}>{end.isPending ? 'Turning off…' : 'Turn off'}</button>
      <button className="link" onClick={() => setSure(false)}>Keep</button>
    </span>
  )
}

function FreeProCodes({ d }: { d: Codes }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <div className="ucard-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="lrow-ic"><Icon name="gift" size={16} /></div>
          <div>
            <b style={{ fontWeight: 600 }}>Free Pro codes</b>
            <div className="sub">Pro for 1 to 12 months with no card. People enter them in Sayd, under Have a code?</div>
          </div>
        </div>
      </div>
      {d.proError && <div className="sub warn-t" style={{ marginTop: 10 }}>{d.proError}</div>}
      {d.proCodes.length === 0 ? (
        <div className="sub" style={{ marginTop: 14 }}>No free Pro codes yet.</div>
      ) : (
        <table className="codes-tbl" style={{ marginTop: 10 }}>
          <thead>
            <tr><th>Code</th><th className="hide-xs">Pro for</th><th>Used</th><th className="hide-s">Last day</th><th /></tr>
          </thead>
          <tbody>
            {d.proCodes.map((r) => (
              <Fragment key={r.id}>
                <tr className={`${r.off ? 'dim ' : ''}clickable`} onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <td>
                    <CopyCode code={r.code} />
                    {r.note && <div className="sub" style={{ marginTop: 6 }}>{r.note}</div>}
                  </td>
                  <td className="hide-xs">{r.months === 1 ? '1 month' : `${r.months} months`}</td>
                  <td className="num">{usedText(r.used, r.maxUses)}</td>
                  <td className="hide-s">{r.endsAt ? dayYear(r.endsAt) : 'None'}</td>
                  <td className="c-act">{d.canEdit ? <ProOff r={r} /> : r.off ? <span className="pill free">Ended</span> : null}</td>
                </tr>
                {open === r.id && (
                  <tr className="who-row">
                    <td colSpan={5}>
                      {r.uses.length === 0 ? (
                        <span className="sub">Nobody has used it yet.</span>
                      ) : (
                        <div className="who-list">
                          {r.uses.map((u) => (
                            <Link key={u.userId} to="/users/$id" params={{ id: u.userId }} className="chip">
                              {u.name || u.email || 'Someone'}<span className="c">{dayYear(u.at)}</span>
                            </Link>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function DiscountCodes({ d }: { d: Codes }) {
  const list = d.codes.filter((r) => r.kind === 'custom')
  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <div className="ucard-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="lrow-ic"><Icon name="tag" size={16} /></div>
          <div>
            <b style={{ fontWeight: 600 }}>Discount codes</b>
            <div className="sub">Money off in the checkout, set up by you.</div>
          </div>
        </div>
      </div>
      {list.length === 0 ? (
        <div className="sub" style={{ marginTop: 14 }}>No discount codes yet.</div>
      ) : (
        <table className="codes-tbl" style={{ marginTop: 10 }}>
          <thead>
            <tr><th>Code</th><th className="hide-xs">What it gives</th><th>Used</th><th className="hide-s">Last day</th><th /></tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} className={r.off ? 'dim' : ''}>
                <td>
                  <CopyCode code={r.code} />
                  {r.note && <div className="sub" style={{ marginTop: 6 }}>{r.note}</div>}
                </td>
                <td className="hide-xs">
                  <div>{r.name}</div>
                  <div className="sub">{r.products.map((p) => p.replace(/^Sayd /, '')).join(', ')}</div>
                </td>
                <td className="num">{usedText(r.used, r.maxUses)}</td>
                <td className="hide-s">{r.endsAt ? dayYear(r.endsAt) : 'None'}</td>
                <td className="c-act">{r.off ? <span className="pill free">Ended</span> : d.canEdit && <TurnOff r={r} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

// MARK: The page: what creators are owed, then a section for each kind of code (Yves picked layout C, 7 Nov 2026)

function Section({ kind, d, children }: { kind: MakeKind; d: Codes; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <div className="ucard-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="lrow-ic"><Icon name={KIND[kind].icon} size={16} /></div>
          <div>
            <b style={{ fontWeight: 600 }}>{`${KIND[kind].label} codes`}</b>
            <div className="sub">{PRESET[kind].what}</div>
          </div>
        </div>
        {d.canEdit && (
          <button className={`btn${open ? '' : ' pri'}`} onClick={() => setOpen(!open)}>
            {open ? 'Close' : <><Icon name="plus" size={16} />New</>}
          </button>
        )}
      </div>
      {open && (
        <div className="make-inline">
          <MakeForm kind={kind} compact />
        </div>
      )}
      <div style={{ marginTop: 10 }}>{children}</div>
    </section>
  )
}

function ByKind({ d }: { d: Codes }) {
  const creators = d.codes.filter((r) => r.kind === 'creator')
  const students = d.codes.filter((r) => r.kind === 'student')
  const tests = d.codes.filter((r) => r.kind === 'test')
  const thisMonth = creators.reduce((s, r) => s + owed(r, 'thisMonth'), 0)
  const lastMonth = creators.reduce((s, r) => s + owed(r, 'lastMonth'), 0)
  const unused = students.filter((r) => !r.off && r.used === 0).length
  return (
    <>
      <div className="kpi-row">
        <div className="card"><span className="lbl">Owed to creators for last month</span><span className="big">{money(lastMonth)}</span><span className="sub">Pay each creator by hand. Their share is in the table.</span></div>
        <div className="card"><span className="lbl">Earned by creators this month</span><span className="big">{money(thisMonth)}</span><span className="sub">{plural(creators.reduce((s, r) => s + r.used, 0), 'payment')} with their codes</span></div>
        <div className="card"><span className="lbl">Student codes not used yet</span><span className="big">{n(unused)}</span><span className="sub">of {n(students.length)} sent</span></div>
      </div>
      <Section kind="creator" d={d}>
        <table className="codes-tbl">
          <thead>
            <tr>
              <th>Creator and code</th>
              <th className="hide-xs">Used</th>
              <th className="hide-s">Last month</th>
              <th>This month</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {creators.map((r) => (
              <tr key={r.id} className={r.off ? 'dim' : ''}>
                <td>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>{r.creator}</div>
                  <CopyCode code={r.code} />
                  {!r.off && d.canEdit && <div className="show-xs" style={{ marginTop: 6 }}><TurnOff r={r} /></div>}
                </td>
                <td className="num hide-xs">{n(r.used)}</td>
                <td className="hide-s num">{money(owed(r, 'lastMonth'))}</td>
                <td className="num">{money(owed(r, 'thisMonth'))}</td>
                <td className="c-act hide-xxs">{r.off ? <span className="pill free">Ended</span> : d.canEdit && <TurnOff r={r} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section kind="student" d={d}>
        <div className="code-cloud">
          {students.map((r) => (
            <div key={r.id} className={`code-tile${r.used ? ' dim' : ''}`}>
              <CopyCode code={r.code} />
              <span className="sub">{r.used ? 'Used' : r.off ? 'Turned off' : `Made ${dayYear(r.createdAt)}`}</span>
              {d.canEdit && <TurnOff r={r} />}
            </div>
          ))}
        </div>
      </Section>
      <Section kind="test" d={d}>
        <div className="code-cloud">
          {tests.map((r) => (
            <div key={r.id} className={`code-tile${r.used ? ' dim' : ''}`}>
              <CopyCode code={r.code} />
              <span className="sub">{r.used ? 'Used' : r.off ? 'Turned off' : 'Not used yet'}</span>
              {d.canEdit && <TurnOff r={r} />}
            </div>
          ))}
        </div>
      </Section>
    </>
  )
}

// MARK: Gifts (9 Nov 2026): Pro passes bought as gifts on getsayd.xyz/gift. Nothing to make here; the list shows
// who each one is for, from whom, and where it is: going out on a date, sent, opened, or refunded.

function giftState(g: GiftRow): { label: string; pill: string } {
  if (g.status === 'refunded') return { label: 'Refunded', pill: 'bad' }
  if (g.status === 'opened') return { label: `Opened ${dayYear(g.openedAt!)}`, pill: 'pro' }
  if (g.status === 'paid' && g.sendAt && g.sendAt * 1000 > Date.now()) return { label: `Goes out ${dayYear(g.sendAt)}`, pill: 'lim' }
  if (g.delivery === 'me') return { label: 'With the buyer', pill: 'free' }
  return { label: 'Sent, not opened', pill: 'free' }
}

function Gifts({ gifts }: { gifts: GiftRow[] }) {
  const opened = gifts.filter((g) => g.status === 'opened').length
  const live = gifts.filter((g) => g.status !== 'refunded')
  const earned = live.reduce((s, g) => s + (g.cents ?? 0), 0)
  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <div className="ucard-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="lrow-ic"><Icon name="gift" size={16} /></div>
          <div>
            <b style={{ fontWeight: 600 }}>Gifts</b>
            <div className="sub">
              {gifts.length ? `${plural(live.length, 'gift')}, ${money(earned)} paid. ${n(opened)} opened.` : 'Pro passes people bought for someone else on getsayd.xyz/gift.'}
            </div>
          </div>
        </div>
        <a className="btn" href="https://getsayd.xyz/gift" target="_blank" rel="noreferrer">Gift page</a>
      </div>
      {gifts.length === 0 ? (
        <div className="sub" style={{ marginTop: 14 }}>No gifts yet. They show here as soon as one is paid.</div>
      ) : (
        <table className="codes-tbl gifts-tbl" style={{ marginTop: 10 }}>
          <thead>
            <tr>
              <th>For</th>
              <th className="hide-xs">From</th>
              <th className="hide-s">Pass</th>
              <th className="c-act">Where it is</th>
            </tr>
          </thead>
          <tbody>
            {gifts.map((g) => {
              const st = giftState(g)
              return (
                <tr key={g.id} className={g.status === 'refunded' ? 'dim' : ''}>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      {g.openedBy ? <Link to="/users/$id" params={{ id: g.openedBy }}>{g.toName || 'Someone'}</Link> : g.toName || 'Someone'}
                    </div>
                    <div className="sub show-xs">From {g.fromName || 'someone'}, {g.months} months</div>
                    <div className="sub hide-xs">{g.paidAt ? `Paid ${dayYear(g.paidAt)}` : ''}</div>
                  </td>
                  <td className="hide-xs">{g.fromName || 'Someone'}</td>
                  <td className="hide-s">{g.months} months, {money(g.cents ?? 0)}</td>
                  <td className="c-act"><span className={`pill ${st.pill}`}>{st.label}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}

export function CodesPage() {
  const { data: d, error } = useCodes()
  const [sheet, setSheet] = useState(false)
  return (
    <>
      <div className="top">
        <h1 className="serif">Finance</h1>
        {d?.canEdit && (
          <button className="btn pri" onClick={() => setSheet(true)}><Icon name="plus" size={16} />New code</button>
        )}
      </div>
      <FinanceTabs />
      <p className="sub" style={{ margin: '0 0 16px', maxWidth: 640 }}>
        Free Pro codes and discount codes you set up yourself, plus the student, creator and test presets. Gifts bought on the website are listed at the bottom.
        {d && !d.canEdit ? ' Only owners can make or turn off a code.' : ''}
      </p>
      {error && !d && <div className="card err">Couldn't load codes. {error.message}</div>}
      {d?.error && <div className="card warn-card" style={{ marginBottom: 14 }}>{d.error}</div>}
      {!d && !error && <div className="card"><div className="skel" style={{ height: 160 }} /></div>}
      {d && <FreeProCodes d={d} />}
      {d && !d.error && <DiscountCodes d={d} />}
      {d && !d.error && <ByKind d={d} />}
      {sheet && <NewCodeSheet onClose={() => setSheet(false)} />}
      {d && <Gifts gifts={d.gifts ?? []} />}
    </>
  )
}
