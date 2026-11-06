import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Logo } from '../ui/logo'

// Team members sign in with email and password (the first time with the temporary password from their
// invitation). Owners use "Email me a code instead", Sayd's own 6-digit sign-in.

type Step = 'password' | 'code-email' | 'code'

const remembered = () => {
  try {
    return localStorage.getItem('admin-email') ?? ''
  } catch {
    return ''
  }
}
const remember = (email: string) => {
  try {
    localStorage.setItem('admin-email', email.trim())
  } catch {
    /* remembered for this visit only */
  }
}

export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const invited = new URLSearchParams(location.search).get('email')
  const welcome = location.pathname === '/welcome'
  const [step, setStep] = useState<Step>('password')
  const [email, setEmail] = useState(invited ?? remembered())
  const [password, setPassword] = useState('')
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

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const signIn = (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.includes('@')) return setError('Enter your email address.')
    if (!password) return setError('Enter your password.')
    run(async () => {
      await api.signInWithPassword(email, password)
      remember(email)
      if (welcome) history.replaceState(null, '', '/')
      onSignedIn()
    })
  }

  const sendCode = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!email.includes('@')) return setError('Enter your email address.')
    run(async () => {
      await api.startCode(email)
      remember(email)
      setStep('code')
      setCode('')
      setWait(45)
      setTimeout(() => codeRef.current?.focus(), 50)
    })
  }

  const verify = (value: string) => {
    if (value.length !== 6) return setError('Enter the 6-digit code.')
    run(async () => {
      await api.finishCode(email, value)
      onSignedIn()
    })
  }

  const emailField = (
    <label className="field">
      <span className="lbl">Email</span>
      <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoFocus={!email} required />
    </label>
  )

  return (
    <div className="signin">
      <div className="signin-card">
        <div className="brand" style={{ padding: 0, justifyContent: 'center' }}>
          <Logo height={24} />
          <span>Admin</span>
        </div>

        {step === 'password' && (
          <form onSubmit={signIn}>
            <h1 className="serif">{welcome ? 'Accept your invitation' : 'Sign in'}</h1>
            <p className="sub signin-lead">
              {welcome ? 'Use the temporary password from your invitation email. Next, you choose your own.' : 'Sign in to the Sayd admin dashboard.'}
            </p>
            {emailField}
            <label className="field">
              <span className="lbl">{welcome ? 'Temporary password' : 'Password'}</span>
              <input
                type="password"
                autoComplete={welcome ? 'one-time-code' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus={!!email}
              />
            </label>
            {error && <div className="signin-err">{error}</div>}
            <button className="btn pri wide" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <div className="signin-links" style={{ justifyContent: 'center' }}>
              <button type="button" className="link" onClick={() => { setStep('code-email'); setError('') }}>
                Owner? Email me a code instead
              </button>
            </div>
            {!welcome && <p className="sub signin-foot">Forgot your password? Ask the owner to send your invitation again.</p>}
          </form>
        )}

        {step === 'code-email' && (
          <form onSubmit={sendCode}>
            <h1 className="serif">Sign in with a code</h1>
            <p className="sub signin-lead">For the owner. We'll email you a 6-digit code.</p>
            {emailField}
            {error && <div className="signin-err">{error}</div>}
            <button className="btn pri wide" disabled={busy}>
              {busy ? 'Sending…' : 'Send code'}
            </button>
            <div className="signin-links" style={{ justifyContent: 'center' }}>
              <button type="button" className="link" onClick={() => { setStep('password'); setError('') }}>
                Sign in with a password
              </button>
            </div>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={(e) => { e.preventDefault(); verify(code) }}>
            <h1 className="serif">Check your email</h1>
            <p className="sub signin-lead">
              If <b style={{ color: 'var(--ink)', fontWeight: 600 }}>{email}</b> is the owner's, a code is on its way. It works for 10 minutes.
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
                  if (v.length === 6) verify(v)
                }}
                placeholder="000000"
              />
            </label>
            {error && <div className="signin-err">{error}</div>}
            <button className="btn pri wide" disabled={busy || code.length !== 6}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <div className="signin-links">
              <button type="button" className="link" onClick={() => { setStep('code-email'); setError('') }}>
                Use another email
              </button>
              <button type="button" className="link" onClick={() => sendCode()} disabled={wait > 0 || busy}>
                {wait > 0 ? `Send again in ${wait}s` : 'Send a new code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
