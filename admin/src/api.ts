import type { Overview, UserDetail, UserFilter, UsersPage } from '../shared/types'

// The browser's offset from UTC in minutes, so "today" and "this week" are the admin's own.
const tz = () => String(-new Date().getTimezoneOffset())

async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const qs = new URLSearchParams({ ...params, tz: tz() })
  const res = await fetch(`/api${path}?${qs}`, { credentials: 'same-origin' })
  if (res.status === 401) {
    // Cloudflare Access sign-in expired: reloading sends the browser through Access again.
    location.reload()
    throw new Error('Signing in again')
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `Error ${res.status}`)
  }
  return res.json() as Promise<T>
}

export const api = {
  overview: () => get<Overview>('/overview'),
  users: (filter: UserFilter, q: string, limit: number, offset: number) =>
    get<UsersPage>('/users', { filter, q, limit: String(limit), offset: String(offset) }),
  user: (id: string) => get<UserDetail>(`/users/${encodeURIComponent(id)}`),
}
