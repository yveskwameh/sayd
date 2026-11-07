// Pro passes (Yves, 7 Nov 2026): Pro for 3 or 12 months, paid once on Polar, nothing renews.
// - A pass sets plan = 'pro', billing = 'pass', ends_at = when it runs out. Buying another pass while one runs
//   adds its months after the current end date.
// - Each paid pass order is kept in pass_orders, so a repeated webhook adds nothing and a refund takes its months back.
// - Starting Pro Monthly or Yearly while a pass runs gives a free trial until the pass ends (polar.ts startCheckout),
//   so the first charge waits and no paid days are lost.
// - Every 15 minutes, passes that ran out end (with the "Pro ended" email); daily, a reminder 7 days before.

import { passEndingEmail, proEndedEmail, sendEmail } from "./emails";
import type { Env, User } from "./env";
import { now } from "./util";

export type PassKind = "pass3" | "pass12";
export const PASS_MONTHS: Record<PassKind, number> = { pass3: 3, pass12: 12 };
const DAY = 86_400;

/** The Polar product for a pass, or undefined until it's set up. */
export function passProduct(env: Env, kind: PassKind): string | undefined {
  return (kind === "pass3" ? env.POLAR_PRODUCT_PASS3 : env.POLAR_PRODUCT_PASS12) || undefined;
}

/** How many months a Polar product gives, or 0 if it isn't a pass. */
export function monthsFor(env: Env, productId: string | null | undefined): number {
  if (!productId) return 0;
  if (env.POLAR_PRODUCT_PASS3 && productId === env.POLAR_PRODUCT_PASS3) return 3;
  if (env.POLAR_PRODUCT_PASS12 && productId === env.POLAR_PRODUCT_PASS12) return 12;
  return 0;
}

/** True while someone has a pass running. */
export function passRunning(user: Pick<User, "plan" | "billing" | "ends_at">, at = now()): boolean {
  return user.plan === "pro" && user.billing === "pass" && !!user.ends_at && user.ends_at > at;
}

/** Calendar months later (31 January + 1 month = 28 or 29 February), at the same time of day. */
export function addMonths(unix: number, months: number): number {
  const d = new Date(unix * 1000);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return Math.floor(d.getTime() / 1000);
}

/** Whole days left on a pass, rounded up (used as the free trial before a plan's first charge). */
export function daysLeft(user: Pick<User, "ends_at">, at = now()): number {
  return Math.max(0, Math.ceil(((user.ends_at ?? at) - at) / DAY));
}

/**
 * A paid pass order. Returns the webhook outcome: "pass" when the months were added, "ignored: …" otherwise.
 * Founders and people with a running Pro plan keep their plan (Sayd's checkout doesn't sell them a pass;
 * the order is kept so it can be refunded from Polar).
 */
