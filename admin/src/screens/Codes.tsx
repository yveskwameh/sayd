import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { FinanceTabs } from '../shell'
import { Icon, type IconName } from '../ui/icons'
import { dayYear, money, n, plural } from '../ui/format'
import type { CodeKind, CodeRow, Codes, NewCode } from '../../shared/types'

// Finance > Codes (Yves, 7 Nov 2026): student, creator and test discount codes, made on Polar from here.
// Student: 30% off Pro for the first 12 months, one use. Creator: 20% off the first Pro payment, and the
// creator earns 20% of what Sayd receives from it, paid by hand each month. Test: 100% off one purchase.

type MakeKind = NewCode['kind']
const KIND: Record<CodeKind, { label: string; icon: IconName; pill: string }> = {
  creator: { label: 'Creator', icon: 'star', pill: 'pro' },
  student: { label: 'Student', icon: 'user', pill: 'free' },
  test: { label: 'Test', icon: 'laptop', pill: 'test' },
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

export function CodesPage() {
  const { data: d, error } = useCodes()
  return (
    <>
      <div className="top">
        <h1 className="serif">Finance</h1>
      </div>
      <FinanceTabs />
      <p className="sub" style={{ margin: '0 0 16px', maxWidth: 640 }}>
        Discount codes for students, creators and your test accounts. They're made on Polar and work in Sayd's checkout straight away.
        {d && !d.canEdit ? ' Only owners can make or turn off a code.' : ''}
      </p>
      {error && !d && <div className="card err">Couldn't load codes. {error.message}</div>}
      {d?.error && <div className="card warn-card" style={{ marginBottom: 14 }}>{d.error}</div>}
      {!d && !error && <div className="card"><div className="skel" style={{ height: 160 }} /></div>}
      {d && !d.error && <ByKind d={d} />}
    </>
  )
}
