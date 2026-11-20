import { useEffect, useState } from 'react'
import { Link, Outlet } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { api, SIGNED_OUT } from './api'
import { Icon, type IconName } from './ui/icons'
import { Logo } from './ui/logo'
import { initials, n } from './ui/format'
import { can, useMe } from './me'
import type { Me, Section } from '../shared/types'

type NavItem = { to: string; label: string; icon: IconName; section?: Section; tab?: string; count?: 'users' | 'founders'; owner?: boolean }
const NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: 'home', section: 'overview', tab: 'Overview' },
  { to: '/users', label: 'Users', icon: 'users', section: 'users', tab: 'Users', count: 'users' },
  { to: '/money', label: 'Finance', icon: 'money', section: 'money', tab: 'Finance' },
  { to: '/feedback', label: 'Feedback', icon: 'chat', section: 'users' },
  { to: '/usage', label: 'Usage', icon: 'usage', section: 'usage' },
  { to: '/infrastructure', label: 'Infrastructure', icon: 'infra', section: 'infrastructure', tab: 'Health' },
  { to: '/emails', label: 'Emails', icon: 'mail', section: 'emails', owner: true },
  { to: '/founders', label: 'Founders', icon: 'star', section: 'founders', count: 'founders' },
  { to: '/alerts', label: 'Alerts', icon: 'bell', owner: true },
  { to: '/team', label: 'Team', icon: 'team', owner: true },
]

/** The menu items this person may open. */
export const navFor = (me: Me) => NAV.filter((i) => (i.owner ? me.role === 'owner' : !i.section || can(me, i.section)))

/** Where a person lands: the first section they can see. */
export const homeFor = (me: Me) => navFor(me)[0]?.to ?? '/account'

function useTheme() {
  const read = () => {
    const set = document.documentElement.dataset.theme
    if (set === 'dark' || set === 'light') return set
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  const [theme, setTheme] = useState(read)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => setTheme(read())
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('theme', next)
    } catch {
      /* private mode: the choice lasts for this visit */
    }
    setTheme(next)
  }
  return { theme, toggle }
}

async function signOut() {
  await api.signOut().catch(() => null)
  window.dispatchEvent(new Event(SIGNED_OUT))
}

export function Shell() {
  const me = useMe()
  const { data } = useQuery({ queryKey: ['overview'], queryFn: api.overview, refetchInterval: 60_000, enabled: can(me, 'overview') })
  const { theme, toggle } = useTheme()
  const name = me.name || me.email.split('@')[0]
  const counts = { users: data?.users.total, founders: data?.founders.taken }
  const av = initials(me.name, me.email)
  const nav = navFor(me)
  const tabs = nav.filter((i) => i.tab).slice(0, 4)
  const more = nav.filter((i) => !tabs.includes(i))

  return (
    <>
      <div className="app">
        <div className="sidewrap">
          <aside className="side">
            <div className="brand">
              <Logo />
              <span>Admin</span>
            </div>
            <nav className="nav">
              {nav.map((item) => (
                <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === '/', includeSearch: false }} activeProps={{ className: 'on' }}>
                  <Icon name={item.icon} />
                  {item.label}
                  {item.count && counts[item.count] !== undefined && <span className="n">{n(counts[item.count]!)}</span>}
                </Link>
              ))}
            </nav>
            <div className="me">
              <Link to="/account" className="me-link" title="Account">
                <div className="av">{av}</div>
                <div className="who">
                  <b>{name}</b>
                  <small>{me.role === 'owner' ? 'Owner' : 'Team'}</small>
                </div>
              </Link>
              <button className="theme-btn" onClick={toggle} aria-label={theme === 'dark' ? 'Use light mode' : 'Use dark mode'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
              </button>
              <button className="theme-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
                <Icon name="logout" size={16} />
              </button>
            </div>
          </aside>
        </div>
        <main className="main">
          <div className="mtop">
            <div className="brand" style={{ padding: 0 }}>
              <Logo height={20} />
              <span>Admin</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button className="theme-btn" onClick={toggle} aria-label={theme === 'dark' ? 'Use light mode' : 'Use dark mode'}>
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
              </button>
              <Link to="/account" className="av" aria-label="Account">
                {av}
              </Link>
            </div>
          </div>
          <Outlet />
        </main>
      </div>
      <nav className="tabs">
        {tabs.map((item) => (
          <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === '/', includeSearch: false }} activeProps={{ className: 'on' }}>
            <Icon name={item.icon} />
            {item.tab}
          </Link>
        ))}
        {more.length === 0 && (
          <Link to="/account" activeProps={{ className: 'on' }}>
            <Icon name="user" />
            Account
          </Link>
        )}
        {more.length > 0 && (
          <Link to="/more" activeProps={{ className: 'on' }}>
            <Icon name="more" />
            More
          </Link>
        )}
      </nav>
    </>
  )
}

