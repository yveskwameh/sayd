import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { Icon } from '../ui/icons'
import { ago, dayYear, initials } from '../ui/format'
import { MEMBER_SECTIONS, SECTION_NAMES, type InviteResult, type Member, type Section } from '../../shared/types'

// Owners only. Invite someone with a temporary password, choose what they can see, resend or remove.

const ACTIONS: Record<string, (target: string) => string> = {
  'member.invited': (t) => `invited ${t}`,
  'member.invite_resent': (t) => `sent a new invitation to ${t}`,
  'member.access_changed': (t) => `changed what ${t} can see`,
  'member.removed': (t) => `removed ${t}`,
  'member.password_changed': () => 'chose a new password',
  'member.passkeys_reset': (t) => `reset ${t}'s passkeys`,
  'passkey.added': () => 'added a passkey',
  'passkey.removed': () => 'removed a passkey',
  'backup_codes.renewed': () => 'made new backup codes',
  'signin.confirmed': () => 'signed in',
  'cost.added': (t) => `added the cost ${t}`,
  'cost.changed': (t) => `changed the cost ${t}`,
  'cost.removed': (t) => `removed the cost ${t}`,
  'setting.changed': (t) => (({ groq_plan: 'changed the Groq plan', web_deploy_hook: 'changed the website rebuild link', ai_budget_cents: 'changed the AI budget', ai_budget_basis: 'changed what the AI budget watches' }) as Record<string, string>)[t] ?? 'changed a setting',
  'user.marked_test': (t) => `marked ${t} as a test account`,
  'user.unmarked_test': (t) => `counted ${t} as a real account`,
  'user.comp': (t) => `gave ${t} Pro for free`,
  'user.uncomp': (t) => `ended ${t}'s free Pro`,
  'user.words': (t) => `set ${t}'s cloud words this week`,
  'user.edit': (t) => `edited ${t}`,
  'user.signout': (t) => `signed ${t} out everywhere`,
  'user.suspend': (t) => `suspended ${t}`,
  'user.unsuspend': (t) => `unsuspended ${t}`,
  'user.delete': (t) => `deleted the account ${t}`,
  'alerts.on': (t) => `turned on the ${t} alert`,
  'alerts.off': (t) => `turned off the ${t} alert`,
  'alerts.digest_hour': () => 'changed the daily digest time',
  'alerts.device_added': (t) => `turned on notifications on ${t}`,
  'alerts.device_removed': (t) => `turned off notifications on ${t}`,
  'founders.checked': () => 'checked founders against Polar',
  'founding.places': () => 'changed the number of founding places',
  'price.changed': (t) => `changed the ${t === 'founder' ? 'founding member' : t === 'pro_yearly' ? 'Pro yearly' : 'Pro monthly'} price`,
}

function AccessPicker({ value, onChange }: { value: Section[]; onChange: (v: Section[]) => void }) {
  const toggle = (s: Section) => onChange(value.includes(s) ? value.filter((x) => x !== s) : MEMBER_SECTIONS.filter((x) => x === s || value.includes(x)))
  return (
    <div className="access-pick" role="group" aria-label="Sections they can see">
      {MEMBER_SECTIONS.map((s) => (
        <button type="button" key={s} className={`chip${value.includes(s) ? ' on' : ''}`} aria-pressed={value.includes(s)} onClick={() => toggle(s)}>
          {SECTION_NAMES[s]}
        </button>
      ))}
    </div>
  )
}

