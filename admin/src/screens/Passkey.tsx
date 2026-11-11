import { useEffect, useState } from 'react'
import { startAuthentication, startRegistration } from '@simplewebauthn/browser'
import { api } from '../api'
import { Logo } from '../ui/logo'
import type { Me, PasskeyList } from '../../shared/types'
import { ago, dayYear } from '../ui/format'

// The second sign-in step (security plan item 25, 11 Nov 2026). After the email code or password:
// - 'needed': confirm with a passkey (Touch ID, Face ID, a phone or a security key), or a backup code.
// - 'setup': no passkey yet, so add one, then save the 10 backup codes shown once.

/** A readable message for a passkey that didn't go through. */
export function passkeyError(err: unknown) {
  const name = err instanceof Error ? err.name : ''
  if (name === 'NotAllowedError' || name === 'AbortError') return 'The passkey was cancelled or timed out. Try again.'
  if (name === 'InvalidStateError') return 'This device already has a passkey for the dashboard.'
  if (name === 'NotSupportedError' || name === 'SecurityError') return "This browser can't use passkeys here. Try Safari or Chrome."
  return err instanceof Error && err.message ? err.message : "That didn't work. Try again."
}

/** Adds a passkey on this device. Returns the backup codes when it was the person's first passkey. */
export async function addPasskey(name?: string) {
  const options = await api.passkeyRegisterOptions()
  const response = await startRegistration({ optionsJSON: options })
  return api.passkeyRegisterVerify(response, name)
}

/** The 10 backup codes, shown once, with Copy and Save as a file. */
export function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false)
  const text = `Sayd Admin backup codes (each works once)\n\n${codes.join('\n')}\n`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  const save = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    a.download = 'sayd-admin-backup-codes.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <div className="backup">
      <ol className="backup-codes num">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
      <div className="backup-actions">
        <button type="button" className="btn" onClick={copy}>
          {copied ? 'Copied' : 'Copy codes'}
        </button>
        <button type="button" className="btn" onClick={save}>
          Save as a file
        </button>
      </div>
    </div>
  )
}

export function PasskeyGate({ me, onDone, onSignOut }: { me: Me; onDone: () => void; onSignOut: () => void }) {
  const [mode, setMode] = useState<'main' | 'backup'>('main')
  const [codes, setCodes] = useState<string[] | null>(null)
  const [saved, setSaved] = useState(false)
  const [backup, setBackup] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const setup = me.passkey === 'setup'

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(passkeyError(err))
    } finally {
      setBusy(false)
    }
  }

  const add = () =>
    run(async () => {
      const r = await addPasskey()
      if (r.backupCodes) setCodes(r.backupCodes)
      else onDone()
    })

  const confirm = () =>
    run(async () => {
      const options = await api.passkeyLoginOptions()
      const response = await startAuthentication({ optionsJSON: options })
      await api.passkeyLoginVerify(response)
      onDone()
    })

  const useCode = (e: React.FormEvent) => {
    e.preventDefault()
    run(async () => {
      await api.useBackupCode(backup)
      onDone()
    })
  }

  const head = (
    <div className="brand" style={{ padding: 0, justifyContent: 'center' }}>
      <Logo height={24} />
      <span>Admin</span>
    </div>
  )
  const foot = (
    <div className="signin-links" style={{ justifyContent: 'center' }}>
      <button type="button" className="link" onClick={onSignOut}>
        Sign out
      </button>
    </div>
  )

  if (codes) {
    return (
      <div className="signin">
        <div className="signin-card">
          {head}
          <h1 className="serif">Save your backup codes</h1>
          <p className="sub signin-lead">If you lose this device, each code signs you in once instead of the passkey. They won't be shown again.</p>
          <BackupCodes codes={codes} />
          <label className="check">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            <span>I saved these codes somewhere safe</span>
          </label>
          <button className="btn pri wide" disabled={!saved} onClick={onDone}>
            Continue
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="signin">
      <div className="signin-card">
        {head}
        {setup ? (
          <>
            <h1 className="serif">Add a passkey</h1>
            <p className="sub signin-lead">
              The dashboard now asks for a passkey after your {me.role === 'owner' ? 'email code' : 'password'}, so nobody else can get in with just that. Use Touch ID, Face ID, your phone or a security key.
            </p>
            {error && <div className="signin-err">{error}</div>}
            <button className="btn pri wide" disabled={busy} onClick={add} autoFocus>
              {busy ? 'Waiting for your passkey…' : 'Add a passkey'}
            </button>
          </>
        ) : mode === 'main' ? (
          <>
            <h1 className="serif">Confirm it's you</h1>
            <p className="sub signin-lead">
              Signed in as <b style={{ color: 'var(--ink)', fontWeight: 600 }}>{me.email}</b>. Use your passkey to finish.
            </p>
            {error && <div className="signin-err">{error}</div>}
            <button className="btn pri wide" disabled={busy} onClick={confirm} autoFocus>
              {busy ? 'Waiting for your passkey…' : 'Use my passkey'}
            </button>
            <div className="signin-links" style={{ justifyContent: 'center' }}>
              <button type="button" className="link" onClick={() => { setMode('backup'); setError('') }}>
                Use a backup code instead
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={useCode}>
            <h1 className="serif">Use a backup code</h1>
            <p className="sub signin-lead">Enter one of the codes you saved when you added your passkey. Each works once.</p>
            <label className="field">
              <span className="lbl">Backup code</span>
              <input
                className="num"
                value={backup}
                onChange={(e) => setBackup(e.target.value)}
                placeholder="XXXX-XXXX-XXXX"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                autoFocus
                required
              />
            </label>
            {error && <div className="signin-err">{error}</div>}
            <button className="btn pri wide" disabled={busy || backup.replace(/[^a-z0-9]/gi, '').length < 12}>
              {busy ? 'Checking…' : 'Continue'}
            </button>
            <div className="signin-links" style={{ justifyContent: 'center' }}>
              <button type="button" className="link" onClick={() => { setMode('main'); setError('') }}>
                Use my passkey instead
              </button>
            </div>
          </form>
        )}
        {foot}
      </div>
    </div>
  )
}

