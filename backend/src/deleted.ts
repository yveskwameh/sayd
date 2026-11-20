// Deleted accounts (Yves, 7 Nov 2026). Deleting an account (in the app or from the dashboard) moves it to
// deleted_users for 30 days: the person is signed out everywhere and can't be found by sign-in, a Pro subscription
// is cancelled in Polar straight away, and the admin dashboard lists the account as Deleted with the reason.
// Within the 30 days the dashboard can restore it: the sign-in, name and weekly word counts come back, on the
// free plan. After 30 days the account is erased; only an anonymous record stays (dates, plan, how long it was
// used, the reason picked), never the email, name or note.

import { revokeApple } from "./apple";
import type { Env, User } from "./env";
import { cancelSubscriptionNow } from "./polar";
import { cancelPlaySubscription, isPlaySubscription } from "./play";
import { now } from "./util";

const DAY = 86_400;
export const KEEP_DAYS = 30;
export const SELF_REASONS = ["too_expensive", "not_accurate", "not_using", "switching", "privacy", "other"] as const;
export type SelfReason = (typeof SELF_REASONS)[number];

export type DeleteInfo = { by: "self" | string; reason?: string | null; note?: string | null };

/** Cleans what the app sends: a known reason or none, and a short note. */
export function selfReason(body: unknown): { reason: SelfReason | null; note: string | null } {
  const b = (body ?? {}) as { reason?: unknown; note?: unknown };
  const reason = SELF_REASONS.includes(b.reason as SelfReason) ? (b.reason as SelfReason) : null;
  const note = typeof b.note === "string" ? b.note.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 500) || null : null;
  return { reason, note };
}

/**
 * Deletes an account: cancels Pro in Polar first (if Polar can't be reached this throws and nothing changes),
 * then keeps the account for 30 days in deleted_users and removes it from everything live.
 */
export async function deleteAccount(env: Env, user: User, info: DeleteInfo = { by: "self" }): Promise<void> {
  if (user.plan === "pro" && user.subscription_id) {
    if (isPlaySubscription(user.subscription_id)) await cancelPlaySubscription(env, user.subscription_id);
    else await cancelSubscriptionNow(env, user.subscription_id);
  }
  // Signed in with Apple: Apple removes Sayd from their Apple Account (best effort, never stops the deletion).
  await revokeApple(env, user);
  // Never keep Apple's token in the 30-day copy.
  const kept = { ...user, apple_refresh: null };
  const t = now();
  const [usage, seen] = await Promise.all([
    env.DB.prepare("SELECT week, words FROM usage WHERE user_id = ?").bind(user.id).all<{ week: string; words: number }>(),
    env.DB.prepare("SELECT max(last_used_at) s FROM sessions WHERE user_id = ?").bind(user.id).first<{ s: number | null }>(),
  ]);
  const weeks = usage.results ?? [];
  const words = weeks.reduce((n, w) => n + (w.words ?? 0), 0);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR REPLACE INTO deleted_users (id, email, name, method, plan, billing, is_test, created_at, last_seen, words_total,
        deleted_at, erase_at, by, reason, note, user_json, usage_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      user.id, user.email, user.name ?? "", user.method, user.plan, user.billing ?? null, (user as { is_test?: number }).is_test ?? 0,
      user.created_at, seen?.s ?? null, words, t, t + KEEP_DAYS * DAY, info.by, info.reason ?? null, info.note ?? null,
      JSON.stringify(kept), JSON.stringify(weeks)
    ),
    env.DB.prepare("DELETE FROM counted WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM usage WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM ai_user_daily WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM price_moves WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM email_codes WHERE email = ?").bind(user.email),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
  ]);
}

// Columns a restore puts back as they were. Everything about paying is left out, so the account comes back on Free.
const KEEP = ["id", "email", "name", "method", "created_at", "welcomed_at", "is_test"];

/** Restores a deleted account on the free plan. Returns the email, or { error } in plain words. */
export async function restoreAccount(env: Env, id: string): Promise<{ email: string } | { error: string }> {
  const row = await env.DB.prepare("SELECT * FROM deleted_users WHERE id = ?").bind(id).first<{ email: string; user_json: string; usage_json: string | null }>();
  if (!row) return { error: "This account isn't in the deleted list any more. It may have been erased or restored already." };
  const taken = await env.DB.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").bind(row.email).first();
  if (taken) return { error: `${row.email} already has a new Sayd account, so this one can't come back with the same email. Ask them which to keep.` };
  let old: Record<string, unknown> = {};
  try {
    old = JSON.parse(row.user_json);
  } catch {
    return { error: "The saved account couldn't be read, so nothing was restored." };
  }
  const cols = KEEP.filter((k) => old[k] !== undefined && old[k] !== null);
  const values = cols.map((k) => old[k] as string | number);
  let weeks: { week: string; words: number }[] = [];
  try {
    weeks = row.usage_json ? JSON.parse(row.usage_json) : [];
  } catch {
    weeks = [];
  }
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO users (${cols.join(", ")}, plan) VALUES (${cols.map(() => "?").join(", ")}, 'free')`).bind(...values),
    ...weeks.map((w) => env.DB.prepare("INSERT OR IGNORE INTO usage (user_id, week, words) VALUES (?, ?, ?)").bind(id, w.week, w.words)),
    env.DB.prepare("DELETE FROM deleted_users WHERE id = ?").bind(id),
  ]);
  return { email: row.email };
}

/** Daily: accounts deleted more than 30 days ago are erased, leaving an anonymous record. Returns how many. */
export async function eraseDeleted(env: Env): Promise<number> {
  const t = now();
  const due = await env.DB.prepare("SELECT id, plan, method, created_at, words_total, reason, by, is_test, deleted_at FROM deleted_users WHERE erase_at <= ?")
    .bind(t)
    .all<{ id: string; plan: string; method: string; created_at: number | null; words_total: number; reason: string | null; by: string; is_test: number; deleted_at: number }>()
    .catch(() => null);
  let erased = 0;
  for (const r of due?.results ?? []) {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO deleted_records (deleted_at, erased_at, plan, method, days_used, words_total, reason, by_self, is_test) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(r.deleted_at, t, r.plan, r.method, r.created_at ? Math.max(0, Math.round((r.deleted_at - r.created_at) / DAY)) : null, r.words_total, r.by === "self" ? r.reason : "admin", r.by === "self" ? 1 : 0, r.is_test),
      env.DB.prepare("DELETE FROM deleted_users WHERE id = ?").bind(r.id),
    ]);
    erased++;
  }
  return erased;
}
