// Pro bought inside the Android app through Google Play's billing (Yves, 20 Nov 2026).
// Google Play's payments policy doesn't let the Play version send people to the website to pay, so the Play build
// sells Pro through Play. The purchase still belongs to the Sayd account: Pro bought on Android works on Mac and
// Windows too, the same as Pro bought on getsayd.xyz.
//
// How it works:
// - Play Console: one subscription, PLAY_PRODUCT_PRO, with two base plans, "monthly" and "yearly", and one
//   one-time product, PLAY_PRODUCT_FOUNDER (Founding member, Pro for life).
// - The app buys with the Sayd user id as Play's obfuscatedAccountId, then sends the purchase token here
//   (POST /v1/billing/play). This Worker checks the token with the Google Play Developer API, ties it to the account,
//   gives Pro and acknowledges the purchase (Play refunds purchases that aren't acknowledged within 3 days).
// - users.subscription_id is "play:<token>", so Polar's webhook, price moves and portal never touch it.
// - Renewals, cancellations and refunds: the app sends its purchases again whenever it opens, and every 15 minutes
//   this Worker re-checks Play subscriptions that are due (play_purchases.expires_at). No Pub/Sub topic is needed,
//   so no Google Cloud billing account. Real-time notifications can be added later as a faster path.
// - The service account's JSON key is the PLAY_SERVICE_ACCOUNT secret. It needs, in Play Console › Users and
//   permissions, "View financial data" and "Manage orders and subscriptions" for Sayd.

import { AuthError } from "./auth";
import type { Env, User } from "./env";
import { now } from "./util";

export const PLAY_PREFIX = "play:";
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";

const apiBase = (env: Env) => (env.PLAY_API_URL || "https://androidpublisher.googleapis.com").replace(/\/$/, "");
const pkg = (env: Env) => env.PLAY_PACKAGE || "com.yveskwameh.sayd";

export const isPlaySubscription = (id: string | null | undefined) => !!id && id.startsWith(PLAY_PREFIX);
const tokenOf = (subscriptionId: string) => subscriptionId.slice(PLAY_PREFIX.length);

// MARK: Google access token (a service account JWT, RS256)

type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };
let cached: { token: string; until: number } | null = null;

function b64url(bytes: Uint8Array | string): string {
  const s = typeof bytes === "string" ? btoa(bytes) : btoa(String.fromCharCode(...bytes));
  return s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function serviceAccount(env: Env): ServiceAccount {
  if (!env.PLAY_SERVICE_ACCOUNT) throw new AuthError(503, "play_not_ready", "Buying in the app isn't ready yet. Try again later.");
  try {
    const sa = JSON.parse(env.PLAY_SERVICE_ACCOUNT) as ServiceAccount;
    if (!sa.client_email || !sa.private_key) throw new Error("missing fields");
    return sa;
  } catch {
    throw new AuthError(503, "play_not_ready", "Buying in the app isn't ready yet. Try again later.");
  }
}

async function accessToken(env: Env): Promise<string> {
  const t = now();
  if (cached && cached.until > t + 60) return cached.token;
  const sa = serviceAccount(env);
  const tokenUrl = env.PLAY_TOKEN_URL || sa.token_uri || "https://oauth2.googleapis.com/token";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: tokenUrl, iat: t, exp: t + 3600 }));
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`)));
  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${b64url(sig)}` }),
  });
  if (!res.ok) {
    console.log(JSON.stringify({ event: "play_token_failed", status: res.status }));
    throw new AuthError(502, "play_unreachable", "Couldn't reach Google Play. Try again in a moment.");
  }
  const json = (await res.json()) as { access_token: string; expires_in?: number };
  cached = { token: json.access_token, until: t + (json.expires_in ?? 3600) };
  return json.access_token;
}

