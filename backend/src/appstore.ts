// Pro bought inside the iPhone app through the App Store (Yves, 20 Nov 2026). Apple's rule 3.1.1 needs in-app
// purchase to unlock Pro in the app, at the same prices as the website. The purchase belongs to the Sayd account, so
// Pro bought on iPhone works on Mac, Windows and Android too, like Pro bought on getsayd.xyz or Google Play.
//
// How it works (the same shape as play.ts):
// - App Store Connect: a subscription group "Sayd Pro" with APPSTORE_PRODUCT_MONTHLY and APPSTORE_PRODUCT_YEARLY,
//   and a non-consumable APPSTORE_PRODUCT_FOUNDER (Founding member, Pro for life).
// - The app buys with appAccountToken = accountToken(user id) (a UUID made from the Sayd user id), then sends the
//   transaction id here (POST /v1/billing/appstore). This Worker asks Apple's App Store Server API about it, ties it to
//   the account and gives the plan. Apple's answer comes over TLS straight from Apple, so its signed payloads are read
//   without checking their certificate chain.
// - users.subscription_id is "appstore:<originalTransactionId>", so Polar and Play never touch it.
// - Renewals, cancellations and refunds: the app sends its transactions again whenever it opens, and every 15 minutes
//   this Worker re-checks App Store subscriptions that are due. App Store Server Notifications can be added later.
// - The API key: App Store Connect › Users and Access › Integrations › In-App Purchase. Its id is APPSTORE_KEY_ID,
//   the issuer id is APPSTORE_ISSUER_ID, and the .p8 file is the GitHub secret APPSTORE_PRIVATE_KEY.
// - Apple doesn't let a seller cancel someone's App Store subscription, so deleting an account can't stop it. The app
//   says so on the Delete account page and links to the person's subscriptions.

import { AuthError } from "./auth";
import type { Env, User } from "./env";
import { now } from "./util";

export const APPSTORE_PREFIX = "appstore:";
export const isAppStoreSubscription = (id: string | null | undefined) => !!id && id.startsWith(APPSTORE_PREFIX);
export const APPSTORE_MANAGE_URL = "https://apps.apple.com/account/subscriptions";

const LIVE = "https://api.storekit.itunes.apple.com";
const SANDBOX = "https://api.storekit-sandbox.itunes.apple.com";
const bundle = (env: Env) => env.APPLE_APP_ID || "com.yveskwameh.sayd";