function Sent({ result, onClose }: { result: InviteResult; onClose: () => void }) {
  const [copied, setCopied] = useState('')
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      setTimeout(() => setCopied(''), 1500)
    } catch {
      /* clipboard blocked */
    }
  }
  return (
    <div className={`card ${result.emailSent ? 'ok-card' : 'warn-card'}`}>
      <div style={{ fontWeight: 600 }}>
        {result.emailSent ? `Invitation sent to ${result.member.email}` : `The email to ${result.member.email} didn't go out`}
      </div>
      <p className="sub" style={{ marginTop: 4 }}>
        {result.emailSent
          ? 'It has a temporary password and a link. It works for 7 days, then you can send a new one.'
          : 'Send them the link and this temporary password another way. It works for 7 days and is shown only now.'}
      </p>
      {!result.emailSent && result.temporaryPassword && (
        <div className="temp-row">
          <code className="temp">{result.temporaryPassword}</code>
          <button className="btn" onClick={() => copy('password', result.temporaryPassword!)}>
            <Icon name="copy" size={16} />
            {copied === 'password' ? 'Copied' : 'Copy password'}
          </button>
          <button className="btn" onClick={() => copy('link', result.link)}>
            <Icon name="copy" size={16} />
            {copied === 'link' ? 'Copied' : 'Copy link'}
          </button>
        </div>
      )}
      <button className="link" style={{ marginTop: 10 }} onClick={onClose}>
        Done
      </button>
    </div>
  )
}

