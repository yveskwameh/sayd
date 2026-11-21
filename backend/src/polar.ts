// Payments with Polar (merchant of record: Polar sells Sayd, charges the card and handles sales tax and VAT).
// - The app asks for a checkout (/v1/billing/checkout). The Worker creates a Polar checkout session for that person,
//   with external_customer_id = the Sayd user id set here on the server, so nobody can pay for someone else's account,
//   and sends back Polar's checkout address. After paying, Polar sends the buyer to getsayd.xyz/checkout/success.
// - Polar tells us when someone subscribes, renews, cancels or buys the founding offer (the webhook below).
// - Pro members manage or cancel their subscription in Polar's customer portal (/v1/billing/portal).
// POLAR_ENV is "sandbox" (test cards, no real money) until Polar approves Sayd, then "live".

import { playManageUrl } from "./play";
import { foundingPlaces } from "./founding";
import { AuthError } from "./auth";
import { COUNTED_FOUNDER } from "./founders";
import type { Env, User } from "./env";
import { daysLeft, grantPass, monthsFor, passProduct, passRunning, refundPass, type PassKind } from "./passes";
import { now, safeEqual } from "./util";

/** The launch number of founding places. The live number is a setting the owner changes (founding.ts). */
export const FOUNDING_SEATS = 500;

// Every request and webhook uses this API version, so Polar's future changes don't surprise us.
const API_VERSION = "2027-01";

const unavailable = () => new AuthError(502, "billing_failed", "Couldn't reach the payment service. Try again in a moment.");

function apiBase(env: Env): string {
  return env.POLAR_ENV === "live" ? "https://api.polar.sh" : "https://sandbox-api.polar.sh";
}

/** Calls Polar's API with the server-side token. Logs only the route and status, never names or emails. */
export async function polar<T>(env: Env, method: string, path: string, body?: unknown, allow404 = false): Promise<T | null> {
  if (!env.POLAR_ACCESS_TOKEN) throw new AuthError(503, "billing_not_set_up", "Upgrading opens soon.");
  const res = await fetch(apiBase(env) + path, {
    method,
    headers: {
      authorization: `Bearer ${env.POLAR_ACCESS_TOKEN}`,
      "content-type": "application/json",
      accept: "application/json",
      "polar-version": API_VERSION,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw unavailable();
  });
  if (allow404 && res.status === 404) return null;
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    console.log(JSON.stringify({ event: "polar_api", route: path.split("/")[2], status: res.status, code: json.error }));
    // The admin dashboard shows which part Polar refused and why (status and Polar's error code, never data).
    throw Object.assign(unavailable(), { polarStatus: res.status, polarCode: json.error ?? null, polarRoute: path.split("/")[2] });
  }
  return json;
}

/** Stops a Pro subscription straight away, so nobody is charged after deleting their account. */
export async function cancelSubscriptionNow(env: Env, subscriptionId: string): Promise<void> {
  // Revoke = end now. A subscription that's already gone (404) is fine too.
  await polar(env, "DELETE", `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, undefined, true);
}

export async function foundersTaken(env: Env): Promise<number> {
  // Test accounts and founders without a paid Polar order don't take a founding place (Yves, 6 Nov 2026).
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE ${COUNTED_FOUNDER}`).first<{ n: number }>();
  return row?.n ?? 0;
}

export type CheckoutKind = "monthly" | "yearly" | "founder" | PassKind;

/** Starts a purchase and returns Polar's checkout address to open in the browser. */
export async function startCheckout(env: Env, user: User, kind: CheckoutKind): Promise<string> {
  const isPass = kind === "pass3" || kind === "pass12";
  const product = isPass
    ? passProduct(env, kind)
    : { monthly: env.POLAR_PRODUCT_MONTHLY, yearly: env.POLAR_PRODUCT_YEARLY, founder: env.POLAR_PRODUCT_FOUNDER }[kind];
  if (!product) throw new AuthError(503, "billing_not_set_up", isPass ? "Pro passes open soon." : "Upgrading opens soon.");
  if (user.plan === "founder") throw new AuthError(409, "already_pro", "You're a founding member, so Pro is yours for life.");
  const onPass = passRunning(user);
  // Pro from a running plan (not a pass) can't buy Pro again; a pass can be extended with another pass.
  if (kind !== "founder" && user.plan === "pro" && !onPass) throw new AuthError(409, "already_pro", "You're already on Pro.");
  if (isPass && onPass && daysLeft(user) > 400) throw new AuthError(409, "pass_too_long", "Your pass already runs for more than a year. Buy another one closer to the end.");
  if (kind === "founder") {
    const places = await foundingPlaces(env);
    if ((await foundersTaken(env)) >= places) throw new AuthError(409, "sold_out", `All ${places.toLocaleString("en-US")} founding member places are taken.`);
  }
  // Starting a plan while a pass runs: a free trial until the pass ends, so the first charge waits (Yves, 7 Nov 2026).
  const trialDays = !isPass && kind !== "founder" && onPass ? Math.min(daysLeft(user), 1000) : 0;

  const site = env.SITE_URL || "https://getsayd.xyz";
  const checkout = await polar<{ url: string }>(env, "POST", "/v1/checkouts/", {
    products: [product],
    // Ties the purchase to this Sayd account. Polar fills in the email and locks it on the checkout page.
    external_customer_id: user.id,
    customer_email: user.email,
    customer_name: user.name || undefined,
    metadata: { user_id: user.id },
    success_url: `${site}/checkout/success?checkout_id={CHECKOUT_ID}`,
    return_url: `${site}/pricing`,
    ...(trialDays > 0 ? { allow_trial: true, trial_interval: "day", trial_interval_count: trialDays } : { allow_trial: false }),
  });
  return checkout!.url;
}