/** The UUID the app passes as appAccountToken: the first 16 bytes of SHA-256("sayd-account:" + user id). */
export async function accountToken(userId: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("sayd-account:" + userId))).slice(0, 16);
  const hex = [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// MARK: App Store Server API token (ES256, 20 minutes)

let cached: { token: string; until: number } | null = null;

const b64url = (bytes: Uint8Array | string) =>
  (typeof bytes === "string" ? btoa(bytes) : btoa(String.fromCharCode(...bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function pemToDer(pem: string): ArrayBuffer {
  const bin = atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

async function apiToken(env: Env): Promise<string> {
  const t = now();
  if (cached && cached.until > t + 60) return cached.token;
  if (!env.APPSTORE_PRIVATE_KEY || !env.APPSTORE_KEY_ID || !env.APPSTORE_ISSUER_ID) {
    throw new AuthError(503, "appstore_not_ready", "Buying in the app isn't ready yet. Try again later.");
  }
  const header = b64url(JSON.stringify({ alg: "ES256", kid: env.APPSTORE_KEY_ID, typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: env.APPSTORE_ISSUER_ID, iat: t, exp: t + 1200, aud: "appstoreconnect-v1", bid: bundle(env) }));
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(env.APPSTORE_PRIVATE_KEY), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${header}.${claims}`)));
  const token = `${header}.${claims}.${b64url(sig)}`;
  cached = { token, until: t + 1200 };
  return token;
}

/** Calls Apple, live first, then the sandbox (TestFlight and App Review buy in the sandbox), as Apple recommends. */
async function apple<T>(env: Env, path: string): Promise<{ status: number; json: T | null; sandbox: boolean }> {
  const bases = env.APPSTORE_API_URL ? [[env.APPSTORE_API_URL, false] as const] : ([[LIVE, false], [SANDBOX, true]] as const);
  let last = { status: 404, json: null as T | null, sandbox: false };
  for (const [base, sandbox] of bases) {
    const res = await fetch(`${base}${path}`, { headers: { authorization: `Bearer ${await apiToken(env)}` } });
    const text = await res.text();
    let json: T | null = null;
    try {
      json = text ? (JSON.parse(text) as T) : null;
    } catch {}
    if (res.status >= 500 || res.status === 401 || res.status === 403) {
      console.log(JSON.stringify({ event: "appstore_api_failed", status: res.status }));
      throw new AuthError(502, "appstore_unreachable", "Couldn't check the purchase with the App Store. Try again in a moment.");
    }
    last = { status: res.status, json, sandbox: sandbox || (env.APPSTORE_API_URL ? /sandbox/.test(text) : false) };
    if (res.status !== 404) return last;
  }
  return last;
}

/** Reads the payload of one of Apple's signed values (JWS). Trusted because it came straight from Apple's API. */
function payload<T>(jws: string | undefined): T | null {
  const p = jws?.split(".")[1];
  if (!p) return null;
  try {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)))) as T;
  } catch {
    return null;
  }
}

type Tx = {
  transactionId?: string;
  originalTransactionId?: string;
  productId?: string;
  bundleId?: string;
  appAccountToken?: string;
  expiresDate?: number;
  revocationDate?: number;
  environment?: string;
};
type Renewal = { autoRenewStatus?: number; autoRenewProductId?: string };
type Statuses = { data?: { lastTransactions?: { originalTransactionId?: string; status?: number; signedTransactionInfo?: string; signedRenewalInfo?: string }[] }[] };

// MARK: What Apple says

/**
 * What an App Store subscription means for the plan. Apple's status: 1 active, 2 expired, 3 billing retry,
 * 4 grace period, 5 revoked. Active and grace keep Pro; billing retry, expired and revoked end it.
 */
export function readStatus(env: Env, status: number, tx: Tx, renewal: Renewal | null) {
  const expires = tx.expiresDate ? Math.floor(tx.expiresDate / 1000) : null;
  const pro = (status === 1 || status === 4) && !tx.revocationDate;
  const billing: "monthly" | "yearly" = tx.productId === env.APPSTORE_PRODUCT_YEARLY ? "yearly" : "monthly";
  const autoRenew = renewal?.autoRenewStatus !== 0;
  return {
    outcome: pro ? "pro" : "free",
    billing,
    expires,
    renews: pro && autoRenew ? expires : null,
    ends: pro && !autoRenew ? expires : null,
    state: ["", "ACTIVE", "EXPIRED", "BILLING_RETRY", "GRACE", "REVOKED"][status] ?? "UNKNOWN",
  } as const;
}

// MARK: Tying a purchase to the account

type Row = { original_id: string; user_id: string; product_id: string; kind: string; state: string; expires_at: number | null };

async function saveRow(env: Env, r: { id: string; userId: string; productId: string; kind: "sub" | "founder"; state: string; expires: number | null; test: boolean }) {
  await env.DB.prepare(
    `INSERT INTO appstore_purchases (original_id, user_id, product_id, kind, state, expires_at, is_test, checked_at, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
     ON CONFLICT (original_id) DO UPDATE SET state = excluded.state, expires_at = excluded.expires_at,
       product_id = excluded.product_id, checked_at = excluded.checked_at`
  )
    .bind(r.id, r.userId, r.productId, r.kind, r.state, r.expires, r.test ? 1 : 0, now())
    .run();
}

async function applySubscription(env: Env, userId: string, originalId: string, status: number, tx: Tx, renewal: Renewal | null, test: boolean) {
  const s = readStatus(env, status, tx, renewal);
  await saveRow(env, { id: originalId, userId, productId: tx.productId ?? "", kind: "sub", state: s.state, expires: s.expires, test });
  const id = APPSTORE_PREFIX + originalId;
  if (s.outcome === "pro") {
    await env.DB.prepare(
      `UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'pro' END,
       billing = ?, renews_at = ?, ends_at = ?, subscription_id = ? WHERE id = ?`
    )
      .bind(s.billing, s.renews, s.ends, id, userId)
      .run();
    return "pro";
  }
  await env.DB.prepare(
    `UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL, ends_at = NULL
     WHERE id = ? AND subscription_id = ?`
  )
    .bind(userId, id)
    .run();
  return "free";
}

/**
 * A purchase from the iPhone app: { transactionId }. Checks it with Apple, ties it to this account and gives the plan.
 * Safe to send again (the app sends its transactions every time it opens, and Restore sends them all).
 * Returns "pro", "founder" or "free".
 */
export async function verifyAppStorePurchase(env: Env, user: User, transactionId: string): Promise<string> {
  if (!/^\d{1,30}$/.test(transactionId)) throw new AuthError(400, "bad_request", "Send the App Store transaction id.");
  const { status, json, sandbox } = await apple<{ signedTransactionInfo?: string }>(env, `/inApps/v1/transactions/${transactionId}`);
  const tx = payload<Tx>(json?.signedTransactionInfo);
  if (status !== 200 || !tx?.originalTransactionId || !tx.productId) throw new AuthError(400, "bad_purchase", "The App Store doesn't know this purchase.");
  if (tx.bundleId && tx.bundleId !== bundle(env)) throw new AuthError(400, "bad_purchase", "That purchase isn't for Sayd.");
  const test = sandbox || tx.environment === "Sandbox";
  const original = tx.originalTransactionId;

  const known = await env.DB.prepare("SELECT * FROM appstore_purchases WHERE original_id = ?").bind(original).first<Row>();
  const mine = await accountToken(user.id);
  const otherAccount = (known && known.user_id !== user.id) || (tx.appAccountToken && tx.appAccountToken.toLowerCase() !== mine);
  if (otherAccount) {
    throw new AuthError(409, "other_account", "This App Store purchase belongs to another Sayd account. Sign in with that account to use it.");
  }

  if (env.APPSTORE_PRODUCT_FOUNDER && tx.productId === env.APPSTORE_PRODUCT_FOUNDER) {
    const refunded = !!tx.revocationDate;
    await saveRow(env, { id: original, userId: user.id, productId: tx.productId, kind: "founder", state: refunded ? "REVOKED" : "PURCHASED", expires: null, test });
    if (refunded) {
      await env.DB.prepare("UPDATE users SET plan = 'free' WHERE id = ? AND plan = 'founder' AND founder_order_id = ?").bind(user.id, APPSTORE_PREFIX + original).run();
      return "free";
    }
    await env.DB.prepare(
      `UPDATE users SET plan = 'founder', billing = NULL, renews_at = NULL, ends_at = NULL,
       founder_seat = COALESCE(founder_seat, (SELECT COUNT(*) FROM users WHERE plan = 'founder' AND is_test = 0 AND id != ?1) + 1),
       founder_order_id = ?2 WHERE id = ?1`
    )
      .bind(user.id, APPSTORE_PREFIX + original)
      .run();
    return "founder";
  }

  if (tx.productId !== env.APPSTORE_PRODUCT_MONTHLY && tx.productId !== env.APPSTORE_PRODUCT_YEARLY) {
    throw new AuthError(400, "bad_purchase", "Sayd doesn't sell that product.");
  }
  return checkSubscription(env, user.id, original, test);
}

/** Asks Apple for the subscription's latest state and applies it. */
async function checkSubscription(env: Env, userId: string, original: string, test: boolean): Promise<string> {
  const { status, json } = await apple<Statuses>(env, `/inApps/v1/subscriptions/${original}`);
  const last = json?.data?.flatMap((g) => g.lastTransactions ?? []).find((t) => t.originalTransactionId === original);
  const tx = payload<Tx>(last?.signedTransactionInfo);
  if (status !== 200 || !last?.status || !tx) {
    await env.DB.prepare("UPDATE appstore_purchases SET state = 'EXPIRED', checked_at = ? WHERE original_id = ?").bind(now(), original).run();
    await env.DB.prepare(
      "UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL, ends_at = NULL WHERE id = ? AND subscription_id = ?"
    ).bind(userId, APPSTORE_PREFIX + original).run();
    return "free";
  }
  return applySubscription(env, userId, original, last.status, tx, payload<Renewal>(last.signedRenewalInfo), test);
}

/**
 * Every 15 minutes: App Store subscriptions whose paid time has run out (or runs out within 10 minutes) are checked
 * again, so renewals move the date on and cancellations, billing problems and refunds end Pro. At most 25 a run,
 * each checked at most once an hour.
 */
export async function recheckAppStoreSubscriptions(env: Env): Promise<number> {
  if (!env.APPSTORE_PRIVATE_KEY || !env.APPSTORE_PRODUCT_MONTHLY) return 0;
  const t = now();
  const due = await env.DB.prepare(
    `SELECT original_id, user_id, is_test FROM appstore_purchases
     WHERE kind = 'sub' AND state NOT IN ('EXPIRED', 'REVOKED')
     AND expires_at IS NOT NULL AND expires_at <= ? AND checked_at <= ? ORDER BY expires_at LIMIT 25`
  )
    .bind(t + 600, t - 3600)
    .all<{ original_id: string; user_id: string; is_test: number }>();
  let n = 0;
  for (const r of due.results ?? []) {
    try {
      await checkSubscription(env, r.user_id, r.original_id, !!r.is_test);
      n++;
    } catch {
      await env.DB.prepare("UPDATE appstore_purchases SET checked_at = ? WHERE original_id = ?").bind(t, r.original_id).run();
    }
  }
  return n;
}
