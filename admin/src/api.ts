import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON, AuthenticationResponseJSON } from '@simplewebauthn/browser'
import type { PasskeyList, FounderCheck, Finance, PeopleSort, Plan, ServiceCost, Pricing, PlacesChangeResult, PriceChangeResult, PriceKey, Emails, Founders, Infrastructure, Money, Usage, InviteResult, Me, Member, Overview, Section, Team, UserDetail, UserFilter, UsersPage, UserActionRequest, UserOrders, FeedbackPage, FeedbackRange, Alerts, AlertKind, Codes, CodeRow, NewCode, ProCodeRow, NewProCode } from '../shared/types'

// The browser's offset from UTC in minutes, so "today" and "this week" are the admin's own.
const tz = () => String(-new Date().getTimezoneOffset())

export const SIGNED_OUT = 'sayd:signed-out'
export const MUST_CHANGE_PASSWORD = 'sayd:change-password'
export const PASSKEY_NEEDED = 'sayd:passkey-needed'

async function send<T>(method: string, path: string, body?: unknown, params: Record<string, string> = {}): Promise<T> {
  const qs = method === 'GET' ? `?${new URLSearchParams({ ...params, tz: tz() })}` : ''
  const res = await fetch(`/api${path}${qs}`, {
    method,
    credentials: 'same-origin',
    // Every change is sent as JSON, even with nothing in it: the server refuses anything else (jsonOnly).
    headers: method === 'GET' ? undefined : { 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  })
  const json = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string }
  if (res.status === 401 && !path.startsWith('/auth/')) {
    // Signed out or the session ended: the app shows the sign-in screen.
    window.dispatchEvent(new Event(SIGNED_OUT))
    throw new Error('Signed out')
  }
  if (res.status === 403 && json.error === 'change_password') {
    window.dispatchEvent(new Event(MUST_CHANGE_PASSWORD))
    throw new Error(json.message ?? 'Choose your own password first.')
  }
  if (res.status === 403 && (json.error === 'passkey_needed' || json.error === 'passkey_setup') && !path.startsWith('/auth/')) {
    // This sign-in isn't confirmed with a passkey yet: the app shows that step.
    window.dispatchEvent(new Event(PASSKEY_NEEDED))
    throw new Error(json.message ?? 'Confirm with your passkey first.')
  }
  if (!res.ok) throw new Error(json.message ?? json.error ?? `Error ${res.status}`)
  return json
}

const get = <T,>(path: string, params?: Record<string, string>) => send<T>('GET', path, undefined, params)