/** Undoes a cancellation that hasn't taken effect yet, so Pro renews again. Returns the new renewal date. */
export async function resumeSubscription(env: Env, user: User): Promise<number | null> {
  if (user.subscription_id?.startsWith("appstore:")) throw new AuthError(409, "on_app_store", "Your Pro is through the App Store. Turn renewal back on in your iPhone's Settings, under your name, then Subscriptions.");
  if (user.subscription_id?.startsWith("play:")) throw new AuthError(409, "on_google_play", "Your Pro is through Google Play. Turn renewal back on in Google Play, under Payments and subscriptions.");
  if (!user.subscription_id || !user.ends_at) throw new AuthError(409, "nothing_to_resume", "Your plan isn't set to end.");
  const reply = await polar<{ current_period_end?: string | null }>(env, "PATCH", `/v1/subscriptions/${user.subscription_id}`, {
    cancel_at_period_end: false,
  });
  const renews = toUnix(reply?.current_period_end);
  await env.DB.prepare("UPDATE users SET ends_at = NULL, renews_at = ? WHERE id = ?").bind(renews, user.id).run();
  return renews;
}

/** A short-lived link to Polar's customer portal: change card, see invoices, cancel. */
export async function portalLink(env: Env, user: User): Promise<string> {
  // Pro bought on Android is managed in Google Play, not Polar.
  if (user.subscription_id?.startsWith("play:")) return playManageUrl(env);
  // Pro bought on iPhone is managed in the App Store.
  if (user.subscription_id?.startsWith("appstore:")) return "https://apps.apple.com/account/subscriptions";
  if (user.plan === "free" && !user.subscription_id) throw new AuthError(409, "no_billing", "There's no subscription on this account yet.");
  const reply = await polar<{ customer_portal_url: string }>(env, "POST", "/v1/customer-sessions/", {
    external_customer_id: user.id,
    return_url: env.SITE_URL || "https://getsayd.xyz",
  });
  return reply!.customer_portal_url;
}

// MARK: Webhook

function base64ToBytes(text: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmacBase64(key: Uint8Array, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(message)));
  return btoa(String.fromCharCode(...sig));
}

/**
 * Checks Polar's Standard Webhooks signature: HMAC-SHA256 of "id.timestamp.body", base64, in
 * `webhook-signature: v1,<sig> [v1,<sig>...]`. New secrets (from 8 Sep 2026) use the base64 part after
 * "whsec_" as the key; older ones used the whole secret's bytes. Both are tried, as Polar's SDKs do.
 */
export async function verifyPolar(
  env: Env,
  rawBody: string,
  headers: { id?: string; timestamp?: string; signature?: string }
): Promise<boolean> {
  const secret = env.POLAR_WEBHOOK_SECRET;
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
  const ts = Number(headers.timestamp);
  if (!ts || Math.abs(now() - ts) > 300) return false;
  const message = `${headers.id}.${headers.timestamp}.${rawBody}`;
  const keys: Uint8Array[] = [];
  const standard = base64ToBytes(secret.startsWith("whsec_") ? secret.slice(6) : secret);
  if (standard) keys.push(standard);
  keys.push(new TextEncoder().encode(secret));
  const given = headers.signature.split(" ").map((part) => part.split(",")[1]).filter(Boolean);
  for (const key of keys) {
    const expected = await hmacBase64(key, message);
    if (given.some((sig) => safeEqual(expected, sig))) return true;
  }
  return false;
}

export type PolarEvent = {
  type: string;
  data: {
    id: string;
    status?: string;
    product_id?: string | null;
    subscription_id?: string | null;
    billing_reason?: string;
    current_period_end?: string | null;
    cancel_at_period_end?: boolean;
    ends_at?: string | null;
    amount?: number | null;           // subscriptions: what this person pays each period, in cents
    net_amount?: number | null;       // orders: paid after discounts, before tax, in cents
    metadata?: { user_id?: string; gift_id?: string; kind?: string } | null;
    customer?: { external_id?: string | null; email?: string | null } | null;
  };
};

