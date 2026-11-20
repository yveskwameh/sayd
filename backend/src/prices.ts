// Prices in one place (Yves, 6 Nov 2026). The admin dashboard changes a price through AdminRPC.setPrice:
// Polar first (so checkout charges the new amount), then the prices table, which the website, the Mac app
// (both through GET /v1/prices) and the emails read.
// People already paying are moved too: a rise is announced by email and applies from their first renewal
// after 30 days (the Terms promise 30 days' notice); a drop applies from their next renewal, also with an email.

import { priceChangeEmail, sendBatch } from "./emails";
import type { Env } from "./env";
import { polar } from "./polar";
import { now } from "./util";
import { foundingPlaces as placesForPrices } from "./founding";
export { dollars } from "./util";

export type PriceKey = "pro_monthly" | "pro_yearly" | "founder";
export const PRICE_KEYS: PriceKey[] = ["pro_monthly", "pro_yearly", "founder"];
export type Prices = Record<PriceKey, number>;

/** The prices before the table existed, used if it can't be read. */
export const DEFAULT_PRICES: Prices = { pro_monthly: 600, pro_yearly: 5400, founder: 7900 };
export const NOTICE_DAYS = 30;
/** Pro passes, paid once (7 Nov 2026). */
export const PASS_PRICES = { pass3: 1800, pass12: 5400 };
const DAY = 86_400;

export async function getPrices(env: Env): Promise<Prices> {
  try {
    const rows = await env.DB.prepare("SELECT key, cents FROM prices").all<{ key: PriceKey; cents: number }>();
    const out = { ...DEFAULT_PRICES };
    for (const r of rows.results ?? []) if (r.key in out) out[r.key] = r.cents;
    return out;
  } catch {
    return { ...DEFAULT_PRICES };
  }
}

/** What the website and the app read. Amounts in US cents. */
export async function publicPrices(env: Env) {
  const [p, foundingPlaces] = await Promise.all([getPrices(env), placesForPrices(env)]);
  // Pro passes are paid once and not yet editable in the admin dashboard; they match the Polar products (SETUP.md).
  return { currency: "usd", proMonthly: p.pro_monthly, proYearly: p.pro_yearly, founder: p.founder, foundingPlaces, pass3: PASS_PRICES.pass3, pass12: PASS_PRICES.pass12 };
}

const productFor = (env: Env, key: PriceKey) =>
  ({ pro_monthly: env.POLAR_PRODUCT_MONTHLY, pro_yearly: env.POLAR_PRODUCT_YEARLY, founder: env.POLAR_PRODUCT_FOUNDER })[key];
const billingFor = (key: PriceKey) => (key === "pro_yearly" ? "yearly" : "monthly");

type Subscriber = { id: string; email: string; name: string; subscription_id: string; price_cents: number | null };

/** Pro members on this billing who will renew (not cancelled) and pay something other than `cents`. */
async function subscribersToMove(env: Env, key: PriceKey, oldCents: number, cents: number): Promise<Subscriber[]> {
  const rows = await env.DB.prepare(
    `SELECT id, email, name, subscription_id, price_cents FROM users
     WHERE plan = 'pro' AND billing = ? AND subscription_id IS NOT NULL AND subscription_id NOT LIKE 'play:%' AND ends_at IS NULL`
  )
    .bind(billingFor(key))
    .all<Subscriber>();
  return (rows.results ?? []).filter((u) => (u.price_cents ?? oldCents) !== cents);
}

export class PriceError extends Error {}

/** The admin dashboard's Pricing screen: prices, who a change would reach, pending moves and history. */
export async function pricingOverview(env: Env) {
  const prices = await getPrices(env);
  const counts: Record<string, number> = {};
  for (const key of ["pro_monthly", "pro_yearly"] as PriceKey[]) {
    const r = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM users WHERE plan = 'pro' AND billing = ? AND subscription_id IS NOT NULL AND subscription_id NOT LIKE 'play:%' AND ends_at IS NULL"
    )
      .bind(billingFor(key))
      .first<{ n: number }>();
    counts[key] = r?.n ?? 0;
  }
  const pending = await env.DB.prepare(
    "SELECT key, to_cents, MIN(due_at) AS due_at, COUNT(*) AS n FROM price_moves WHERE done_at IS NULL GROUP BY key, to_cents"
  ).all<{ key: PriceKey; to_cents: number; due_at: number; n: number }>();
  const history = await env.DB.prepare("SELECT * FROM price_changes ORDER BY created_at DESC LIMIT 20").all<{
    id: number; key: PriceKey; from_cents: number; to_cents: number; by: string | null; created_at: number; subscribers: number; moves_at: number | null;
  }>();
  const updated = await env.DB.prepare("SELECT key, updated_at, updated_by FROM prices").all<{ key: PriceKey; updated_at: number; updated_by: string | null }>();
  return {
    prices,
    payers: counts,
    updated: Object.fromEntries((updated.results ?? []).map((r) => [r.key, { at: r.updated_at || null, by: r.updated_by }])),
    pending: (pending.results ?? []).map((p) => ({ key: p.key, toCents: p.to_cents, dueAt: p.due_at, people: p.n })),
    history: (history.results ?? []).map((h) => ({
      id: h.id, key: h.key, fromCents: h.from_cents, toCents: h.to_cents, by: h.by, at: h.created_at, subscribers: h.subscribers, movesAt: h.moves_at,
    })),
  };
}

