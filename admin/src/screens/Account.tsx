import { useMe } from '../me'
import { initials } from '../ui/format'
import { PasswordForm } from './Password'
import { AuthAppCard, PasskeysCard } from './Passkey'
import { signOut } from '../shell'
import { SECTION_NAMES } from '../../shared/types'

export function Account() {
  const me = useMe()
  return (
    <>
      <div className="top">
        <h1 className="serif">Account</h1>
      </div>
      <div className="acct">
        <div className="acct-col">
          <section className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className="av" style={{ width: 48, height: 48, fontSize: 16 }}>{initials(me.name, me.email)}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 16 }}>{me.name || me.email.split('@')[0]}</div>
                <div className="sub" style={{ overflowWrap: 'anywhere' }}>{me.email}</div>
              </div>
            </div>
            <div className="kv3" style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)', gridTemplateColumns: '1fr' }}>
              <div>
                <span className="sub">Role</span>
                <b>{me.role === 'owner' ? 'Owner, sees everything and manages the team' : 'Team member'}</b>
              </div>
              <div>
                <span className="sub">Can see</span>
                <div className="access-chips" style={{ marginTop: 6 }}>
                  {me.access.map((s) => (
                    <span key={s} className="pill free">{SECTION_NAMES[s]}</span>
                  ))}
                </div>
              </div>
            </div>
            <button className="btn" style={{ marginTop: 18 }} onClick={signOut}>
              Sign out
            </button>
          </section>
          <AuthAppCard />
          <PasskeysCard />
        </div>
        <section className="card">
          <h2 className="serif ucard-h">{me.role === 'owner' ? 'How you sign in' : 'Change password'}</h2>
          {me.role === 'owner' ? (
            <p className="sub">You sign in with a 6-digit code sent to {me.email}, then your passkey, so there's no password to manage.</p>
          ) : (
            <PasswordForm first={false} onDone={() => {}} />
          )}
        </section>
      </div>
    </>
  )
}
