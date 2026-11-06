import type { Overview, UserDetail, UserFilter, UsersPage } from '../shared/types'

// The browser's offset from UTC in minutes, so "today" and "this week" are the admin's own.
const tz = () => String(-new Date().getTimezoneOffset())

export const SIGNED_OUT = 'sayd:signed-out'

async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`/api${path}`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const json = (await res.json().catch(() => ({}))) as T & { message?: string }
  if (!res.ok) throw new Error(json.message ?? `Error ${res.status}`)
  return json
}

async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const qs = new URLSearchParams({ ...params, tz: tz() })
  const res = await fetch(`/api${path}?${qs}`, { credentials: 'same-origin' })
  if (res.status === 401) {
    // Signed out or the session ended: the app shows the sign-in screen.
    window.dispatchEvent(new Event(SIGNED_OUT))
    throw new Error('Signed out')
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `Error ${res.status}`)
  }
  return res.json() as Promise<T>
}

export const api = {
  me: () => get<{ email: string }>('/me'),
  startSignIn: (email: string) => post<{ sent: boolean }>('/auth/start', { email }),
  finishSignIn: (email: string, code: string) => post<{ ok: boolean }>('/auth/verify', { email, code }),
  signOut: () => post<{ ok: boolean }>('/auth/signout'),
  overview: () => get<Overview>('/overview'),
  users: (filter: UserFilter, q: string, limit: number, offset: number) =>
    get<UsersPage>('/users', { filter, q, limit: String(limit), offset: String(offset) }),
  user: (id: string) => get<UserDetail>(`/users/${encodeURIComponent(id)}`),
}