/**
 * Changes one price everywhere. Polar first: if Polar refuses, nothing changes here.
 * Returns how many people already paying were told, and when they move.
 */
export async function setPrice(env: Env, key: PriceKey, cents: number, by: string, waitUntil: (p: Promise<unknown>) => void) {
  if (!PRICE_KEYS.includes(key)) throw new PriceError("Unknown price.");
  if (!Number.isInteger(cents) || cents < 100 || cents > 100_000) throw new PriceError("Use an amount between $1 and $1,000.");
  const prices = await getPrices(env);
  const from = prices[key];
  if (from === cents) throw new PriceError("That's already the price.");
  const product = productFor(env, key);
  if (!product) throw new PriceError("This product isn't set up on the server.");

  // New price on the Polar product. Leaving the old price out of the list archives it, so new checkouts
  // charge the new amount, and current subscriptions keep theirs until we move them.
  // Prices in other currencies, if any were turned on in Polar, are kept as they are.
  const current = await polar<{ prices?: { id: string; price_currency?: string; is_archived?: boolean }[] }>(env, "GET", `/v1/products/${product}`);
  const others = (current?.prices ?? []).filter((p) => !p.is_archived && p.price_currency && p.price_currency !== "usd").map((p) => ({ id: p.id }));
  await polar(env, "PATCH", `/v1/products/${product}`, {
    prices: [{ amount_type: "fixed", price_amount: cents, price_currency: "usd" }, ...others],
  });

  const t = now();
  const rise = cents > from;
  const movesAt = t + (rise ? NOTICE_DAYS * DAY : 0);
  const people = key === "founder" ? [] : await subscribersToMove(env, key, from, cents);

  const change = await env.DB.prepare(
    "INSERT INTO price_changes (key, from_cents, to_cents, by, created_at, subscribers, moves_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id"
  )
    .bind(key, from, cents, by, t, people.length, key === "founder" ? null : movesAt)
    .first<{ id: number }>();
  const stmts = [env.DB.prepare("UPDATE prices SET cents = ?, updated_at = ?, updated_by = ? WHERE key = ?").bind(cents, t, by, key)];
  for (const u of people) {
    // A later change replaces an earlier move that hasn't happened yet.
    stmts.push(
      env.DB.prepare(
        `INSERT INTO price_moves (subscription_id, user_id, key, from_cents, to_cents, change_id, notified_at, due_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
         ON CONFLICT (subscription_id) DO UPDATE SET to_cents = excluded.to_cents, from_cents = excluded.from_cents,
           change_id = excluded.change_id, notified_at = NULL, due_at = excluded.due_at, done_at = NULL, tries = 0`
      ).bind(u.subscription_id, u.id, key, u.price_cents ?? from, cents, change!.id, movesAt)
    );
  }
  await env.DB.batch(stmts);
  console.log(JSON.stringify({ event: "price_changed", key, from, to: cents, subscribers: people.length }));

  if (people.length) waitUntil(sendNotices(env, change!.id, key, cents, rise, movesAt));
  // The website builds its prices in, so it rebuilds now (Cloudflare Workers Builds deploy hook, about 2 minutes).
  // The link comes from the Worker secret WEB_DEPLOY_HOOK, or from the dashboard (settings.web_deploy_hook).
  const websiteRebuilding = await rebuildWebsiteNow(env, waitUntil);
  return { key, fromCents: from, toCents: cents, subscribers: people.length, movesAt: key === "founder" ? null : movesAt, websiteRebuilding };
}

/** Starts a website rebuild if a deploy hook is saved. Returns whether one started. */
export async function rebuildWebsiteNow(env: Env, waitUntil: (p: Promise<unknown>) => void): Promise<boolean> {
  const hook = env.WEB_DEPLOY_HOOK || (await deployHook(env));
  if (hook) waitUntil(rebuildWebsite(hook));
  return !!hook;
}

