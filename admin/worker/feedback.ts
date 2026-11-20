// The Feedback page (Yves picked option B, Results, 20 Nov 2026) and each person's Feedback tab.
// Reads the backend's feedback table (migration 0023): the week question, thumbs and the feedback sheet from every app.

import type { Env } from './env'
import { FEEDBACK_REASONS, type FeedbackAnswer, type FeedbackItem, type FeedbackPage, type FeedbackRange, type Platform } from '../shared/types'
import { DAY, isoWeek, lastWeeks, nowSec } from './time'

type Raw = {
  id: string; user_id: string; name: string | null; email: string | null; created_at: number; source: string; answer: FeedbackAnswer | null
  reasons: string; message: string; platform: Platform | null; app_version: string | null; device: string | null; style: string | null
  app_name: string | null; last_error: string | null; reviewed: number; status: 'open' | 'done'; done_at: number | null; done_by: string | null
}

const COLS = `f.id, f.user_id, u.name, u.email, f.created_at, f.source, f.answer, f.reasons, f.message, f.platform, f.app_version, f.device,
  f.style, f.app_name, f.last_error, f.reviewed, f.status, f.done_at, f.done_by`

const toItem = (r: Raw): FeedbackItem => ({
  id: r.id, userId: r.user_id, name: r.name, email: r.email, createdAt: r.created_at, source: r.source, answer: r.answer,
  reasons: r.reasons ? r.reasons.split(',').filter(Boolean) : [], message: r.message, platform: r.platform, appVersion: r.app_version,
  device: r.device, style: r.style, app: r.app_name, lastError: r.last_error, reviewed: !!r.reviewed, status: r.status, doneAt: r.done_at, doneBy: r.done_by,
})

const PLATFORMS: Platform[] = ['mac', 'windows', 'android', 'ios']

/** One person's feedback, newest first (their Feedback tab). */
export async function feedbackFor(env: Env, userId: string): Promise<FeedbackItem[]> {
  const rows = await env.DB.prepare(`SELECT ${COLS} FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE f.user_id = ? ORDER BY f.created_at DESC LIMIT 50`)
    .bind(userId)
    .all<Raw>()
  return rows.results.map(toItem)
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null)

