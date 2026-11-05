// When Sayd sends its own emails (approved by Yves, 5 Nov 2026). The emails themselves are in emails.ts.
// Polar sends receipts, invoices and failed-payment emails itself, so Sayd never does.
// Every send here is best effort: a failed email never breaks a sign-in, a payment or the daily job.

import { needsName } from "./auth";
import { type Email, founderEmail, proEndedEmail, proStartedEmail, renewalSoonEmail, sendEmail, signInEmail, welcomeEmail } from "./emails";
import type { Env, User } from "./env";
import { foundersTaken } from "./polar";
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
    await sendEmail(env, after.email, founderEmail(env, after.name, after.founder_seat ?? Math.max(1, await foundersTaken(env))));
  } else if (outcome === "pro" && before.plan === "free" && after.plan === "pro" && after.renews_at) {
    await sendEmail(env, after.email, proStartedEmail(env, after.name, after.billing === "yearly" ? "yearly" : "monthly", after.renews_at));
  } else if (outcome === "free" && before.plan === "pro" && after.plan === "free") {
    await sendEmail(env, after.email, proEndedEmail(env, after.name));
  }
}

/** Daily: a reminder about 7 days before a yearly plan renews, once per renewal. */
export async function sendRenewalReminders(env: Env): Promise<number> {
  const t = now();
  const due = await env.DB.prepare(
    `SELECT * FROM users WHERE plan = 'pro' AND billing = 'yearly' AND renews_at > ? AND renews_at <= ?
     AND (renewal_reminded_for IS NULL OR renewal_reminded_for != renews_at)`
  )
    .bind(t + 5 * 86_400, t + 7 * 86_400)
    .all<User>();
  let sent = 0;
  for (const user of due.results ?? []) {
    const claimed = await env.DB.prepare(
      "UPDATE users SET renewal_reminded_for = renews_at WHERE id = ? AND (renewal_reminded_for IS NULL OR renewal_reminded_for != renews_at)"
    )
      .bind(user.id)
      .run();
    if (claimed.meta.changes && user.renews_at && (await sendEmail(env, user.email, renewalSoonEmail(env, user.name, user.renews_at)))) sent++;
  }
  return sent;
}

/** Admin only: one of every email, marked [Test], to the admin's own address. Returns how many went out. */
export async function sendTestEmails(env: Env, admin: User): Promise<number> {
  const name = admin.name || "there";
  const renews = now() + 365 * 86_400;
  const mails: Email[] = [
    signInEmail(env, "482913", 10),
    welcomeEmail(env, name),
    proStartedEmail(env, name, "yearly", renews),
    founderEmail(env, name, 12),
    renewalSoonEmail(env, name, now() + 7 * 86_400),
    proEndedEmail(env, name),
  ];
  let sent = 0;
  for (const mail of mails) {
    if (await sendEmail(env, admin.email, { ...mail, subject: `[Test] ${mail.subject}` })) sent++;
    await new Promise((r) => setTimeout(r, 600)); // Resend allows about 2 emails a second
  }
  return sent;
}