/** Account: your passkeys and backup codes. */
export function PasskeysCard() {
  const [data, setData] = useState<PasskeyList | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmNew, setConfirmNew] = useState(false)
  const load = () => api.passkeys().then(setData, (e) => setError(passkeyError(e)))
  useEffect(() => {
    load()
  }, [])

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await work()
      await load()
    } catch (err) {
      setError(passkeyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card">
      <h2 className="serif ucard-h">Passkeys</h2>
      <p className="sub">Every new sign-in to the dashboard is confirmed with one of these.</p>
      {data && (
        <ul className="pk-list">
          {data.passkeys.map((p) => (
            <li key={p.id}>
              <div style={{ minWidth: 0 }}>
                <b>{p.name}</b>
                <span className="sub">
                  Added {dayYear(p.createdAt)}
                  {p.lastUsedAt ? `, last used ${ago(p.lastUsedAt)}` : ', not used yet'}
                </span>
              </div>
              <button
                className="btn dng"
                disabled={busy || data.passkeys.length <= 1}
                title={data.passkeys.length <= 1 ? 'Add another passkey before removing this one' : undefined}
                onClick={() => run(async () => void (await api.removePasskey(p.id)))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="btn" disabled={busy} onClick={() => run(async () => void (await addPasskey()))}>
        {busy ? 'Waiting…' : 'Add another passkey'}
      </button>
      <div className="pk-backup">
        <span className="sub">
          Backup codes: <b style={{ color: 'var(--ink)' }}>{data ? `${data.backupLeft} of 10 left` : '…'}</b>
        </span>
        {confirmNew ? (
          <span className="pk-confirm">
            <span className="sub">The old codes stop working.</span>
            <button className="btn pri" disabled={busy} onClick={() => run(async () => { setCodes((await api.renewBackupCodes()).backupCodes); setConfirmNew(false) })}>
              Make new codes
            </button>
            <button className="btn" onClick={() => setConfirmNew(false)}>Cancel</button>
          </span>
        ) : (
          <button className="btn" disabled={busy} onClick={() => { setConfirmNew(true); setCodes(null) }}>
            New backup codes
          </button>
        )}
      </div>
      {codes && (
        <>
          <p className="sub" style={{ marginTop: 14 }}>Save these now. They won't be shown again.</p>
          <BackupCodes codes={codes} />
        </>
      )}
      {error && <div className="signin-err" style={{ marginTop: 12 }}>{error}</div>}
    </section>
  )
}