/** The Feedback page: totals, the week answers by week, what got in the way, and every message in the range. */
export async function feedbackPage(env: Env, opts: { range: string; platform: string; status: string; limit: number; offset: number }): Promise<FeedbackPage> {
  const range: FeedbackRange = opts.range === '30d' || opts.range === 'all' ? opts.range : '8w'
  const platform = PLATFORMS.includes(opts.platform as Platform) ? (opts.platform as Platform) : 'all'
  const now = nowSec()
  const since = range === '8w' ? now - 56 * DAY : range === '30d' ? now - 30 * DAY : 0
  const where = `f.created_at >= ?1 AND (?2 = 'all' OR f.platform = ?2)`
  const statusWhere = opts.status === 'open' ? ` AND f.status = 'open'` : opts.status === 'done' ? ` AND f.status = 'done'` : ''
  const weekNow = isoWeek(now)
  const weekLast = isoWeek(now - 7 * DAY)

  try {
    const [items, total, answers, thumbs, reviewed, open, reasons] = await Promise.all([
      env.DB.prepare(`SELECT ${COLS} FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE ${where}${statusWhere} ORDER BY f.created_at DESC LIMIT ?3 OFFSET ?4`)
        .bind(since, platform, opts.limit, opts.offset).all<Raw>(),
      env.DB.prepare(`SELECT count(*) n FROM feedback f WHERE ${where}${statusWhere}`).bind(since, platform).first<{ n: number }>(),
      // Week answers over the last 8 weeks whatever the range, so the chart always has its shape.
      env.DB.prepare(`SELECT created_at t, answer FROM feedback f WHERE f.source = 'week' AND f.answer IN ('great','okay','bad') AND f.created_at >= ?1 AND (?2 = 'all' OR f.platform = ?2)`)
        .bind(now - 63 * DAY, platform).all<{ t: number; answer: 'great' | 'okay' | 'bad' }>(),
      env.DB.prepare(`SELECT sum(answer = 'up') up, count(*) n FROM feedback f WHERE f.source = 'thumbs' AND ${where}`).bind(since, platform).first<{ up: number | null; n: number }>(),
      env.DB.prepare(`SELECT count(*) n FROM feedback f WHERE f.reviewed = 1 AND ${where}`).bind(since, platform).first<{ n: number }>(),
      env.DB.prepare(`SELECT count(*) n, sum(created_at < ?3) old FROM feedback f WHERE f.status = 'open' AND (?2 = 'all' OR f.platform = ?2) AND ?1 IS NOT NULL`)
        .bind(since, platform, now - 2 * DAY).first<{ n: number; old: number | null }>(),
      env.DB.prepare(`SELECT reasons FROM feedback f WHERE reasons <> '' AND ${where}`).bind(since, platform).all<{ reasons: string }>(),
    ])

    const weeks = lastWeeks(now, 8).map((week) => ({ week, great: 0, okay: 0, bad: 0 }))
    const byWeek = new Map(weeks.map((w) => [w.week, w]))
    for (const a of answers.results) {
      const w = byWeek.get(isoWeek(a.t))
      if (w) w[a.answer]++
    }
    const share = (w?: { great: number; okay: number; bad: number }) => (w ? pct(w.great, w.great + w.okay + w.bad) : null)
    const thisWeek = share(byWeek.get(weekNow))
    const lastWeek = share(byWeek.get(weekLast))

    const counts = new Map<string, number>()
    for (const r of reasons.results) for (const k of r.reasons.split(',')) if (k in FEEDBACK_REASONS) counts.set(k, (counts.get(k) ?? 0) + 1)
    const ticked = reasons.results.length
    return {
      range,
      platform,
      totals: {
        greatThisWeek: thisWeek,
        greatChange: thisWeek !== null && lastWeek !== null ? thisWeek - lastWeek : null,
        thumbsUp: pct(thumbs?.up ?? 0, thumbs?.n ?? 0),
        thumbsAsked: thumbs?.n ?? 0,
        sentToReview: reviewed?.n ?? 0,
        open: open?.n ?? 0,
        openOld: open?.old ?? 0,
      },
      weeks,
      reasons: Object.entries(FEEDBACK_REASONS)
        .map(([key, label]) => ({ key, label, count: counts.get(key) ?? 0, share: pct(counts.get(key) ?? 0, ticked) ?? 0 }))
        .sort((a, b) => b.count - a.count),
      items: items.results.map(toItem),
      total: total?.n ?? 0,
    }
  } catch {
    // Before the backend with migration 0023 is deployed: an empty page that says so.
    return {
      range, platform,
      totals: { greatThisWeek: null, greatChange: null, thumbsUp: null, thumbsAsked: 0, sentToReview: 0, open: 0, openOld: 0 },
      weeks: lastWeeks(now, 8).map((week) => ({ week, great: 0, okay: 0, bad: 0 })),
      reasons: [], items: [], total: 0,
    }
  }
}

/** Marks one message done (or open again). Returns false if it doesn't exist. */
export async function setFeedbackDone(env: Env, actor: string, id: string, done: boolean): Promise<boolean> {
  const r = await env.DB.prepare(done ? `UPDATE feedback SET status = 'done', done_at = ?2, done_by = ?3 WHERE id = ?1` : `UPDATE feedback SET status = 'open', done_at = NULL, done_by = NULL WHERE id = ?1 AND ?2 IS NOT NULL AND ?3 IS NOT NULL`)
    .bind(id, nowSec(), actor)
    .run()
  return (r.meta.changes ?? 0) > 0
}
