// When Sayd sends its own emails (approved by Yves, 5 Nov 2026). The emails themselves are in emails.ts.
// Polar sends receipts, invoices and failed-payment emails itself, so Sayd never does.
// Every send here is best effort: a failed email never breaks a sign-in, a payment or the daily job.

import { foundingPlaces } from "./founding";
import { needsName } from "./auth";
import { type Email, founderEmail, passEndingEmail, passStartedEmail, priceChangeEmail, proEndedEmail, proStartedEmail, renewalSoonEmail, sendEmail, signInEmail, welcomeEmail } from "./emails";
import type { Env, User } from "./env";
import { foundersTaken } from "./polar";
import { getPrices } from "./prices";
import { now } from "./util";

/**
 * The welcome email, once per person, as soon as we know their real name:
 * straight after a Google sign-up, or after an email sign-up's "What should we call you?" step.
 */
export async function welcomeIfNew(env: Env, user: User): Promise<void> {
  if (user.welcomed_at || needsName(user)) return;
  // Claim the send first, so two sign-ins at once can't send it twice.
  const claimed = await env.DB.prepare("UPDATE users SET welcomed_at = ? WHERE id = ? AND welcomed_at IS NULL")
    .bind(now(), user.id)
    .run();
  if (!claimed.meta.changes) return;
  await sendEmail(env, user.email, welcomeEmail(env, user.name));
}

export async function loadUser(env: Env, id: string): Promise<User | null> {
  return env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<User>();
}

/**
 * After a Polar webhook changed someone's plan: Pro started, founding member, or Pro ended.
 * Polar sends several events for one change (created, active, updated),
 * so an email only goes out when the plan actually changed.
 */
export async function afterPlanChange(env: Env, before: User, outcome: string): Promise<void> {
  const after = await loadUser(env, before.id);
  if (!after) return;
  if (outcome === "founder" && before.plan !== "founder") {
    const prices = await getPrices(env);
    await sendEmail(env, after.email, founderEmail(env, after.name, after.founder_seat ?? Math.max(1, await foundersTaken(env)), prices.founder, await foundingPlaces(env)));
  } else if (outcome === "pass" && after.plan === "pro" && after.billing === "pass" && after.ends_at) {
    // A new pass, or more months on one already running.
    const extended = before.plan === "pro" && before.billing === "pass";
    const row = await env.DB.prepare("SELECT months FROM pass_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").bind(after.id).first<{ months: number }>();
    await sendEmail(env, after.email, passStartedEmail(env, after.name, row?.months ?? 3, after.ends_at, extended));
  } else if (outcome === "pro" && after.plan === "pro" && after.renews_at && (before.plan === "free" || (before.plan === "pro" && before.billing === "pass" && after.billing !== "pass"))) {
    // Pro started (a pass that turns into a plan has a free trial until the pass ends, so renews_at is the first charge).
    const yearly = after.billing === "yearly";
    const cents = after.price_cents ?? (await getPrices(env))[yearly ? "pro_yearly" : "pro_monthly"];
    const afterPass = before.plan === "pro" && before.billing === "pass";
    await sendEmail(env, after.email, proStartedEmail(env, after.name, yearly ? "yearly" : "monthly", after.renews_at, cents, afterPass));
  } else if (outcome === "free" && before.plan === "pro" && after.plan === "free") {
    // Includes a refunded pass. A pass that simply runs out gets this email from endExpiredPasses.
    await sendEmail(env, after.email, proEndedEmail(env, after.name));
  }
}

/** Daily: a reminder about 7 days before a yearly plan renews, once per renewal. Google Play sends its own for Play. */
export async function sendRenewalReminders(env: Env): Promise<number> {
  const t = now();
  const due = await env.DB.prepare(
    `SELECT * FROM users WHERE plan = 'pro' AND billing = 'yearly' AND renews_at > ? AND renews_at <= ?
     AND (subscription_id IS NULL OR subscription_id NOT LIKE 'play:%')
     AND (renewal_reminded_for IS NULL OR renewal_reminded_for != renews_at)`
  )
    .bind(t + 5 * 86_400, t + 7 * 86_400)
    .all<User>();
  let sent = 0;
  const yearlyNow = (await getPrices(env)).pro_yearly;
  for (const user of due.results ?? []) {
    const claimed = await env.DB.prepare(
      "UPDATE users SET renewal_reminded_for = renews_at WHERE id = ? AND (renewal_reminded_for IS NULL OR renewal_reminded_for != renews_at)"
    )
      .bind(user.id)
      .run();
    if (claimed.meta.changes && user.renews_at && (await sendEmail(env, user.email, renewalSoonEmail(env, user.name, user.renews_at, user.price_cents ?? yearlyNow)))) sent++;
  }
  return sent;
}

/** Admin only: one of every email, marked [Test], to the admin's own address. Returns how many went out. */
export async function sendTestEmails(env: Env, admin: User): Promise<number> {
  const name = admin.name || "there";
  const renews = now() + 365 * 86_400;
  const p = await getPrices(env);
  const mails: Email[] = [
    signInEmail(env, "482913", 10),
    welcomeEmail(env, name),
    proStartedEmail(env, name, "yearly", renews, p.pro_yearly),
    passStartedEmail(env, name, 3, now() + 92 * 86_400, false),
    passEndingEmail(env, name, now() + 7 * 86_400),
    founderEmail(env, name, 12, p.founder, await foundingPlaces(env)),
    renewalSoonEmail(env, name, now() + 7 * 86_400, p.pro_yearly),
    proEndedEmail(env, name),
    priceChangeEmail(env, name, "monthly", p.pro_monthly, p.pro_monthly + 200, true, now() + 30 * 86_400),
  ];
  let sent = 0;
  for (const mail of mails) {
    if (await sendEmail(env, admin.email, { ...mail, subject: `[Test] ${mail.subject}` })) sent++;
    await new Promise((r) => setTimeout(r, 600)); // Resend allows about 2 emails a second
  }
  return sent;
}