export async function grantPass(env: Env, user: User, orderId: string, months: number, cents: number | null): Promise<string> {
  const t = now();
  const seen = await env.DB.prepare("SELECT order_id FROM pass_orders WHERE order_id = ?").bind(orderId).first();
  if (seen) return "ignored: pass already added";
  const onPlan = user.plan === "founder" || (user.plan === "pro" && user.billing !== "pass" && !user.comped);
  const starts = passRunning(user, t) ? user.ends_at! : t;
  const ends = addMonths(starts, months);
  // Claim the order first, so two webhooks at once can't both add the months.
  const claimed = await env.DB.prepare(
    "INSERT OR IGNORE INTO pass_orders (order_id, user_id, months, starts_at, ends_at, cents, created_at, applied) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(orderId, user.id, months, starts, ends, cents, t, onPlan ? 0 : 1)
    .run();
  if (!claimed.meta.changes) return "ignored: pass already added";
  if (onPlan) {
    console.log(JSON.stringify({ event: "pass_not_applied", plan: user.plan, billing: user.billing }));
    return "ignored: already on a plan";
  }
  await env.DB.prepare(
    `UPDATE users SET plan = 'pro', billing = 'pass', renews_at = NULL, ends_at = ?, subscription_id = NULL,
     price_cents = COALESCE(?, price_cents), comped = 0, comp_until = NULL WHERE id = ?`
  )
    .bind(ends, cents, user.id)
    .run();
  return "pass";
}

/** A fully refunded pass takes its months back; if nothing is left, Pro ends now. */
export async function refundPass(env: Env, user: User, orderId: string): Promise<string> {
  const t = now();
  const row = await env.DB.prepare("SELECT * FROM pass_orders WHERE order_id = ? AND refunded_at IS NULL AND applied = 1")
    .bind(orderId)
    .first<{ starts_at: number; ends_at: number }>();
  if (!row) {
    await env.DB.prepare("UPDATE pass_orders SET refunded_at = ? WHERE order_id = ? AND refunded_at IS NULL").bind(t, orderId).run();
    return "ignored: pass not found";
  }
  await env.DB.prepare("UPDATE pass_orders SET refunded_at = ? WHERE order_id = ?").bind(t, orderId).run();
  if (user.billing !== "pass" || user.plan !== "pro" || !user.ends_at) return "ignored: pass not running";
  // Take back the unused part of this pass's own months.
  const takeBack = Math.max(0, row.ends_at - Math.max(row.starts_at, t));
  const ends = user.ends_at - takeBack;
  if (ends <= t) {
    await env.DB.prepare("UPDATE users SET plan = 'free', billing = NULL, ends_at = NULL, renews_at = NULL WHERE id = ? AND billing = 'pass'").bind(user.id).run();
    return "free";
  }
  await env.DB.prepare("UPDATE users SET ends_at = ? WHERE id = ? AND billing = 'pass'").bind(ends, user.id).run();
  return "pass_shortened";
}

/** Every 15 minutes: passes that ran out end, with the "Pro ended" email. Returns how many ended. */
export async function endExpiredPasses(env: Env): Promise<number> {
  const t = now();
  const due = await env.DB.prepare("SELECT * FROM users WHERE plan = 'pro' AND billing = 'pass' AND ends_at <= ?")
    .bind(t)
    .all<User>()
    .catch(() => null);
  let ended = 0;
  for (const user of due?.results ?? []) {
    // Claim the change first, so a webhook at the same moment (a new pass or plan) wins.
    const r = await env.DB.prepare("UPDATE users SET plan = 'free', billing = NULL, ends_at = NULL, renews_at = NULL WHERE id = ? AND plan = 'pro' AND billing = 'pass' AND ends_at <= ?")
      .bind(user.id, t)
      .run();
    if (!r.meta.changes) continue;
    ended++;
    await env.DB.prepare("INSERT INTO plan_events (kind, cents, created_at) VALUES ('ended', 0, ?)").bind(t).run().catch(() => null);
    await sendEmail(env, user.email, proEndedEmail(env, user.name));
  }
  return ended;
}

/** Daily: "Your pass ends in 7 days", once per end date, unless they've already started a plan. */
export async function sendPassReminders(env: Env): Promise<number> {
  const t = now();
  const due = await env.DB.prepare(
    `SELECT * FROM users WHERE plan = 'pro' AND billing = 'pass' AND ends_at > ? AND ends_at <= ?
     AND (pass_reminded_for IS NULL OR pass_reminded_for != ends_at)`
  )
    .bind(t + 5 * DAY, t + 7 * DAY)
    .all<User>()
    .catch(() => null);
  let sent = 0;
  for (const user of due?.results ?? []) {
    const claimed = await env.DB.prepare(
      "UPDATE users SET pass_reminded_for = ends_at WHERE id = ? AND billing = 'pass' AND (pass_reminded_for IS NULL OR pass_reminded_for != ends_at)"
    )
      .bind(user.id)
      .run();
    if (claimed.meta.changes && user.ends_at && (await sendEmail(env, user.email, passEndingEmail(env, user.name, user.ends_at)))) sent++;
  }
  return sent;
}
