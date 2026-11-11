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