async function play<T>(env: Env, method: string, path: string, body?: unknown): Promise<{ status: number; json: T | null }> {
  const res = await fetch(`${apiBase(env)}/androidpublisher/v3/applications/${pkg(env)}${path}`, {
    method,
    headers: { authorization: `Bearer ${await accessToken(env)}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: T | null = null;
  try {
    json = text ? (JSON.parse(text) as T) : null;
  } catch {}
  if (res.status >= 500 || res.status === 401 || res.status === 403) {
    console.log(JSON.stringify({ event: "play_api_failed", status: res.status, path: path.replace(/tokens\/[^/:]+/, "tokens/…") }));
    throw new AuthError(502, "play_unreachable", "Couldn't check the purchase with Google Play. Try again in a moment.");
  }
  return { status: res.status, json };
}

// MARK: What Play says

type SubV2 = {
  subscriptionState?: string;
  latestOrderId?: string;
  etag?: string;
  linkedPurchaseToken?: string;
  acknowledgementState?: string;
  testPurchase?: object;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: {
    productId?: string;
    expiryTime?: string;
    autoRenewingPlan?: { autoRenewEnabled?: boolean; recurringPrice?: { currencyCode?: string; units?: string; nanos?: number } };
    offerDetails?: { basePlanId?: string };
    latestSuccessfulOrderId?: string;
  }[];
};

type ProductPurchase = {
  purchaseState?: number; // 0 purchased, 1 cancelled (refunded), 2 pending
  acknowledgementState?: number; // 0 not yet, 1 acknowledged
  orderId?: string;
  obfuscatedExternalAccountId?: string;
  purchaseType?: number; // 0 test (licence testers)
};

const toUnix = (iso?: string) => (iso ? Math.floor(Date.parse(iso) / 1000) : null);

/** What a Play subscription means for the plan. */
export function readSubscription(sub: SubV2, at = now()) {
  const item = sub.lineItems?.[0];
  const expires = toUnix(item?.expiryTime);
  const state = sub.subscriptionState ?? "";
  const billing: "monthly" | "yearly" = item?.offerDetails?.basePlanId === "yearly" ? "yearly" : "monthly";
  const autoRenew = item?.autoRenewingPlan?.autoRenewEnabled !== false;
  // Active and grace period keep Pro (Play is retrying the payment in grace). Cancelled keeps it until the paid time
  // runs out. Hold, paused, expired and an abandoned pending purchase end it.
  let outcome: "pro" | "free" | "pending";
  if (state === "SUBSCRIPTION_STATE_ACTIVE" || state === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD") outcome = "pro";
  else if (state === "SUBSCRIPTION_STATE_CANCELED") outcome = expires && expires > at ? "pro" : "free";
  else if (state === "SUBSCRIPTION_STATE_PENDING") outcome = "pending";
  else outcome = "free";
  const ends = outcome === "pro" && (!autoRenew || state === "SUBSCRIPTION_STATE_CANCELED") ? expires : null;
  const renews = outcome === "pro" && !ends ? expires : null;
  return { outcome, billing, expires, renews, ends, state, test: !!sub.testPurchase, account: sub.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null };
}

// MARK: Tying a purchase to the account

type Row = { token: string; user_id: string; product_id: string; kind: string; state: string; expires_at: number | null };

async function rowFor(env: Env, token: string) {
  return env.DB.prepare("SELECT * FROM play_purchases WHERE token = ?").bind(token).first<Row>();
}

async function saveRow(env: Env, r: { token: string; userId: string; productId: string; kind: "sub" | "founder"; state: string; expires: number | null; test: boolean; orderId?: string | null }) {
  await env.DB.prepare(
    `INSERT INTO play_purchases (token, user_id, product_id, kind, state, expires_at, is_test, checked_at, created_at, order_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?9)
     ON CONFLICT (token) DO UPDATE SET state = excluded.state, expires_at = excluded.expires_at, checked_at = excluded.checked_at,
       order_id = COALESCE(excluded.order_id, play_purchases.order_id)`
  )
    .bind(r.token, r.userId, r.productId, r.kind, r.state, r.expires, r.test ? 1 : 0, now(), r.orderId ?? null)
    .run();
}

/** The newest order of a subscription (Play keeps the old top-level field for older purchases). */
const latestOrder = (sub: SubV2) => sub.lineItems?.[0]?.latestSuccessfulOrderId || sub.latestOrderId || null;

/** Applies a checked subscription to the account it belongs to. Returns "pro", "free" or "pending". */
async function applySubscription(env: Env, userId: string, token: string, productId: string, sub: SubV2): Promise<string> {
  const s = readSubscription(sub);
  await saveRow(env, { token, userId, productId, kind: "sub", state: s.state, expires: s.expires, test: s.test, orderId: latestOrder(sub) });
  // An upgrade, a resubscribe or a plan change gives a new token; the old one stops counting.
  if (sub.linkedPurchaseToken && sub.linkedPurchaseToken !== token) {
    await env.DB.prepare("UPDATE play_purchases SET state = 'REPLACED' WHERE token = ?").bind(sub.linkedPurchaseToken).run();
  }
  const id = PLAY_PREFIX + token;
  const old = sub.linkedPurchaseToken ? PLAY_PREFIX + sub.linkedPurchaseToken : id;
  if (s.outcome === "pro") {
    // A founding member stays a founding member. Price is what Play charges each period, in the buyer's currency,
    // so it isn't kept here (Play's own reports have it).
    await env.DB.prepare(
      `UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'pro' END,
       billing = ?, renews_at = ?, ends_at = ?, subscription_id = ? WHERE id = ?`
    )
      .bind(s.billing, s.renews, s.ends, id, userId)
      .run();
    return "pro";
  }
  if (s.outcome === "free") {
    await env.DB.prepare(
      `UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL, ends_at = NULL
       WHERE id = ? AND subscription_id IN (?, ?)`
    )
      .bind(userId, id, old)
      .run();
    return "free";
  }
  return "pending";
}

/**
 * A purchase from the Android app: { token, productId }. Checks it with Google Play, ties it to this account,
 * gives the plan and acknowledges it. Safe to send again (the app sends its purchases every time it opens).
 */
export async function verifyPlayPurchase(env: Env, user: User, token: string, productId: string): Promise<string> {
  if (!token || token.length > 2000 || !productId) throw new AuthError(400, "bad_request", "Send the purchase token and product.");
  const known = await rowFor(env, token);
  if (known && known.user_id !== user.id) {
    throw new AuthError(409, "other_account", "This Google Play purchase belongs to another Sayd account. Sign in with that account to use it.");
  }

  if (env.PLAY_PRODUCT_FOUNDER && productId === env.PLAY_PRODUCT_FOUNDER) {
    const { status, json: p } = await play<ProductPurchase>(env, "GET", `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`);
    if (status === 404 || status === 400 || !p) throw new AuthError(400, "bad_purchase", "Google Play doesn't know this purchase.");
    if (p.obfuscatedExternalAccountId && p.obfuscatedExternalAccountId !== user.id) {
      throw new AuthError(409, "other_account", "This Google Play purchase belongs to another Sayd account. Sign in with that account to use it.");
    }
    const state = p.purchaseState === 0 ? "PURCHASED" : p.purchaseState === 2 ? "PENDING" : "CANCELED";
    await saveRow(env, { token, userId: user.id, productId, kind: "founder", state, expires: null, test: p.purchaseType === 0, orderId: p.orderId ?? null });
    if (state === "PENDING") return "pending";
    if (state === "CANCELED") {
      await env.DB.prepare("UPDATE users SET plan = 'free' WHERE id = ? AND plan = 'founder' AND founder_order_id = ?").bind(user.id, PLAY_PREFIX + (p.orderId ?? token)).run();
      return "free";
    }
    await env.DB.prepare(
      `UPDATE users SET plan = 'founder', billing = NULL, renews_at = NULL, ends_at = NULL,
       founder_seat = COALESCE(founder_seat, (SELECT COUNT(*) FROM users WHERE plan = 'founder' AND is_test = 0 AND id != ?1) + 1),
       founder_order_id = ?2 WHERE id = ?1`
    )
      .bind(user.id, PLAY_PREFIX + (p.orderId ?? token))
      .run();
    // A Pro subscription bought before on Play is stopped, so a founding member isn't charged again.
    if (user.plan === "pro" && isPlaySubscription(user.subscription_id)) await cancelPlaySubscription(env, user.subscription_id!).catch(() => null);
    if (p.acknowledgementState === 0) {
      await play(env, "POST", `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:acknowledge`, {});
    }
    return "founder";
  }

  if (!env.PLAY_PRODUCT_PRO || productId !== env.PLAY_PRODUCT_PRO) throw new AuthError(400, "bad_purchase", "Sayd doesn't sell that product.");
  const { status, json: sub } = await play<SubV2>(env, "GET", `/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`);
  if (status === 404 || status === 400 || !sub) throw new AuthError(400, "bad_purchase", "Google Play doesn't know this purchase.");
  const s = readSubscription(sub);
  if (s.account && s.account !== user.id) {
    throw new AuthError(409, "other_account", "This Google Play purchase belongs to another Sayd account. Sign in with that account to use it.");
  }
  const outcome = await applySubscription(env, user.id, token, productId, sub);
  if (outcome === "pro" && sub.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING") {
    await play(env, "POST", `/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:acknowledge`, {});
  }
  return outcome;
}

/** Stops a Play subscription so it never charges again (account deletion). Pro ends with the account anyway. */
export async function cancelPlaySubscription(env: Env, subscriptionId: string): Promise<void> {
  const { status } = await play(env, "POST", `/purchases/subscriptionsv2/tokens/${encodeURIComponent(tokenOf(subscriptionId))}:cancel`, {
    cancellationContext: { cancellationType: "DEVELOPER_REQUESTED_STOP_PAYMENTS" },
  });
  // Already cancelled or expired is fine.
  if (status >= 400 && status !== 404 && status !== 410 && status !== 400) {
    throw new AuthError(502, "play_unreachable", "Couldn't stop the Google Play subscription. Try again in a moment.");
  }
}

/** Where a Play subscriber manages or cancels Pro: Google Play's own subscriptions page. */
export function playManageUrl(env: Env): string {
  const product = env.PLAY_PRODUCT_PRO ? `&sku=${encodeURIComponent(env.PLAY_PRODUCT_PRO)}` : "";
  return `https://play.google.com/store/account/subscriptions?package=${pkg(env)}${product}`;
}

/**
 * Every 15 minutes: Play subscriptions whose paid time has run out (or runs out within 10 minutes) are checked again,
 * so renewals move the date on and cancellations, holds and refunds end Pro. At most 25 a run, each checked at most
 * once an hour, so a Play outage can't pile up calls.
 */
export async function recheckPlaySubscriptions(env: Env): Promise<number> {
  if (!env.PLAY_SERVICE_ACCOUNT || !env.PLAY_PRODUCT_PRO) return 0;
  const t = now();
  const due = await env.DB.prepare(
    `SELECT token, user_id, product_id FROM play_purchases
     WHERE kind = 'sub' AND state NOT IN ('SUBSCRIPTION_STATE_EXPIRED', 'REPLACED', 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED')
     AND expires_at IS NOT NULL AND expires_at <= ? AND checked_at <= ? ORDER BY expires_at LIMIT 25`
  )
    .bind(t + 600, t - 3600)
    .all<{ token: string; user_id: string; product_id: string }>();
  let n = 0;
  for (const r of due.results ?? []) {
    try {
      const { status, json } = await play<SubV2>(env, "GET", `/purchases/subscriptionsv2/tokens/${encodeURIComponent(r.token)}`);
      if (status === 404 || status === 410 || !json) {
        // Play no longer knows it (too old): treat it as ended.
        await env.DB.prepare("UPDATE play_purchases SET state = 'SUBSCRIPTION_STATE_EXPIRED', checked_at = ? WHERE token = ?").bind(t, r.token).run();
        await env.DB.prepare(
          "UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL, ends_at = NULL WHERE id = ? AND subscription_id = ?"
        ).bind(r.user_id, PLAY_PREFIX + r.token).run();
      } else {
        await applySubscription(env, r.user_id, r.token, r.product_id, json);
      }
      n++;
    } catch {
      await env.DB.prepare("UPDATE play_purchases SET checked_at = ? WHERE token = ?").bind(t, r.token).run();
    }
  }
  return n;
}

// MARK: The admin dashboard's Billing card (Yves, 20 Nov 2026: manage Play Pro from the dashboard)

/** The account's newest Play subscription (the one users.subscription_id points to). */
async function currentSub(env: Env, user: User): Promise<{ token: string; sub: SubV2; productId: string }> {
  if (!isPlaySubscription(user.subscription_id)) throw new AuthError(400, "not_play", "This person doesn't pay through Google Play.");
  const token = tokenOf(user.subscription_id!);
  const row = await rowFor(env, token);
  const { status, json } = await play<SubV2>(env, "GET", `/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`);
  if (status >= 400 || !json) throw new AuthError(400, "bad_purchase", "Google Play no longer knows this subscription.");
  return { token, sub: json, productId: row?.product_id ?? env.PLAY_PRODUCT_PRO ?? "sayd_pro" };
}

/** Stops renewal. Pro stays until the paid time runs out, then ends by itself. */
export async function adminPlayCancel(env: Env, user: User): Promise<{ endsAt: number | null }> {
  const { token, productId } = await currentSub(env, user);
  await cancelPlaySubscription(env, user.subscription_id!);
  const again = await play<SubV2>(env, "GET", `/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`);
  if (again.json) await applySubscription(env, user.id, token, productId, again.json);
  const s = again.json ? readSubscription(again.json) : null;
  return { endsAt: s?.ends ?? s?.expires ?? null };
}

/** Refunds the latest payment in full and ends Pro now. A founding place bought on Play is refunded and taken back. */
export async function adminPlayRefund(env: Env, user: User): Promise<{ orderId: string | null }> {
  if (user.plan === "founder" && user.founder_order_id?.startsWith(PLAY_PREFIX)) {
    const orderId = user.founder_order_id.slice(PLAY_PREFIX.length);
    const { status } = await play(env, "POST", `/orders/${encodeURIComponent(orderId)}:refund?revoke=true`);
    if (status >= 400) throw new AuthError(502, "play_refused", "Google Play didn't refund this order. It may be older than 3 years or refunded already.");
    await env.DB.prepare("UPDATE play_purchases SET state = 'CANCELED' WHERE user_id = ? AND kind = 'founder'").bind(user.id).run();
    await env.DB.prepare("UPDATE users SET plan = 'free', founder_order_id = NULL WHERE id = ?").bind(user.id).run();
    return { orderId };
  }
  const { token, sub } = await currentSub(env, user);
  const { status } = await play(env, "POST", `/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}:revoke`, { revocationContext: { fullRefund: {} } });
  if (status >= 400) throw new AuthError(502, "play_refused", "Google Play didn't refund this subscription. It may have ended already.");
  await env.DB.prepare("UPDATE play_purchases SET state = 'SUBSCRIPTION_STATE_EXPIRED', checked_at = ? WHERE token = ?").bind(now(), token).run();
  await env.DB.prepare(
    "UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL, ends_at = NULL WHERE id = ? AND subscription_id = ?"
  ).bind(user.id, user.subscription_id).run();
  return { orderId: latestOrder(sub) };
}

/** Moves the next renewal later by `days` (1 to 365). The person keeps Pro for those days at no charge. */
export async function adminPlayExtend(env: Env, user: User, days: number): Promise<{ until: number | null }> {
  const d = Math.round(days);
  if (!Number.isFinite(d) || d < 1 || d > 365) throw new AuthError(400, "bad_days", "Pick 1 to 365 days.");
  const { token, sub, productId } = await currentSub(env, user);
  if (!sub.etag) throw new AuthError(502, "play_refused", "Google Play didn't allow moving this renewal. Try again in a moment.");
  const { status, json } = await play<{ itemExpiryTimeDetails?: { expiryTime?: string }[] }>(
    env, "POST", `/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}:defer`,
    { deferralContext: { etag: sub.etag, deferDuration: `${d * 86400}s` } }
  );
  if (status >= 400) throw new AuthError(502, "play_refused", "Google Play didn't allow moving this renewal. It may be cancelled or on hold.");
  const again = await play<SubV2>(env, "GET", `/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`);
  if (again.json) await applySubscription(env, user.id, token, productId, again.json);
  return { until: toUnix(json?.itemExpiryTimeDetails?.[0]?.expiryTime) };
}

// MARK: Orders for the dashboard

type Money = { currencyCode?: string; units?: string; nanos?: number };
type PlayOrder = {
  orderId?: string;
  purchaseToken?: string;
  state?: string;
  createTime?: string;
  buyerAddress?: { buyerCountry?: string; buyerState?: string };
  total?: Money;
  tax?: Money;
  developerRevenueInBuyerCurrency?: Money;
  lineItems?: { productId?: string; productTitle?: string; subscriptionDetails?: { basePlanId?: string } }[];
  orderHistory?: { refundEvent?: { eventTime?: string; refundDetails?: { total?: Money } }; partialRefundEvents?: { refundDetails?: { total?: Money } }[] };
};

export type StoreOrder = {
  store: "play" | "app_store" | "polar";
  id: string;
  at: number | null;
  what: string;
  status: "paid" | "refunded" | "partly_refunded" | "pending" | "canceled";
  currency: string;
  total: number;      // in the currency's main unit, such as 8970 (NGN) or 6 (USD)
  tax: number | null;
  fee: number | null; // the store's fee, worked out from what Sayd keeps
  net: number | null; // what Sayd keeps after tax and the store's fee
  refunded: number | null;
  country: string | null;
  test: boolean;
  renewal: boolean;
  link: string | null;
};

const amount = (m?: Money) => (m ? Number(m.units ?? 0) + (m.nanos ?? 0) / 1e9 : null);
const round2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

/** Every order id a subscription has had: Play numbers renewals "GPA.1234..0", "GPA.1234..1" after the first. */
export function orderIdsFrom(latest: string): string[] {
  const m = /^(.*)\.\.(\d+)$/.exec(latest);
  if (!m) return [latest];
  const n = Number(m[2]);
  const ids = [m[1]];
  for (let i = 0; i <= Math.min(n, 120); i++) ids.push(`${m[1]}..${i}`);
  return ids;
}

/** All of a person's Google Play orders, newest first, from Play's Orders API. */
export async function playOrders(env: Env, userId: string): Promise<StoreOrder[]> {
  if (!env.PLAY_SERVICE_ACCOUNT) return [];
  const rows = await env.DB.prepare("SELECT token, product_id, kind, order_id, is_test FROM play_purchases WHERE user_id = ?")
    .bind(userId)
    .all<{ token: string; product_id: string; kind: string; order_id: string | null; is_test: number }>();
  const ids = new Set<string>();
  const tests = new Set<string>();
  for (const r of rows.results ?? []) {
    if (!r.order_id) continue;
    for (const id of r.kind === "sub" ? orderIdsFrom(r.order_id) : [r.order_id]) {
      ids.add(id);
      if (r.is_test) tests.add(id);
    }
  }
  if (!ids.size) return [];
  const list = [...ids].slice(0, 1000);
  const q = list.map((id) => `orderIds=${encodeURIComponent(id)}`).join("&");
  const { json } = await play<{ orders?: PlayOrder[] }>(env, "GET", `/orders:batchGet?${q}`);
  const out: StoreOrder[] = [];
  for (const o of json?.orders ?? []) {
    const id = o.orderId ?? "";
    const total = amount(o.total) ?? 0;
    const tax = amount(o.tax);
    const net = amount(o.developerRevenueInBuyerCurrency);
    const refundedFull = amount(o.orderHistory?.refundEvent?.refundDetails?.total);
    const partial = (o.orderHistory?.partialRefundEvents ?? []).reduce((a, e) => a + (amount(e.refundDetails?.total) ?? 0), 0);
    const item = o.lineItems?.[0];
    const plan = item?.subscriptionDetails?.basePlanId;
    const status: StoreOrder["status"] =
      o.state === "REFUNDED" ? "refunded" : o.state === "PARTIALLY_REFUNDED" ? "partly_refunded" : o.state === "PENDING" || o.state === "PENDING_REFUND" ? "pending" : o.state === "CANCELED" ? "canceled" : "paid";
    out.push({
      store: "play",
      id,
      at: toUnix(o.createTime),
      what: plan === "yearly" ? "Pro yearly" : plan === "monthly" ? "Pro monthly" : item?.productId === env.PLAY_PRODUCT_FOUNDER ? "Founding member" : item?.productTitle || item?.productId || "Sayd",
      status,
      currency: o.total?.currencyCode ?? "",
      total: round2(total)!,
      tax: round2(tax),
      fee: net !== null && status === "paid" ? round2(Math.max(0, total - (tax ?? 0) - net)) : null,
      net: round2(net),
      refunded: round2(refundedFull ?? (partial || null)),
      country: o.buyerAddress?.buyerCountry ?? null,
      test: tests.has(id),
      renewal: /\.\.\d+$/.test(id),
      link: null, // Play Console › Order management › search the order ID
    });
  }
  return out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}