function InviteForm({ onDone, onCancel }: { onDone: (r: InviteResult) => void; onCancel: () => void }) {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [access, setAccess] = useState<Section[]>(['overview'])
  const qc = useQueryClient()
  const m = useMutation({
    mutationFn: () => api.invite(email, name, access),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['team'] })
      onDone(r)
    },
  })
  return (
    <form
      className="card invite"
      onSubmit={(e) => {
        e.preventDefault()
        m.mutate()
      }}
    >
      <h2 className="serif ucard-h">Invite someone</h2>
      <div className="invite-grid">
        <label className="field">
          <span className="lbl">Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required autoFocus />
        </label>
        <label className="field">
          <span className="lbl">Name (optional)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Their name" maxLength={80} />
        </label>
      </div>
      <div className="lbl" style={{ margin: '4px 0 8px' }}>
        What they can see
      </div>
      <AccessPicker value={access} onChange={setAccess} />
      {!access.includes('money') && <p className="sub" style={{ fontSize: 12, marginTop: 8 }}>Without Money, MRR and payments stay hidden on the Overview too.</p>}
      {m.error && <div className="signin-err" style={{ marginTop: 12 }}>{m.error.message}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
        <button className="btn pri" disabled={m.isPending || access.length === 0}>
          <Icon name="send" size={16} />
          {m.isPending ? 'Sending…' : 'Send invitation'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p className="sub" style={{ fontSize: 12, marginTop: 10 }}>
        They get an email with a temporary password and a link. After signing in they choose their own password.
      </p>
    </form>
  )
}

function MemberRow({ m, onSent }: { m: Member; onSent: (r: InviteResult) => void }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [access, setAccess] = useState<Section[]>(m.access)
  const [confirm, setConfirm] = useState(false)
  const refresh = () => qc.invalidateQueries({ queryKey: ['team'] })
  const save = useMutation({ mutationFn: () => api.setAccess(m.id, access), onSuccess: () => { setEditing(false); refresh() } })
  const resend = useMutation({ mutationFn: () => api.resendInvite(m.id), onSuccess: (r) => { refresh(); onSent(r) } })
  const remove = useMutation({ mutationFn: () => api.removeMember(m.id), onSuccess: refresh })
  // A lost phone: their passkeys and backup codes are removed, and they add a new passkey on their next sign-in.
  const resetKeys = useMutation({ mutationFn: () => api.resetMemberPasskeys(m.id), onSuccess: () => { setConfirmKeys(false); refresh() } })
  const [confirmKeys, setConfirmKeys] = useState(false)
  const owner = m.status === 'owner'
  const err = save.error ?? resend.error ?? remove.error ?? resetKeys.error

  return (
    <div className="mem">
      <div className="mem-main">
        <div className="av">{initials(m.name, m.email)}</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <b style={{ fontWeight: 600 }}>{m.name || m.email.split('@')[0]}</b>
            <span className={`pill ${owner ? 'founder' : m.status === 'active' ? 'pro' : 'lim'}`}>{owner ? 'Owner' : m.status === 'active' ? 'Active' : 'Invited'}</span>
          </div>
          <div className="sub" style={{ overflowWrap: 'anywhere' }}>{m.email}</div>
          <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
            {owner
              ? 'Sees everything, signs in with an email code and a passkey'
              : m.status === 'invited'
                ? `Invited ${m.invitedAt ? dayYear(m.invitedAt) : ''}${m.inviteExpiresAt ? `, link works until ${dayYear(m.inviteExpiresAt)}` : ''}`
                : `Last signed in ${ago(m.lastSignInAt)}`}
          </div>
        </div>
        {!owner && !editing && (
          <div className="mem-acts">
            <button className="btn" onClick={() => setEditing(true)}>Edit access</button>
            <button className="btn" onClick={() => resend.mutate()} disabled={resend.isPending}>
              {resend.isPending ? 'Sending…' : m.status === 'invited' ? 'Resend invitation' : 'Reset password'}
            </button>
            {m.status === 'active' &&
              (confirmKeys ? (
                <button className="btn dng" onClick={() => resetKeys.mutate()} disabled={resetKeys.isPending}>
                  {resetKeys.isPending ? 'Resetting…' : 'Yes, reset passkeys'}
                </button>
              ) : (
                <button className="btn" onClick={() => setConfirmKeys(true)} title="For a lost phone or computer: they add a new passkey on their next sign-in">
                  {resetKeys.isSuccess ? 'Passkeys reset' : 'Reset passkeys'}
                </button>
              ))}
            {confirm ? (
              <button className="btn dng" onClick={() => remove.mutate()} disabled={remove.isPending}>
                {remove.isPending ? 'Removing…' : 'Yes, remove'}
              </button>
            ) : (
              <button className="btn dng" onClick={() => setConfirm(true)} aria-label={`Remove ${m.email}`}>
                <Icon name="trash" size={16} />
                Remove
              </button>
            )}
          </div>
        )}
      </div>
      {editing ? (
        <div className="mem-edit">
          <AccessPicker value={access} onChange={setAccess} />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn pri" onClick={() => save.mutate()} disabled={save.isPending || access.length === 0}>
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
            <button className="btn" onClick={() => { setEditing(false); setAccess(m.access) }}>Cancel</button>
          </div>
        </div>
      ) : (
        !owner && (
          <div className="access-chips">
            {m.access.map((s) => (
              <span key={s} className="pill free">{SECTION_NAMES[s]}</span>
            ))}
          </div>
        )
      )}
      {err && <div className="signin-err" style={{ marginTop: 10, marginBottom: 0 }}>{err.message}</div>}
    </div>
  )
}

export function TeamPage() {
  const { data, error } = useQuery({ queryKey: ['team'], queryFn: api.team })
  const [inviting, setInviting] = useState(false)
  const [sent, setSent] = useState<InviteResult | null>(null)

  return (
    <>
      <div className="top">
        <h1 className="serif">Team</h1>
        <span className="sp" />
        {!inviting && (
          <button className="btn pri" onClick={() => { setInviting(true); setSent(null) }}>
            <Icon name="invite" size={16} />
            Invite someone
          </button>
        )}
      </div>
      <div className="team">
        {sent && <Sent result={sent} onClose={() => setSent(null)} />}
        {inviting && (
          <InviteForm
            onDone={(r) => {
              setInviting(false)
              setSent(r)
            }}
            onCancel={() => setInviting(false)}
          />
        )}
        {error && <div className="card err">Couldn't load the team. {error.message}</div>}
        <section className="card" style={{ padding: '4px 18px' }}>
          {(data?.members ?? []).map((m) => (
            <MemberRow key={m.id + m.access.join()} m={m} onSent={setSent} />
          ))}
          {!data && !error && <div className="sub" style={{ padding: 16 }}>Loading…</div>}
        </section>
        {data && data.log.length > 0 && (
          <section className="card">
            <div className="lbl" style={{ marginBottom: 6 }}>Recent changes</div>
            {data.log.map((l, i) => (
              <div key={i} className="hrow">
                <div>
                  <b style={{ fontWeight: 600 }}>{l.actor}</b> {ACTIONS[l.action]?.(l.target ?? '') ?? l.action}
                </div>
                <div className="sub" style={{ fontSize: 12 }}>{ago(l.createdAt)}</div>
              </div>
            ))}
          </section>
        )}
      </div>
    </>
  )
}
