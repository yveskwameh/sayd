const nf = new Intl.NumberFormat('en-US')
export const n = (v: number) => nf.format(v)

export function money(cents: number) {
  const whole = cents % 100 === 0
  return '$' + new Intl.NumberFormat('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(cents / 100)
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const dayYearFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export const day = (unix: number) => dayFmt.format(unix * 1000)
export const dayYear = (unix: number) => dayYearFmt.format(unix * 1000)

export function ago(unix: number | null) {
  if (!unix) return 'Never'
  const s = Math.max(0, Date.now() / 1000 - unix)
  if (s < 120) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 2 * 3600) return '1 hour ago'
  const startToday = new Date()
  startToday.setHours(0, 0, 0, 0)
  const t = startToday.getTime() / 1000
  if (unix >= t) return `${Math.floor(s / 3600)} hours ago`
  if (unix >= t - 86400) return 'yesterday'
  if (unix >= t - 6 * 86400) return `${Math.ceil((t - unix) / 86400)} days ago`
  return day(unix)
}

export const initials = (name: string, email: string) =>
  (name.trim() ? name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]) : [email[0]]).join('').toUpperCase()

export const plural = (count: number, one: string, many = one + 's') => `${n(count)} ${count === 1 ? one : many}`

export const minutes = (sec: number) => (sec < 60 ? `${Math.round(sec)} s` : sec < 3600 ? `${Math.round(sec / 60)} min` : `${(Math.round((sec / 3600) * 10) / 10).toString()} h`)

export const ms = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`)

export function timeIn(unix: number | null) {
  if (!unix) return ''
  const s = unix - Date.now() / 1000
  if (s <= 0) return 'any moment'
  if (s < 3600) return `in ${Math.max(1, Math.round(s / 60))} min`
  if (s < 86400) return `in ${Math.round(s / 3600)} h`
  return `in ${Math.round(s / 86400)} days`
}
