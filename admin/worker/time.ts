// Time helpers. Times in D1 are unix seconds (UTC). The browser sends its offset from UTC in
// minutes (tz), so "today" and "this week" mean the admin's own day and week.

const DAY = 86400

export function dayStart(now: number, tzMin: number) {
  const off = tzMin * 60
  return Math.floor((now + off) / DAY) * DAY - off
}

// Monday 00:00 of the current week, in the admin's time.
export function weekStart(now: number, tzMin: number) {
  const start = dayStart(now, tzMin)
  const weekday = (new Date((start + tzMin * 60) * 1000).getUTCDay() + 6) % 7 // Monday = 0
  return start - weekday * DAY
}

// ISO week label the backend uses for the usage table, such as "2026-W45".
// The backend counts weeks in UTC, Monday to Sunday.
export function isoWeek(unix: number) {
  const d = new Date(unix * 1000)
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export function lastWeeks(now: number, n: number) {
  const out: string[] = []
  for (let i = n - 1; i >= 0; i--) out.push(isoWeek(now - i * 7 * DAY))
  return out
}

export function parseTz(v: string | undefined) {
  const n = Number(v)
  return Number.isFinite(n) && Math.abs(n) <= 14 * 60 ? Math.round(n) : 0
}

export const nowSec = () => Math.floor(Date.now() / 1000)
export { DAY }
