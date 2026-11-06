import { useState } from 'react'
import { api } from '../api'
import { Logo } from '../ui/logo'

const problem = (p: string) => {
  if (p.length < 10) return 'Use at least 10 characters.'
  if (!/[A-Za-z]/.test(p) || !/[^A-Za-z]/.test(p)) return 'Mix letters with numbers or symbols.'
  return null
}

/** The password form. `first`: right after the temporary password, so no current password is asked. */
export function PasswordForm({ first, onDone }: { first: boolean; onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const p = problem(next)
    if (p) return setError(p)
    if (next !== again) return setError("The two passwords don't match.")
    setBusy(true)
    setError('')
    try {
      await api.changePassword(current, next)
      setDone(true)
      setCurrent('')
      setNext('')
      setAgain('')
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change it. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      {/* Lets password managers save the new password under the right email. */}
      <input type="text" autoComplete="username" hidden readOnly />
      {!first && (
        <label className="field">
          <span className="lbl">Current password</span>
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </label>
      )}
      <label className="field">
        <span className="lbl">New password</span>
        <input type="password" autoComplete="new-password" value={next} onChange={(e) => { setNext(e.target.value); setDone(false) }} autoFocus={first} required />
        <span className="sub" style={{ fontSize: 12 }}>At least 10 characters, with letters and a number or symbol.</span>
      </label>
      <label className="field">
        <span className="lbl">New password again</span>
        <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
      </label>
      {error && <div className="signin-err">{error}</div>}
      {done && !first && <div className="signin-ok">Password changed. Other browsers were signed out.</div>}
      <button className="btn pri wide" disabled={busy}>
        {busy ? 'Saving…' : first ? 'Save and continue' : 'Change password'}
      </button>
    </form>
  )
}

/** Shown after signing in with a temporary password: nothing else opens until a new one is set. */
export function ChoosePassword({ email, onDone, onSignOut }: { email: string; onDone: () => void; onSignOut: () => void }) {
  return (
    <div className="signin">
      <div className="signin-card">
        <div className="brand" style={{ padding: 0, justifyContent: 'center' }}>
          <Logo height={24} />
          <span>Admin</span>
        </div>
        <h1 className="serif">Choose your password</h1>
        <p className="sub signin-lead">
          You signed in as <b style={{ color: 'var(--ink)', fontWeight: 600 }}>{email}</b> with a temporary password. Set your own to continue.
        </p>
        <PasswordForm first onDone={onDone} />
        <div className="signin-links" style={{ justifyContent: 'center' }}>
          <button type="button" className="link" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  )
}
