import { useEffect, useState } from 'react'
import { Link, Outlet } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { api, SIGNED_OUT } from './api'
import { Icon, type IconName } from './ui/icons'
import { Logo } from './ui/logo'
import { initials, n } from './ui/format'

type NavItem = { to: string; label: string; icon: IconName; tab?: string; count?: 'users' | 'founders' }
const NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: 'home', tab: 'Overview' },
  { to: '/users', label: 'Users', icon: 'users', tab: 'Users', count: 'users' },
  { to: '/money', label: 'Money', icon: 'money', tab: 'Money' },
  { to: '/usage', label: 'Usage', icon: 'usage' },
  { to: '/infrastructure', label: 'Infrastructure', icon: 'infra', tab: 'Health' },
  { to: '/emails', label: 'Emails', icon: 'mail' },
  { to: '/founders', label: 'Founders', icon: 'star', count: 'founders' },
]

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
  const { data } = useQuery({ queryKey: ['overview'], queryFn: api.overview, refetchInterval: 60_000 })
  const { theme, toggle } = useTheme()
  const name = data?.admin.name ?? ''
  const counts = { users: data?.users.total, founders: data?.founders.taken }
  const av = data ? initials(name, data.admin.email) : ''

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
              {NAV.map((item) => (
                <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === '/', includeSearch: false }} activeProps={{ className: 'on' }}>
                  <Icon name={item.icon} />
                  {item.label}
                  {item.count && counts[item.count] !== undefined && <span className="n">{n(counts[item.count]!)}</span>}
                </Link>
              ))}
            </nav>
            <div className="me">
              <div className="av">{av}</div>
              <div className="who">
                <b>{name || ' '}</b>
                <small>Admin</small>
              </div>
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
              <div className="av">{av}</div>
            </div>
          </div>
          <Outlet />
        </main>
      </div>
      <nav className="tabs">
        {NAV.filter((i) => i.tab).map((item) => (
          <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === '/', includeSearch: false }} activeProps={{ className: 'on' }}>
            <Icon name={item.icon} />
            {item.tab}
          </Link>
        ))}
        <Link to="/more" activeProps={{ className: 'on' }}>
          <Icon name="more" />
          More
        </Link>
      </nav>
    </>
  )
}

export function More() {
  return (
    <>
      <div className="top">
        <h1 className="serif">More</h1>
      </div>
      <div className="card" style={{ padding: '4px 16px' }}>
        {NAV.filter((i) => !i.tab).map((item) => (
          <Link key={item.to} to={item.to} className="mrow">
            <Icon name={item.icon} size={18} />
            <span style={{ fontWeight: 500 }}>{item.label}</span>
          </Link>
        ))}
        <button className="mrow" onClick={signOut}>
          <Icon name="logout" size={18} />
          <span style={{ fontWeight: 500 }}>Sign out</span>
        </button>
      </div>
    </>
  )
}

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
