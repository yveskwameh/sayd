import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRootRoute, createRoute, createRouter, Navigate, RouterProvider } from '@tanstack/react-router'
import { useMe } from './me'
import { Guard, homeFor, More, Shell, Soon } from './shell'
import { Overview } from './screens/Overview'
import { Users, type UsersSearch } from './screens/Users'
import { UserPage } from './screens/User'
import type { Me, Section, UserFilter } from '../shared/types'
import { SignIn } from './screens/SignIn'
import { ChoosePassword } from './screens/Password'
import { Account } from './screens/Account'
import { TeamPage } from './screens/Team'
import { api, MUST_CHANGE_PASSWORD, SIGNED_OUT } from './api'
import { MeContext } from './me'
import './styles.css'

const FILTERS: UserFilter[] = ['all', 'free', 'pro', 'founder', 'limit', 'week']

const root = createRootRoute({ component: Shell })
const routes = [
  createRoute({ getParentRoute: () => root, path: '/', component: Home }),
  createRoute({ getParentRoute: () => root, path: '/welcome', component: () => <Navigate to="/" replace /> }),
  createRoute({
    getParentRoute: () => root,
    path: '/users',
    component: () => <Guard section="users"><Users /></Guard>,
    validateSearch: (s: Record<string, unknown>): UsersSearch => ({
      f: FILTERS.includes(s.f as UserFilter) && s.f !== 'all' ? (s.f as UserFilter) : undefined,
      q: typeof s.q === 'string' && s.q ? s.q : undefined,
      p: Number.isInteger(Number(s.p)) && Number(s.p) > 1 ? Number(s.p) : undefined,
    }),
  }),
  createRoute({ getParentRoute: () => root, path: '/users/$id', component: () => <Guard section="users"><UserPage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/more', component: More }),
  createRoute({ getParentRoute: () => root, path: '/account', component: Account }),
  createRoute({ getParentRoute: () => root, path: '/team', component: () => <Guard owner><TeamPage /></Guard> }),
  ...(
    [
      ['/money', 'money', 'Money', 'MRR over time, plans, renewals, refunds and Polar payouts.'],
      ['/usage', 'usage', 'Usage', 'Cloud words, dictations and styles across everyone.'],
      ['/infrastructure', 'infrastructure', 'Infrastructure', 'Each service with errors and speed over the last day, plus Groq’s daily limits.'],
      ['/emails', 'emails', 'Emails', 'Every email Sayd sent, delivered or bounced, from Resend.'],
      ['/founders', 'founders', 'Founders', 'The founding members by seat number, with what they paid.'],
    ] as const
  ).map(([path, section, title, what]) =>
    createRoute({ getParentRoute: () => root, path, component: () => <Guard section={section as Section}><Soon title={title} what={what} /></Guard> }),
  ),
]

// "/" is the Overview for people who can see it, otherwise their first section.
function Home() {
  const me = useMe()
  if (me.access.includes('overview')) return <Overview />
  return <Navigate to={homeFor(me)} replace />
}

const router = createRouter({ routeTree: root.addChildren(routes), defaultPreload: 'intent' })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true } } })

// Shows the sign-in screen until the session is checked, and again whenever the API says signed out.
// A member with a temporary password sees only "Choose your password" until they set one.
function Gate() {
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const load = () => api.me().then(setMe, () => setMe(null))
  useEffect(() => {
    load()
    const out = () => {
      queryClient.clear()
      setMe(null)
    }
    const change = () => setMe((m) => (m ? { ...m, mustChangePassword: true } : m))
    addEventListener(SIGNED_OUT, out)
    addEventListener(MUST_CHANGE_PASSWORD, change)
    return () => {
      removeEventListener(SIGNED_OUT, out)
      removeEventListener(MUST_CHANGE_PASSWORD, change)
    }
  }, [])
  const signOut = () => api.signOut().finally(() => setMe(null))
  if (me === undefined) return <div className="signin" aria-busy />
  if (me === null) return <SignIn onSignedIn={load} />
  if (me.mustChangePassword) return <ChoosePassword email={me.email} onDone={load} onSignOut={signOut} />
  return (
    <MeContext.Provider value={me}>
      <RouterProvider router={router} />
    </MeContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Gate />
    </QueryClientProvider>
  </StrictMode>,
)
