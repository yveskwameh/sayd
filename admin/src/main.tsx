import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRootRoute, createRoute, createRouter, Navigate, RouterProvider } from '@tanstack/react-router'
import { useMe } from './me'
import { Guard, homeFor, More, Shell } from './shell'
import { MoneyPage } from './screens/Money'
import { PricingPage } from './screens/Pricing'
import { CodesPage } from './screens/Codes'
import { CostsPage, type CostsSearch } from './screens/Costs'
import { UsagePage } from './screens/Usage'
import { InfrastructurePage } from './screens/Infrastructure'
import { EmailsPage } from './screens/Emails'
import { FoundersPage } from './screens/Founders'
import { Overview } from './screens/Overview'
import { Users, type UsersSearch } from './screens/Users'
import { FeedbackPage } from './screens/Feedback'
import { UserPage } from './screens/User'
import type { Me, UserFilter } from '../shared/types'
import { SignIn } from './screens/SignIn'
import { ChoosePassword } from './screens/Password'
import { Account } from './screens/Account'
import { TeamPage } from './screens/Team'
import { AlertsPage } from './screens/Alerts'
import { api, MUST_CHANGE_PASSWORD, PASSKEY_NEEDED, SIGNED_OUT } from './api'
import { PasskeyGate } from './screens/Passkey'
import { MeContext } from './me'
import './styles.css'

const FILTERS: UserFilter[] = ['all', 'free', 'pro', 'founder', 'limit', 'week', 'test', 'deleted']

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
  createRoute({ getParentRoute: () => root, path: '/feedback', component: () => <Guard section="users"><FeedbackPage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/more', component: More }),
  createRoute({ getParentRoute: () => root, path: '/account', component: Account }),
  createRoute({ getParentRoute: () => root, path: '/team', component: () => <Guard owner><TeamPage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/alerts', component: () => <Guard owner><AlertsPage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/money', component: () => <Guard section="money"><MoneyPage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/money/pricing', component: () => <Guard section="money"><PricingPage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/pricing', component: () => <Navigate to="/money/pricing" replace /> }),
  createRoute({
    getParentRoute: () => root,
    path: '/money/codes',
    component: () => <Guard section="money"><CodesPage /></Guard>,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/money/costs',
    component: () => <Guard section="money"><CostsPage /></Guard>,
    validateSearch: (s: Record<string, unknown>): CostsSearch => ({
      plan: ['free', 'pro', 'founder', 'test'].includes(s.plan as string) ? (s.plan as CostsSearch['plan']) : undefined,
      sort: s.sort === 'profit' ? 'profit' : undefined,
      p: Number.isInteger(Number(s.p)) && Number(s.p) > 1 ? Number(s.p) : undefined,
    }),
  }),
  createRoute({ getParentRoute: () => root, path: '/usage', component: () => <Guard section="usage"><UsagePage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/infrastructure', component: () => <Guard section="infrastructure"><InfrastructurePage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/emails', component: () => <Guard section="emails"><EmailsPage /></Guard> }),
  createRoute({ getParentRoute: () => root, path: '/founders', component: () => <Guard section="founders"><FoundersPage /></Guard> }),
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
    // The server says this sign-in still needs its passkey: ask again what step it's on.
    const passkey = () => load()
    addEventListener(SIGNED_OUT, out)
    addEventListener(MUST_CHANGE_PASSWORD, change)
    addEventListener(PASSKEY_NEEDED, passkey)
    return () => {
      removeEventListener(SIGNED_OUT, out)
      removeEventListener(MUST_CHANGE_PASSWORD, change)
      removeEventListener(PASSKEY_NEEDED, passkey)
    }
  }, [])
  const signOut = () => api.signOut().finally(() => setMe(null))
  if (me === undefined) return <div className="signin" aria-busy />
  if (me === null) return <SignIn onSignedIn={load} />
  if (me.mustChangePassword) return <ChoosePassword email={me.email} onDone={load} onSignOut={signOut} />
  if (me.passkey && me.passkey !== 'ok') return <PasskeyGate me={me} onDone={load} onSignOut={signOut} />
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
