// Weekly cloud words. Free gets FREE_WEEKLY_WORDS (4,000) a week; Pro and founding members are unlimited.
// Only counts are stored, never the text.

import type { Env, User } from "./env";
import { isoWeek, nextMondayUTC } from "./util";

export type UsageInfo = {
  week: string;
  words: number;
  limit: number | null; // null = unlimited
  left: number | null;
  resetsAt: number; // unix seconds, next Monday 00:00 UTC
};

export function limitFor(env: Env, user: User): number | null {
  return user.plan === "free" ? Number(env.FREE_WEEKLY_WORDS || "4000") : null;
}

export async function usageFor(env: Env, user: User): Promise<UsageInfo> {
  const week = isoWeek();
  const row = await env.DB.prepare("SELECT words FROM usage WHERE user_id = ? AND week = ?")
    .bind(user.id, week)
    .first<{ words: number }>();
  const words = row?.words ?? 0;
  const limit = limitFor(env, user);
  return { week, words, limit, left: limit === null ? null : Math.max(0, limit - words), resetsAt: nextMondayUTC() };
}

/** True when a Free user has used this week's cloud words. */
export async function overLimit(env: Env, user: User): Promise<UsageInfo | null> {
  const info = await usageFor(env, user);
  return info.limit !== null && info.words >= info.limit ? info : null;
}

/**
 * Adds a dictation's words to this week's count. With a dictation id, each dictation
 * counts once, even when it used Whisper and cloud polishing.
 */
export async function countWords(env: Env, user: User, words: number, dictationId?: string): Promise<void> {
  if (words <= 0) return;
  const week = isoWeek();
  if (dictationId) {
    const result = await env.DB.prepare("INSERT OR IGNORE INTO counted (user_id, dictation_id, week) VALUES (?, ?, ?)")
      .bind(user.id, dictationId.slice(0, 64), week)
      .run();
    if (!result.meta.changes) return; // already counted
  }
  await env.DB.prepare(
    `INSERT INTO usage (user_id, week, words) VALUES (?, ?, ?)
     ON CONFLICT(user_id, week) DO UPDATE SET words = words + excluded.words`
  )
    .bind(user.id, week, words)
    .run();
}

/** Daily clean-up: old dedupe rows, expired codes and sessions. */
export async function cleanUp(env: Env): Promise<void> {
  const week = isoWeek();
  const t = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM counted WHERE week <> ?").bind(week),
    env.DB.prepare("DELETE FROM email_codes WHERE expires_at < ?").bind(t),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(t),
    // Sign-ins replaced by another computer more than 30 days ago, whose computer never asked again.
    env.DB.prepare("DELETE FROM sessions WHERE replaced_at IS NOT NULL AND replaced_at < ?").bind(t - 30 * 86_400),
  ]);
}