function toUnix(iso?: string | null): number | null {
  return iso ? Math.floor(Date.parse(iso) / 1000) : null;
}

/** Which Sayd account an event is about: the id we set at checkout, or (checkout links) the buyer's email. */
export async function userIdFor(env: Env, event: PolarEvent): Promise<string | null> {
  const id = event.data.customer?.external_id || event.data.metadata?.user_id;
  if (id) return id;
  const email = event.data.customer?.email?.trim().toLowerCase();
  if (!email) return null;
  const row = await env.DB.prepare("SELECT id FROM users WHERE lower(email) = ?").bind(email).first<{ id: string }>();
  return row?.id ?? null;
}

export async function handlePolar(env: Env, event: PolarEvent, userId: string | null): Promise<string> {
  if (!userId) return "ignored: no user";
  const d = event.data;

  // Founding member: a one-time purchase, Pro for life.
  if (event.type === "order.paid" && env.POLAR_PRODUCT_FOUNDER && d.product_id === env.POLAR_PRODUCT_FOUNDER) {
    // The founding place number is given once, in order of purchase, and kept if the webhook comes again.
    await env.DB.prepare(
      `UPDATE users SET plan = 'founder', billing = NULL, renews_at = NULL, ends_at = NULL,
       founder_seat = COALESCE(founder_seat, (SELECT COUNT(*) FROM users WHERE plan = 'founder' AND is_test = 0 AND id != ?1) + 1),
       price_cents = COALESCE(?2, price_cents), founder_order_id = ?3 WHERE id = ?1`
    ).bind(userId, typeof d.net_amount === "number" ? d.net_amount : null, d.id).run();
    return "founder";
  }

  // Pro passes: months added once per paid order, taken back on a full refund.
  const passMonths = monthsFor(env, d.product_id);
  if (passMonths && (event.type === "order.paid" || event.type === "order.refunded")) {
    const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<User>();
    if (!user) return "ignored: no user";
    if (event.type === "order.paid") return grantPass(env, user, String(d.id), passMonths, typeof d.net_amount === "number" ? d.net_amount : null);
    if (d.status === "refunded") return refundPass(env, user, String(d.id));
    return "ignored: partial refund";
  }

  // A refunded founding purchase gives the place back (Refunds policy). Pro refunds end through the subscription events.
  if (event.type === "order.refunded" && env.POLAR_PRODUCT_FOUNDER && d.product_id === env.POLAR_PRODUCT_FOUNDER && d.status === "refunded") {
    await env.DB.prepare("UPDATE users SET plan = 'free' WHERE id = ? AND plan = 'founder'").bind(userId).run();
    return "free";
  }

  // A fully refunded Pro payment ends Pro straight away (Refunds policy) and stops the subscription,
  // because a refund in Polar leaves it running and it would charge again. Partial refunds change nothing.
  if (event.type === "order.refunded" && d.status === "refunded" && d.subscription_id) {
    if (env.POLAR_ACCESS_TOKEN) await cancelSubscriptionNow(env, d.subscription_id);
    const ended = await env.DB.prepare(
      "UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL, ends_at = NULL WHERE id = ? AND subscription_id = ?"
    )
      .bind(userId, d.subscription_id)
      .run();
    return ended.meta.changes ? "free" : "ignored: other subscription";
  }

  if (event.type.startsWith("subscription.")) {
    const status = d.status;
    // past_due keeps Pro while Polar retries the payment; Polar ends the subscription if the retries fail.
    if (status === "active" || status === "trialing" || status === "past_due") {
      const billing = env.POLAR_PRODUCT_YEARLY && d.product_id === env.POLAR_PRODUCT_YEARLY ? "yearly" : "monthly";
      // Cancelled in the portal: Polar keeps it active until the paid period ends.
      const ends = d.cancel_at_period_end ? toUnix(d.ends_at) ?? toUnix(d.current_period_end) : null;
      const renews = ends ? null : toUnix(d.current_period_end);
      // A founding member keeps "founder" even if they also subscribe.
      await env.DB.prepare(
        `UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'pro' END,
         billing = ?, renews_at = ?, ends_at = ?, subscription_id = ?, price_cents = COALESCE(?, price_cents) WHERE id = ?`
      )
        .bind(billing, renews, ends, d.id, typeof d.amount === "number" ? d.amount : null, userId)
        .run();
      return "pro";
    }
    if (status === "canceled" || status === "unpaid" || status === "incomplete_expired" || status === "paused") {
      await env.DB.prepare(
        "UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL, ends_at = NULL WHERE id = ? AND subscription_id = ?"
      )
        .bind(userId, d.id)
        .run();
      return "free";
    }
  }
  return "ignored";
}