async function deployHook(env: Env): Promise<string | null> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'web_deploy_hook'").first<{ value: string }>().catch(() => null);
  return row?.value?.startsWith("https://api.cloudflare.com/") ? row.value : null;
}

async function rebuildWebsite(hook: string) {
  const res = await fetch(hook, { method: "POST" }).catch(() => null);
  console.log(JSON.stringify({ event: "website_rebuild", ok: !!res?.ok, status: res?.status ?? 0 }));
}

/** Emails everyone a change reaches, 100 at a time (Resend's batch limit). */
async function sendNotices(env: Env, changeId: number, key: PriceKey, cents: number, rise: boolean, movesAt: number) {
  const rows = await env.DB.prepare(
    `SELECT m.subscription_id, m.from_cents, u.email, u.name FROM price_moves m JOIN users u ON u.id = m.user_id
     WHERE m.change_id = ? AND m.notified_at IS NULL AND m.done_at IS NULL`
  )
    .bind(changeId)
    .all<{ subscription_id: string; from_cents: number; email: string; name: string }>();
  const list = rows.results ?? [];
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100);
    const ok = await sendBatch(
      env,
      part.map((r) => ({ to: r.email, mail: priceChangeEmail(env, r.name, billingFor(key), r.from_cents, cents, rise, movesAt) }))
    );
    if (ok) {
      await env.DB.batch(
        part.map((r) => env.DB.prepare("UPDATE price_moves SET notified_at = ? WHERE subscription_id = ?").bind(now(), r.subscription_id))
      );
    }
  }
}

/**
 * Daily: moves everyone whose notice has run out onto the product's current price, from their next renewal.
 * A move only happens after the person was told; a notice that didn't go out is retried first, and the
 * 30 days then count from that email.
 */
export async function applyPriceMoves(env: Env): Promise<number> {
  const t = now();
  // Notices that failed earlier: send again, and push the move back so it's still 30 days from the email.
  const unsent = await env.DB.prepare(
    "SELECT DISTINCT change_id, key, to_cents, from_cents FROM price_moves WHERE notified_at IS NULL AND done_at IS NULL"
  ).all<{ change_id: number; key: PriceKey; to_cents: number; from_cents: number }>();
  for (const c of unsent.results ?? []) {
    const rise = c.to_cents > c.from_cents;
    const due = t + (rise ? NOTICE_DAYS * DAY : 0);
    await env.DB.prepare("UPDATE price_moves SET due_at = MAX(due_at, ?) WHERE change_id = ? AND notified_at IS NULL AND done_at IS NULL")
      .bind(due, c.change_id)
      .run();
    await sendNotices(env, c.change_id, c.key, c.to_cents, rise, due);
  }

  const due = await env.DB.prepare(
    `SELECT m.subscription_id, m.user_id, m.key, m.to_cents FROM price_moves m
     WHERE m.done_at IS NULL AND m.notified_at IS NOT NULL AND m.due_at <= ? AND m.tries < 5 LIMIT 40`
  )
    .bind(t)
    .all<{ subscription_id: string; user_id: string; key: PriceKey; to_cents: number }>();
  let moved = 0;
  for (const m of due.results ?? []) {
    const product = productFor(env, m.key);
    // Someone who cancelled, refunded or switched plan since the notice isn't moved.
    const still = await env.DB.prepare("SELECT 1 FROM users WHERE id = ? AND subscription_id = ? AND plan = 'pro' AND ends_at IS NULL")
      .bind(m.user_id, m.subscription_id)
      .first();
    if (!still || !product) {
      await env.DB.prepare("UPDATE price_moves SET done_at = ? WHERE subscription_id = ?").bind(t, m.subscription_id).run();
      continue;
    }
    try {
      // Same product, its current price; "next_period" so nothing is charged now and the new amount starts at renewal.
      await polar(env, "PATCH", `/v1/subscriptions/${m.subscription_id}`, { product_id: product, proration_behavior: "next_period" });
      await env.DB.batch([
        env.DB.prepare("UPDATE price_moves SET done_at = ? WHERE subscription_id = ?").bind(t, m.subscription_id),
        env.DB.prepare("UPDATE users SET price_cents = ? WHERE id = ?").bind(m.to_cents, m.user_id),
      ]);
      moved++;
    } catch {
      await env.DB.prepare("UPDATE price_moves SET tries = tries + 1 WHERE subscription_id = ?").bind(m.subscription_id).run();
    }
  }
  if (moved) console.log(JSON.stringify({ event: "price_moves", moved }));
  return moved;
}
