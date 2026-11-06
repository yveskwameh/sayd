// Account actions from the admin dashboard (phase 2, Yves, 6 Nov 2026). The dashboard asks for a reason and writes
// every action to admin_audit; the change itself happens here, so plan, Polar and email logic stays in one place.

import { emailChangedEmail, sendEmail } from "./emails";
import type { Env, User } from "./env";
import { cancelSubscriptionNow } from "./polar";
import { isoWeek, looksLikeEmail, now } from "./util";

/**
 * Deletes everything the server keeps about one person. A Pro subscription is cancelled in Polar first (straight
 * away, so nobody is charged again); if Polar can't be reached this throws and nothing is deleted.
 * Used by the app's Delete account (DELETE /v1/me) and by the dashboard.
 */
export async function deleteAccount(env: Env, user: User): Promise<void> {
  if (user.plan === "pro" && user.subscription_id) {
    await cancelSubscriptionNow(env, user.subscription_id);
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM counted WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM usage WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM ai_user_daily WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM price_moves WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM email_codes WHERE email = ?").bind(user.email),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
  ]);
}

export type UserAction =
  | { action: "comp"; until: number | null }
  | { action: "uncomp" }
  | { action: "words"; words: number }
  | { action: "edit"; name?: string; email?: string }
  | { action: "signout" }
  | { action: "suspend" }
  | { action: "unsuspend" }
  | { action: "delete" };

export type ActionResult = { ok: true; email: string; detail: Record<string, unknown> } | { error: string };

/** Runs one action on one account. Returns what changed (for the audit log) or { error } in plain words. */
export async function userAction(env: Env, id: string, a: UserAction): Promise<ActionResult> {
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<User & { suspended_at: number | null; comped: number; comp_until: number | null }>();
  if (!user) return { error: "This account no longer exists." };
  const t = now();

  switch (a.action) {
    case "comp": {
      if (user.plan === "founder") return { error: "Founding members already have Pro for life." };
      if (user.plan === "pro" && user.subscription_id) return { error: "This person already pays for Pro." };
      if (a.until !== null && (!Number.isFinite(a.until) || a.until <= t)) return { error: "Pick a date in the future." };
      await env.DB.prepare("UPDATE users SET plan = 'pro', billing = NULL, renews_at = NULL, ends_at = NULL, comped = 1, comp_until = ? WHERE id = ?")
        .bind(a.until, id)
        .run();
      return { ok: true, email: user.email, detail: { until: a.until, before: user.plan } };
    }
    case "uncomp": {
      if (!user.comped || user.subscription_id || user.plan !== "pro") return { error: "This person doesn't have free Pro from the dashboard." };
      await env.DB.prepare("UPDATE users SET plan = 'free', comped = 0, comp_until = NULL WHERE id = ?").bind(id).run();
      return { ok: true, email: user.email, detail: {} };
    }
    case "words": {
      const words = Math.round(a.words);
      if (!Number.isFinite(words) || words < 0 || words > 1_000_000) return { error: "Enter a number of words from 0." };
      const week = isoWeek();
      const before = await env.DB.prepare("SELECT words FROM usage WHERE user_id = ? AND week = ?").bind(id, week).first<{ words: number }>();
      await env.DB.prepare(
        "INSERT INTO usage (user_id, week, words) VALUES (?, ?, ?) ON CONFLICT(user_id, week) DO UPDATE SET words = excluded.words"
      )
        .bind(id, week, words)
        .run();
      return { ok: true, email: user.email, detail: { before: before?.words ?? 0, after: words, week } };
    }
    case "edit": {
      const name = a.name?.trim().replace(/\s+/g, " ");
      const email = a.email?.trim().toLowerCase();
      const detail: Record<string, unknown> = {};
      if (name !== undefined && name !== user.name) {
        if (!name || name.length > 80) return { error: "Names are 1 to 80 characters." };
        detail.name = { from: user.name, to: name };
      }
      if (email !== undefined && email !== user.email) {
        if (!looksLikeEmail(email)) return { error: "That doesn't look like an email address." };
        const taken = await env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first();
        if (taken) return { error: "Another Sayd account already uses that email." };
        detail.email = { from: user.email, to: email };
      }
      if (!detail.name && !detail.email) return { error: "Nothing changed." };
      const steps = [env.DB.prepare("UPDATE users SET name = ?, email = ? WHERE id = ?").bind(name ?? user.name, email ?? user.email, id)];
      if (detail.email) {
        // A new email means signing in again with it (a code to the new address, or Google), which confirms it.
        steps.push(env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id));
        steps.push(env.DB.prepare("DELETE FROM email_codes WHERE email IN (?, ?)").bind(user.email, email));
      }
      await env.DB.batch(steps);
      if (detail.email) {
        const n = name ?? user.name;
        await Promise.all([
          sendEmail(env, email!, emailChangedEmail(env, n, email!, user.email, true)),
          sendEmail(env, user.email, emailChangedEmail(env, n, email!, user.email, false)),
        ]);
      }
      return { ok: true, email: user.email, detail };
    }
    case "signout": {
      const r = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
      return { ok: true, email: user.email, detail: { sessions: r.meta.changes ?? 0 } };
    }
    case "suspend": {
      if (user.suspended_at) return { error: "This account is already suspended." };
      await env.DB.prepare("UPDATE users SET suspended_at = ? WHERE id = ?").bind(t, id).run();
      return { ok: true, email: user.email, detail: {} };
    }
    case "unsuspend": {
      if (!user.suspended_at) return { error: "This account isn't suspended." };
      await env.DB.prepare("UPDATE users SET suspended_at = NULL WHERE id = ?").bind(id).run();
      return { ok: true, email: user.email, detail: { since: user.suspended_at } };
    }
    case "delete": {
      try {
        await deleteAccount(env, user);
      } catch {
        return { error: "Polar couldn't cancel the Pro subscription, so nothing was deleted. Try again in a moment." };
      }
      console.log(JSON.stringify({ event: "account_deleted", by: "admin", plan: user.plan }));
      return { ok: true, email: user.email, detail: { plan: user.plan } };
    }
  }
}

/** Daily: free Pro from the dashboard ends on its date (people who started paying meanwhile keep their plan). */
export async function endExpiredComps(env: Env): Promise<number> {
  const r = await env.DB.prepare(
    "UPDATE users SET plan = 'free', comped = 0, comp_until = NULL WHERE comped = 1 AND comp_until IS NOT NULL AND comp_until <= ? AND plan = 'pro' AND subscription_id IS NULL"
  )
    .bind(now())
    .run()
    .catch(() => null);
  // Someone who bought Pro or became a founder while comped is no longer comped.
  await env.DB.prepare("UPDATE users SET comped = 0, comp_until = NULL WHERE comped = 1 AND (subscription_id IS NOT NULL OR plan <> 'pro')").run().catch(() => null);
  return r?.meta.changes ?? 0;
}
