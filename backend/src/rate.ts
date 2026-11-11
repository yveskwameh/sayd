// Requests per account (Yves, 11 Nov 2026): at most RATE_PER_MINUTE (30) a minute and RATE_PER_DAY (2,000) a day
// on each of /v1/transcribe and /v1/chat. Far above anyone dictating, so only a runaway or changed app meets it.
// Sayd's AI allowance is shared by every user, so one account must not be able to use up everyone's day.

import type { Env } from "./env";

export const rateReply = {
  error: "rate_limited",
  message: "Sayd is getting too many requests from this account. Wait a minute and try again.",
};

/** Counts this request. True when the account is over its limit for this minute or this day. */
export async function overRate(env: Env, userId: string, what: "chat" | "transcribe"): Promise<boolean> {
  const t = Math.floor(Date.now() / 1000);
  const perMinute = Number(env.RATE_PER_MINUTE || "30");
  const perDay = Number(env.RATE_PER_DAY || "2000");
  const minute = `${what}:m:${Math.floor(t / 60)}`;
  const day = `${what}:d:${new Date(t * 1000).toISOString().slice(0, 10)}`;
  const add = `INSERT INTO rate_counts (user_id, bucket, n, at) VALUES (?, ?, 1, ?)
               ON CONFLICT(user_id, bucket) DO UPDATE SET n = n + 1 RETURNING n`;
  try {
    const [m, d] = await env.DB.batch<{ n: number }>([
      env.DB.prepare(add).bind(userId, minute, t),
      env.DB.prepare(add).bind(userId, day, t),
    ]);
    return (m.results[0]?.n ?? 0) > perMinute || (d.results[0]?.n ?? 0) > perDay;
  } catch (e) {
    // Counting must never stop a dictation: if the table can't be reached, let the request through.
    console.log(JSON.stringify({ event: "rate_count_failed", error: String(e) }));
    return false;
  }
}

// MARK: Limits for requests without an account, and daily budgets (security plan items 2 and 15, 11 Nov 2026)

type Ctx = { env: Env; req: { header(name: string): string | undefined } };

/** The visitor's address as Cloudflare saw it. Local tests may set X-Test-IP instead (never trusted live). */
export function clientIp(c: Ctx): string {
  // Local testing only (DEV_RETURN_CODES is never set live): each test request names its own address.
  if (c.env.DEV_RETURN_CODES === "1" && c.req.header("x-test-ip")) return c.req.header("x-test-ip")!;
  return c.req.header("cf-connecting-ip") || "unknown";
}

/**
 * Cloudflare's rate limiter (free, per Cloudflare location): true when this address made too many requests to
 * this kind of route in the last minute. Without the binding (an old deploy), nothing is limited.
 */
export async function ipLimited(c: Ctx, which: "auth" | "public", route: string): Promise<boolean> {
  const binding = which === "auth" ? c.env.RL_AUTH : c.env.RL_PUBLIC;
  if (!binding) return false;
  try {
    const { success } = await binding.limit({ key: `${route}:${clientIp(c)}` });
    return !success;
  } catch {
    return false;
  }
}

export const ipReply = {
  error: "rate_limited",
  message: "Too many requests from your network. Wait a minute and try again.",
};

const today = () => new Date().toISOString().slice(0, 10);

/** Adds `by` to a daily count kept by the server (limit_counts) and returns the new total. */
export async function addToday(env: Env, key: string, by = 1): Promise<number> {
  const t = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `INSERT INTO limit_counts (key, bucket, n, at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key, bucket) DO UPDATE SET n = n + excluded.n RETURNING n`
  )
    .bind(key, today(), by, t)
    .first<{ n: number }>();
  return row?.n ?? by;
}

/** Today's count for a key, without adding to it. */
export async function countToday(env: Env, key: string): Promise<number> {
  const row = await env.DB.prepare("SELECT n FROM limit_counts WHERE key = ? AND bucket = ?").bind(key, today()).first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * Characters sent to the writing model today (instructions plus text). Free gets FREE_DAILY_CHARS (300,000, about
 * four times the most an honest Free user can send), Pro PRO_DAILY_CHARS (3,000,000). The weekly word count only
 * counts what comes back, so without this one account could send huge texts and use up the AI allowance every
 * Sayd user shares. Counted even when the request is refused, so retrying doesn't help.
 */
export async function overChatChars(env: Env, user: { id: string; plan: string }, chars: number): Promise<boolean> {
  const max = Number(user.plan === "free" ? env.FREE_DAILY_CHARS || "300000" : env.PRO_DAILY_CHARS || "3000000");
  try {
    const row = await env.DB.prepare(
      `INSERT INTO rate_counts (user_id, bucket, n, at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, bucket) DO UPDATE SET n = n + excluded.n RETURNING n`
    )
      .bind(user.id, `chat:c:${today()}`, chars, Math.floor(Date.now() / 1000))
      .first<{ n: number }>();
    return (row?.n ?? 0) > max;
  } catch (e) {
    console.log(JSON.stringify({ event: "rate_count_failed", error: String(e) }));
    return false;
  }
}
