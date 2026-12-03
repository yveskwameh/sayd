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
  /** Free's weekly taste of Pro styles, counted here since 11 Nov 2026. limit and left are null on Pro. */
  taste: { words: number; limit: number | null; left: number | null };
};

/** Free's weekly taste of Pro, in words. */
export function tasteLimit(env: Env, user: User): number | null {
  return user.plan === "free" ? Number(env.FREE_TASTE_WORDS || "1000") : null;
}

/**
 * True when a rewrite is a Pro style. Read from the instructions the app sends, never from what the app says the
 * style is, so a changed app can't relabel it: the one free AI style, Pidgin as a plain translation, is recognised
 * by its own instructions, and everything else (Polish, Structure, Pidgin laid out like Structure, anything
 * unknown) is a Pro style.
 */
export function isProStyle(instructions: string): boolean {
  const plainPidgin = instructions.includes("Nigerian Pidgin")
    && !instructions.includes("well written message")
    && !instructions.includes("lay it out to be easy to read");
  return !plainPidgin;
}

/** Adds words written with a Pro style on Free to this week's taste. */
export async function countTaste(env: Env, user: User, words: number): Promise<void> {
  if (words <= 0 || user.plan !== "free") return;
  await env.DB.prepare(
    `INSERT INTO usage (user_id, week, words, taste_words) VALUES (?, ?, 0, ?)
     ON CONFLICT(user_id, week) DO UPDATE SET taste_words = taste_words + excluded.taste_words`
  )
    .bind(user.id, isoWeek(), words)
    .run();
}

export function limitFor(env: Env, user: User): number | null {
  return user.plan === "free" ? Number(env.FREE_WEEKLY_WORDS || "4000") : null;
}

export async function usageFor(env: Env, user: User): Promise<UsageInfo> {
  const week = isoWeek();
  const row = await env.DB.prepare("SELECT words, taste_words FROM usage WHERE user_id = ? AND week = ?")
    .bind(user.id, week)
    .first<{ words: number; taste_words: number }>();
  const words = row?.words ?? 0;
  const limit = limitFor(env, user);
  const tasted = row?.taste_words ?? 0;
  const tLimit = tasteLimit(env, user);
  return {
    week, words, limit, left: limit === null ? null : Math.max(0, limit - words), resetsAt: nextMondayUTC(),
    taste: { words: tasted, limit: tLimit, left: tLimit === null ? null : Math.max(0, tLimit - tasted) },
  };
}

/** True when a Free user has used this week's cloud words. */
export async function overLimit(env: Env, user: User): Promise<UsageInfo | null> {
  const info = await usageFor(env, user);
  return info.limit !== null && info.words >= info.limit ? info : null;
}

/**
 * Adds a dictation's words to this week's count. With a dictation id, Whisper and cloud polishing for the same
 * dictation count once: the second route only adds what it wrote beyond the first (security plan item 2, 11 Nov
 * 2026). The same route again with the same id counts in full, so an app that reuses one id can't get free words, and
 * adds to the dictation's total, so pieces of one long recording and its polish still count once.
 */
export async function countWords(env: Env, user: User, words: number, dictationId?: string, route: "transcribe" | "chat" = "chat"): Promise<void> {
  if (words <= 0) return;
  const week = isoWeek();
  let add = words;
  if (dictationId) {
    const id = dictationId.slice(0, 64);
    const row = await env.DB.prepare("SELECT routes, words FROM counted WHERE user_id = ? AND dictation_id = ?")
      .bind(user.id, id)
      .first<{ routes: string; words: number }>();
    if (!row) {
      await env.DB.prepare("INSERT OR IGNORE INTO counted (user_id, dictation_id, week, routes, words) VALUES (?, ?, ?, ?, ?)")
        .bind(user.id, id, week, route, words)
        .run();
    } else if (!row.routes.split(",").includes(route)) {
      // The other half of the same dictation: only the words beyond what was already counted.
      add = Math.max(0, words - row.words);
      await env.DB.prepare("UPDATE counted SET routes = ?, words = max(words, ?) WHERE user_id = ? AND dictation_id = ?")
        .bind(row.routes ? `${row.routes},${route}` : route, words, user.id, id)
        .run();
    } else {
      // Same route again with the same id: a new request, counted in full. A long recording goes to Whisper in pieces
      // under one id (3 Dec 2026), so the row keeps the running total, and its polish then only adds words beyond it.
      await env.DB.prepare("UPDATE counted SET words = words + ? WHERE user_id = ? AND dictation_id = ?")
        .bind(words, user.id, id)
        .run();
    }
  }
  if (add <= 0) return;
  await env.DB.prepare(
    `INSERT INTO usage (user_id, week, words) VALUES (?, ?, ?)
     ON CONFLICT(user_id, week) DO UPDATE SET words = words + excluded.words`
  )
    .bind(user.id, week, add)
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
    env.DB.prepare("DELETE FROM rate_counts WHERE at < ?").bind(t - 2 * 86_400),
    env.DB.prepare("DELETE FROM limit_counts WHERE at < ?").bind(t - 2 * 86_400),
    env.DB.prepare("DELETE FROM webhook_seen WHERE at < ?").bind(t - 7 * 86_400),
    // Sign-ins replaced by another computer more than 30 days ago, whose computer never asked again.
    env.DB.prepare("DELETE FROM sessions WHERE replaced_at IS NOT NULL AND replaced_at < ?").bind(t - 30 * 86_400),
  ]);
}
