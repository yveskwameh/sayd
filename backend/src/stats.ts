// Numbers for the admin dashboard: provider rate limits, AI calls per day, which app version and Mac
// each sign-in uses, and a daily snapshot of plans. Counts and technical facts only, never audio or text.
// Every write here runs in the background (waitUntil), so it never slows a dictation down.

import type { Env } from "./env";
import { now } from "./util";

/** Runs a promise after the reply is sent. */
/** Runs work after the reply. `userId` (set by the route) lets AI calls be counted per person for the cost figures. */
export type Background = ((p: Promise<unknown>) => void) & { userId?: string };

const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

const quiet = (p: Promise<unknown>) => p.catch((err) => console.log(JSON.stringify({ event: "stats_error", message: String(err) })));

/** "2m59.56s", "7.66s", "1h2m" or "120ms" as seconds. */
export function durationSeconds(text: string | null): number | null {
  if (!text) return null;
  let total = 0;
  let found = false;
  for (const [, num, unit] of text.matchAll(/([\d.]+)(ms|h|m|s)/g)) {
    const n = Number(num);
    if (!Number.isFinite(n)) continue;
    found = true;
    total += unit === "h" ? n * 3600 : unit === "m" ? n * 60 : unit === "ms" ? n / 1000 : n;
  }
  return found ? total : null;
}

const int = (v: string | null) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);

/** Saves the rate limits a provider reported in its reply headers (Groq sends x-ratelimit-*). */
export function noteLimits(env: Env, bg: Background | undefined, provider: string, model: string, headers: Headers) {
  const limitRequests = int(headers.get("x-ratelimit-limit-requests"));
  const remainingRequests = int(headers.get("x-ratelimit-remaining-requests"));
  if (!bg || limitRequests === null || remainingRequests === null) return;
  const reset = durationSeconds(headers.get("x-ratelimit-reset-requests"));
  const t = now();
  bg(
    quiet(
      env.DB.prepare(
        `INSERT INTO provider_limits (provider, model, limit_requests, remaining_requests, requests_reset_at, limit_tokens, remaining_tokens, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(provider, model) DO UPDATE SET limit_requests = excluded.limit_requests, remaining_requests = excluded.remaining_requests,
           requests_reset_at = excluded.requests_reset_at, limit_tokens = excluded.limit_tokens, remaining_tokens = excluded.remaining_tokens,
           updated_at = excluded.updated_at`
      )
        .bind(provider, model, limitRequests, remainingRequests, reset === null ? null : Math.round(t + reset), int(headers.get("x-ratelimit-limit-tokens")), int(headers.get("x-ratelimit-remaining-tokens")), t)
        .run()
    )
  );
}

/**
 * Counts one AI call for today: success or failure, how long it took, seconds of audio for speech to text,
 * and tokens for writing. With a user id, the same is added to that person's day (ai_user_daily) for the
 * admin dashboard's cost per person. Counts only, never audio or text.
 */
export function noteCall(
  env: Env,
  bg: Background | undefined,
  call: { provider: string; model: string; kind: "transcribe" | "chat"; ok: boolean; ms: number; audioSeconds?: number; inputTokens?: number; outputTokens?: number }
) {
  if (!bg) return;
  const day = utcDay();
  const audio = Math.round(call.audioSeconds ?? 0);
  // Groq bills every speech-to-text request as at least 10 seconds.
  const billed = call.kind === "transcribe" && call.ok ? Math.max(10, audio) : 0;
  const inTok = Math.round(call.inputTokens ?? 0);
  const outTok = Math.round(call.outputTokens ?? 0);
  bg(
    quiet(
      env.DB.prepare(
        `INSERT INTO ai_daily (day, provider, model, kind, requests, errors, audio_seconds, ms_total, billed_seconds, input_tokens, output_tokens)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(day, provider, model, kind) DO UPDATE SET requests = requests + 1, errors = errors + excluded.errors,
           audio_seconds = audio_seconds + excluded.audio_seconds, ms_total = ms_total + excluded.ms_total,
           billed_seconds = billed_seconds + excluded.billed_seconds, input_tokens = input_tokens + excluded.input_tokens,
           output_tokens = output_tokens + excluded.output_tokens`
      )
        .bind(day, call.provider, call.model, call.kind, call.ok ? 0 : 1, audio, Math.round(call.ms), billed, inTok, outTok)
        .run()
    )
  );
  if (bg.userId && call.ok) {
    bg(
      quiet(
        env.DB.prepare(
          `INSERT INTO ai_user_daily (day, user_id, provider, model, kind, requests, audio_seconds, billed_seconds, input_tokens, output_tokens)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
           ON CONFLICT(day, user_id, provider, model, kind) DO UPDATE SET requests = requests + 1,
             audio_seconds = audio_seconds + excluded.audio_seconds, billed_seconds = billed_seconds + excluded.billed_seconds,
             input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens`
        )
          .bind(day, bg.userId, call.provider, call.model, call.kind, audio, billed, inTok, outTok)
          .run()
      )
    );
  }
}

