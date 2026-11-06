import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Logo } from '../ui/logo'

// Sign in with a 6-digit code emailed by Sayd. Only Sayd's admin emails get a code.
export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('admin-email') ?? ''
    } catch {
      return ''
    }
  })
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const codeRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!email.includes('@')) return setError('Enter your email address.')
    setBusy(true)
    setError('')
    try {
      await api.startSignIn(email)
      try {
        localStorage.setItem('admin-email', email.trim())
      } catch {
        /* remembered for this visit only */
      }
      setStep('code')
      setCode('')
      setWait(45)
      setTimeout(() => codeRef.current?.focus(), 50)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send a code.")
    } finally {
      setBusy(false)
    }
  }

  const verify = async (e?: React.FormEvent, value = code) => {
    e?.preventDefault()
    if (value.length !== 6) return setError('Enter the 6-digit code.')
    setBusy(true)
    setError('')
    try {
      await api.finishSignIn(email, value)
      onSignedIn()
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code isn't right.")
      setBusy(false)
    }
  }

  return (
    <div className="signin">
      <div className="signin-card">
        <div className="brand" style={{ padding: 0, justifyContent: 'center' }}>
          <Logo height={24} />
          <span>Admin</span>
        </div>
        {step === 'email' ? (
          <form onSubmit={send}>
            <h1 className="serif">Sign in</h1>
            <p className="sub signin-lead">We'll email you a 6-digit code.</p>
            <label className="field">
              <span className="lbl">Email</span>
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoFocus required />
            </label>
            {error && <div className="signin-err">{error}</div>}
            <button className="btn pri wide" disabled={busy}>
              {busy ? 'Sending…' : 'Send code'}
            </button>
          </form>
        ) : (
          <form onSubmit={verify}>
            <h1 className="serif">Check your email</h1>
            <p className="sub signin-lead">
              If <b style={{ color: 'var(--ink)', fontWeight: 600 }}>{email}</b> is an admin, a code is on its way. It works for 10 minutes.
            </p>
            <label className="field">
              <span className="lbl">Code</span>
              <input
                ref={codeRef}
                className="code-input num"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 6)
                  setCode(v)
                  if (v.length === 6) verify(undefined, v)
                }}
                placeholder="000000"
              />
            </label>
            {error && <div className="signin-err">{error}</div>}
            <button className="btn pri wide" disabled={busy || code.length !== 6}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <div className="signin-links">
              <button type="button" className="link" onClick={() => { setStep('email'); setError('') }}>
                Use another email
              </button>
              <button type="button" className="link" onClick={() => send()} disabled={wait > 0 || busy}>
                {wait > 0 ? `Send again in ${wait}s` : 'Send a new code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
