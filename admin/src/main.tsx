import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { More, Shell, Soon } from './shell'
import { Overview } from './screens/Overview'
import { Users, type UsersSearch } from './screens/Users'
import { UserPage } from './screens/User'
import type { UserFilter } from '../shared/types'
import { SignIn } from './screens/SignIn'
import { api, SIGNED_OUT } from './api'
import './styles.css'

const FILTERS: UserFilter[] = ['all', 'free', 'pro', 'founder', 'limit', 'week']

const root = createRootRoute({ component: Shell })
const routes = [
  createRoute({ getParentRoute: () => root, path: '/', component: Overview }),
  createRoute({
    getParentRoute: () => root,
    path: '/users',
    component: Users,
    validateSearch: (s: Record<string, unknown>): UsersSearch => ({
      f: FILTERS.includes(s.f as UserFilter) && s.f !== 'all' ? (s.f as UserFilter) : undefined,
      q: typeof s.q === 'string' && s.q ? s.q : undefined,
      p: Number.isInteger(Number(s.p)) && Number(s.p) > 1 ? Number(s.p) : undefined,
    }),
  }),
  createRoute({ getParentRoute: () => root, path: '/users/$id', component: UserPage }),
  createRoute({ getParentRoute: () => root, path: '/more', component: More }),
  ...(
    [
      ['/money', 'Money', 'MRR over time, plans, renewals, refunds and Polar payouts.'],
      ['/usage', 'Usage', 'Cloud words, dictations and styles across everyone.'],
      ['/infrastructure', 'Infrastructure', 'Each service with errors and speed over the last day, plus Groq’s daily limits.'],
      ['/emails', 'Emails', 'Every email Sayd sent, delivered or bounced, from Resend.'],
      ['/founders', 'Founders', 'The founding members by seat number, with what they paid.'],
    ] as const
  ).map(([path, title, what]) => createRoute({ getParentRoute: () => root, path, component: () => <Soon title={title} what={what} /> })),
]

const router = createRouter({ routeTree: root.addChildren(routes), defaultPreload: 'intent' })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true } } })

// Shows the sign-in screen until the session is checked, and again whenever the API says signed out.
function Gate() {
  const [state, setState] = useState<'checking' | 'in' | 'out'>('checking')
  useEffect(() => {
    api.me().then(() => setState('in'), () => setState('out'))
    const out = () => {
      queryClient.clear()
      setState('out')
    }
    addEventListener(SIGNED_OUT, out)
    return () => removeEventListener(SIGNED_OUT, out)
  }, [])
  if (state === 'checking') return <div className="signin" aria-busy />
  if (state === 'out') return <SignIn onSignedIn={() => setState('in')} />
  return <RouterProvider router={router} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Gate />
    </QueryClientProvider>
  </StrictMode>,
)