export function More() {
  const me = useMe()
  const nav = navFor(me)
  const tabs = nav.filter((i) => i.tab).slice(0, 4)
  return (
    <>
      <div className="top">
        <h1 className="serif">More</h1>
      </div>
      <div className="card" style={{ padding: '4px 16px' }}>
        {nav.filter((i) => !tabs.includes(i)).map((item) => (
          <Link key={item.to} to={item.to} className="mrow">
            <Icon name={item.icon} size={18} />
            <span style={{ fontWeight: 500 }}>{item.label}</span>
          </Link>
        ))}
        <Link to="/account" className="mrow">
          <Icon name="user" size={18} />
          <span style={{ fontWeight: 500 }}>Account</span>
        </Link>
        <button className="mrow" onClick={signOut}>
          <Icon name="logout" size={18} />
          <span style={{ fontWeight: 500 }}>Sign out</span>
        </button>
      </div>
    </>
  )
}

/** Shown when someone opens a section they weren't given. */
export function NoAccess() {
  const me = useMe()
  return (
    <>
      <div className="top">
        <h1 className="serif">Not available</h1>
      </div>
      <div className="card" style={{ maxWidth: 560 }}>
        <p className="sub">You don't have access to this section. Ask the owner if you need it.</p>
        <Link to={homeFor(me)} className="btn" style={{ marginTop: 14 }}>
          Go to your dashboard
        </Link>
      </div>
    </>
  )
}

/** Wraps a screen: shows it only to people given its section. */
export function Guard({ section, owner, children }: { section?: Section; owner?: boolean; children: React.ReactNode }) {
  const me = useMe()
  const ok = owner ? me.role === 'owner' : !section || can(me, section)
  return ok ? <>{children}</> : <NoAccess />
}

export { signOut }

export function Soon({ title, what }: { title: string; what: string }) {
  return (
    <>
      <div className="top">
        <h1 className="serif">{title}</h1>
      </div>
      <div className="card" style={{ maxWidth: 560 }}>
        <div style={{ fontWeight: 600 }}>Coming next</div>
        <p className="sub" style={{ marginTop: 6 }}>
          {what}
        </p>
      </div>
    </>
  )
}

/** Revenue, Costs and profit, Pricing and Codes: the tabs of Finance. */
export function FinanceTabs() {
  return (
    <div className="chips fin-tabs" role="tablist" aria-label="Finance">
      <Link to="/money" activeOptions={{ exact: true, includeSearch: false }} className="chip" activeProps={{ className: 'chip on' }}>Revenue</Link>
      <Link to="/money/costs" activeOptions={{ includeSearch: false }} className="chip" activeProps={{ className: 'chip on' }}>Costs and profit</Link>
      <Link to="/money/pricing" className="chip" activeProps={{ className: 'chip on' }}>Pricing</Link>
      <Link to="/money/codes" className="chip" activeProps={{ className: 'chip on' }}>Codes</Link>
    </div>
  )
}
