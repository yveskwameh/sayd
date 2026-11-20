import { useEffect, useMemo, useState } from 'react'
import { encode } from 'uqr'
import { api } from '../api'

// Setting up an authenticator app as the second sign-in step (Yves, 21 Nov 2026). Any app that reads a TOTP QR
// code works. On a computer, scan the QR with the phone. On the phone itself, "Open in my authenticator app"
// hands the otpauth:// link straight to the app, or the key can be copied and typed in.

/** The QR drawn as plain SVG rects in the dashboard's ink colour, so it works with the strict CSP and in dark mode. */
function Qr({ text }: { text: string }) {
  const { size, cells } = useMemo(() => {
    const { data, size } = encode(text, { ecc: 'M', border: 2 })
    const cells: [number, number][] = []
    data.forEach((row, y) => row.forEach((on, x) => on && cells.push([x, y])))
    return { size, cells }
  }, [text])
  return (
    <svg className="totp-qr" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="QR code for your authenticator app">
      <rect width={size} height={size} fill="#fff" />
      {cells.map(([x, y]) => (
        <rect key={`${x}.${y}`} x={x} y={y} width={1} height={1} fill="#111" />
      ))}
    </svg>
  )
}

/** Groups the key in fours so it's easy to type into an app. */
const grouped = (secret: string) => secret.match(/.{1,4}/g)?.join(' ') ?? secret

/** Six digits, with a numeric keypad on phones and the code filled from the clipboard or SMS-style suggestions. */
export function CodeField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="field">
      <span className="lbl">6-digit code</span>
      <input
        className="num totp-code"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        placeholder="123 456"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        autoFocus={autoFocus}
        required
      />
    </label>
  )
}

/** The whole setup: QR or link, the key, then the first code. Calls onAdded with backup codes when it was the first method. */
export function AuthAppSetup({ onAdded, onCancel }: { onAdded: (backupCodes?: string[]) => void; onCancel?: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const phone = typeof navigator !== 'undefined' && /iPhone|iPad|Android/.test(navigator.userAgent)

  useEffect(() => {
    api.totpSetup().then(setSetup, (e) => setError(e instanceof Error ? e.message : "Couldn't start. Try again."))
  }, [])

  const copy = async () => {
    if (!setup) return
    try {
      await navigator.clipboard.writeText(setup.secret)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const finish = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await api.totpEnable(code)
      onAdded(r.backupCodes)
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.")
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={finish} className="totp-setup">
      <ol className="totp-steps">
        <li>
          {phone ? (
            <>Open the link below in your authenticator app, or scan the QR code from another device.</>
          ) : (
            <>Scan this QR code with your authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy or any other).</>
          )}
        </li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      {setup ? (
        <>
          <div className="totp-qr-wrap">
            <Qr text={setup.uri} />
          </div>
          {phone && (
            <a className="btn wide totp-open" href={setup.uri}>
              Open in my authenticator app
            </a>
          )}
          <div className="totp-key">
            <span className="sub">Or type this key into the app</span>
            <code className="num">{grouped(setup.secret)}</code>
            <button type="button" className="link" onClick={copy}>
              {copied ? 'Copied' : 'Copy key'}
            </button>
          </div>
        </>
      ) : (
        !error && <div className="totp-qr-wrap totp-loading sub">Getting your code ready…</div>
      )}
      <CodeField value={code} onChange={setCode} />
      {error && <div className="signin-err">{error}</div>}
      <button className="btn pri wide" disabled={busy || !setup || code.length !== 6}>
        {busy ? 'Checking…' : 'Turn on'}
      </button>
      {onCancel && (
        <div className="signin-links" style={{ justifyContent: 'center' }}>
          <button type="button" className="link" onClick={onCancel}>
            Back
          </button>
        </div>
      )}
    </form>
  )
}