export const api = {
  me: () => get<Me>('/me'),
  startCode: (email: string) => send<{ sent: boolean }>('POST', '/auth/code/start', { email }),
  finishCode: (email: string, code: string) => send<{ ok: boolean }>('POST', '/auth/code/verify', { email, code }),
  signInWithPassword: (email: string, password: string) => send<{ ok: boolean; mustChangePassword: boolean }>('POST', '/auth/password', { email, password }),
  changePassword: (current: string, next: string) => send<{ ok: boolean }>('POST', '/auth/password/change', { current, next }),
  signOut: () => send<{ ok: boolean }>('POST', '/auth/signout', {}),
  passkeyRegisterOptions: () => send<PublicKeyCredentialCreationOptionsJSON>('POST', '/auth/passkey/register/options', {}),
  passkeyRegisterVerify: (response: RegistrationResponseJSON, name?: string) => send<{ ok: boolean; backupCodes?: string[] }>('POST', '/auth/passkey/register/verify', { response, name }),
  passkeyLoginOptions: () => send<PublicKeyCredentialRequestOptionsJSON>('POST', '/auth/passkey/login/options', {}),
  passkeyLoginVerify: (response: AuthenticationResponseJSON) => send<{ ok: boolean }>('POST', '/auth/passkey/login/verify', { response }),
  useBackupCode: (code: string) => send<{ ok: boolean; backupLeft: number }>('POST', '/auth/backup-code', { code }),
  passkeys: () => get<PasskeyList>('/account/passkeys'),
  totpSetup: () => send<{ secret: string; uri: string }>('POST', '/auth/totp/setup', {}),
  totpEnable: (code: string) => send<{ ok: boolean; backupCodes?: string[] }>('POST', '/auth/totp/enable', { code }),
  totpVerify: (code: string) => send<{ ok: boolean }>('POST', '/auth/totp/verify', { code }),
  removeTotp: () => send<{ ok: boolean }>('DELETE', '/account/totp', {}),
  removePasskey: (id: string) => send<{ ok: boolean }>('DELETE', `/account/passkeys/${encodeURIComponent(id)}`, {}),
  renewBackupCodes: () => send<{ backupCodes: string[] }>('POST', '/account/backup-codes', {}),
  resetMemberPasskeys: (id: string) => send<{ ok: boolean }>('POST', `/team/${encodeURIComponent(id)}/passkeys/reset`, {}),

  overview: () => get<Overview>('/overview'),
  users: (filter: UserFilter, q: string, limit: number, offset: number) =>
    get<UsersPage>('/users', { filter, q, limit: String(limit), offset: String(offset) }),
  user: (id: string) => get<UserDetail>(`/users/${encodeURIComponent(id)}`),
  setTestAccount: (id: string, on: boolean) => send<{ ok: boolean }>('POST', `/users/${encodeURIComponent(id)}/test`, { on }),
  userAction: (id: string, a: UserActionRequest) => send<{ ok: boolean }>('POST', `/users/${encodeURIComponent(id)}/action`, a),
  userOrders: (id: string) => get<UserOrders>(`/users/${encodeURIComponent(id)}/orders`),
  saveNote: (id: string, body: string) => send<{ ok: boolean }>('PUT', `/users/${encodeURIComponent(id)}/note`, { body }),
  feedback: (range: FeedbackRange, platform: string, status: string, limit: number, offset: number) =>
    get<FeedbackPage>('/feedback', { range, platform, status, limit: String(limit), offset: String(offset) }),
  feedbackDone: (id: string, done: boolean) => send<{ ok: boolean }>('POST', `/feedback/${encodeURIComponent(id)}/done`, { done }),

  alerts: () => get<Alerts>('/alerts'),
  setAlert: (kind: AlertKind, on: boolean) => send<{ ok: boolean }>('POST', '/alerts/settings', { kind, on }),
  setDigestHour: (digestHourUtc: number) => send<{ ok: boolean }>('POST', '/alerts/settings', { digestHourUtc }),
  addDevice: (sub: PushSubscriptionJSON, label: string) => send<{ ok: boolean }>('POST', '/alerts/devices', { ...sub, label }),
  removeDevice: (endpoint: string) => send<{ ok: boolean }>('DELETE', '/alerts/devices', { endpoint }),
  testAlert: (what: 'push' | 'alert' | 'digest') => send<{ sent: number }>('POST', '/alerts/test', { what }),

  pricing: () => get<Pricing>('/pricing'),
  codes: () => get<Codes>('/codes'),
  addCode: (c: NewCode) => send<CodeRow>('POST', '/codes', c),
  endCode: (id: string) => send<{ ok: true }>('POST', `/codes/${id}/off`),
  addProCode: (c: NewProCode) => send<ProCodeRow>('POST', '/pro-codes', c),
  endProCode: (id: string) => send<{ ok: true }>('POST', `/pro-codes/${id}/off`),
  checkFounders: () => send<FounderCheck>('POST', '/founders/check'),
  finance: (q: { plan?: Plan | 'test'; sort?: PeopleSort; limit: number; offset: number }) =>
    get<Finance>('/finance', { ...(q.plan ? { plan: q.plan } : {}), ...(q.sort ? { sort: q.sort } : {}), limit: String(q.limit), offset: String(q.offset) }),
  addService: (s: Omit<ServiceCost, 'id'>) => send<{ ok: boolean }>('POST', '/finance/services', s),
  updateService: (id: number, s: Omit<ServiceCost, 'id'>) => send<{ ok: boolean }>('PATCH', `/finance/services/${id}`, s),
  removeService: (id: number) => send<{ ok: boolean }>('DELETE', `/finance/services/${id}`),
  saveSetting: (key: 'groq_plan' | 'web_deploy_hook' | 'ai_budget_cents' | 'ai_budget_basis', value: string) => send<{ ok: boolean }>('POST', '/finance/settings', { key, value }),
  setPrice: (key: PriceKey, cents: number) => send<PriceChangeResult>('POST', '/pricing', { key, cents }),
  setFoundingPlaces: (places: number) => send<PlacesChangeResult>('POST', '/pricing/places', { places }),
  money: (days: number) => get<Money>('/money', { days: String(days), tzName: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  founders: () => get<Founders>('/founders'),
  infrastructure: () => get<Infrastructure>('/infrastructure'),
  usage: () => get<Usage>('/usage'),
  emails: (after?: string) => get<Emails>('/emails', after ? { after } : {}),

  team: () => get<Team>('/team'),
  invite: (email: string, name: string, access: Section[]) => send<InviteResult>('POST', '/team', { email, name, access }),
  resendInvite: (id: string) => send<InviteResult>('POST', `/team/${encodeURIComponent(id)}/resend`, {}),
  setAccess: (id: string, access: Section[]) => send<{ member: Member }>('PATCH', `/team/${encodeURIComponent(id)}`, { access }),
  removeMember: (id: string) => send<{ ok: boolean }>('DELETE', `/team/${encodeURIComponent(id)}`, {}),
}