/** Seconds of audio in a 16 kHz, 16-bit mono WAV (what the app sends), from its size. */
export const wavSeconds = (bytes: number) => Math.max(0, (bytes - 44) / 32_000);

/** Cleans up what the app sends in X-Sayd-Version and X-Sayd-Device: printable text, 60 characters at most. */
export function clientValue(v: string | undefined): string | null {
  const clean = (v ?? "").replace(/[^\x20-\x7E]/g, "").trim().slice(0, 60);
  return clean || null;
}

// MRR from what each paying Pro member actually pays (not test accounts, and only with a Polar subscription) (users.price_cents, from Polar). Members from before
// price_cents existed paid the launch prices, $6 a month or $54 a year.
export const MRR_SQL = `SELECT coalesce(round(sum(CASE WHEN billing = 'yearly' THEN coalesce(price_cents, 5400) / 12.0
  ELSE coalesce(price_cents, 600) END)), 0) mrr FROM users WHERE plan = 'pro' AND is_test = 0 AND subscription_id IS NOT NULL`;

/** The daily snapshot (from the cron). Running it twice on one day just replaces that day's row. */
export async function dailySnapshot(env: Env): Promise<void> {
  const t = now();
  const row = await env.DB.prepare(
    `SELECT count(*) users, sum(plan = 'free') free,
       sum(plan = 'pro' AND coalesce(billing, 'monthly') <> 'yearly' AND is_test = 0 AND subscription_id IS NOT NULL) pro_monthly,
       sum(plan = 'pro' AND billing = 'yearly' AND is_test = 0 AND subscription_id IS NOT NULL) pro_yearly,
       sum(plan = 'founder' AND is_test = 0 AND (founder_order_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM settings WHERE key = 'founder_orders_checked_at'))) founders,
       (SELECT count(DISTINCT user_id) FROM sessions WHERE last_used_at >= ?) active_7d
     FROM users`
  )
    .bind(t - 7 * 86_400)
    .first<Record<"users" | "free" | "pro_monthly" | "pro_yearly" | "founders" | "active_7d", number | null>>();
  const v = (k: keyof NonNullable<typeof row>) => row?.[k] ?? 0;
  const mrr = (await env.DB.prepare(MRR_SQL).first<{ mrr: number }>())?.mrr ?? 0;
  await env.DB.prepare(
    `INSERT OR REPLACE INTO daily_stats (day, users, free, pro_monthly, pro_yearly, founders, mrr_cents, active_7d, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(utcDay(), v("users"), v("free"), v("pro_monthly"), v("pro_yearly"), v("founders"), mrr, v("active_7d"), t)
    .run();
}

/** Keeps 400 days of AI call counts. */
export async function trimStats(env: Env): Promise<void> {
  const cutoff = utcDay(Date.now() - 400 * 86_400_000);
  await env.DB.prepare("DELETE FROM ai_daily WHERE day < ?").bind(cutoff).run();
  await env.DB.prepare("DELETE FROM ai_user_daily WHERE day < ?").bind(cutoff).run();
}
