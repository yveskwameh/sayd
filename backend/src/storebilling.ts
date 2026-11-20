// The admin dashboard's Billing card and Orders table (Yves, 20 Nov 2026): one place to cancel, refund, give extra
// days and see every order, whichever store the person paid through. Google Play lives in play.ts, Polar here.
// The App Store joins when the iPhone app sells Pro (same shapes, its own file).

import { AuthError } from "./auth";
import type { Env, User } from "./env";
import { adminPlayCancel, adminPlayExtend, adminPlayRefund, isPlaySubscription, PLAY_PREFIX, playOrders, type StoreOrder } from "./play";
import { cancelSubscriptionNow, polar } from "./polar";

export type { StoreOrder };

/** Where this person pays: "play", "polar" or null (free, comped, or nothing to manage). */
export function storeOf(user: User): "play" | "polar" | null {
  if (isPlaySubscription(user.subscription_id)) return "play";
  if (user.plan === "founder") return user.founder_order_id?.startsWith(PLAY_PREFIX) ? "play" : user.founder_order_id ? "polar" : null;
  if (user.subscription_id) return "polar";
  return null;
}

type PolarOrder = {
  id: string;
  created_at?: string;
  status?: string;
  total_amount?: number;
  tax_amount?: number;
  net_amount?: number;
  refunded_amount?: number;
  refundable_amount?: number;
  platform_fee_amount?: number | null;
  currency?: string;
  billing_reason?: string;
  billing_address?: { country?: string | null } | null;
  subscription_id?: string | null;
  product?: { name?: string } | null;
  product_id?: string | null;
};

const cents = (n?: number | null) => (n === undefined || n === null ? null : Math.round(n) / 100);

async function polarOrderList(env: Env, userId: string): Promise<PolarOrder[]> {
  const page = await polar<{ items?: PolarOrder[] }>(env, "GET", `/v1/orders/?external_customer_id=${encodeURIComponent(userId)}&limit=50&sorting=-created_at`);
  return page?.items ?? [];
}

function polarWhat(env: Env, o: PolarOrder): string {
  if (o.product_id && o.product_id === env.POLAR_PRODUCT_FOUNDER) return "Founding member";
  if (o.product_id && o.product_id === env.POLAR_PRODUCT_YEARLY) return "Pro yearly";
  if (o.product_id && o.product_id === env.POLAR_PRODUCT_MONTHLY) return "Pro monthly";
  return o.product?.name || "Sayd";
}

/** A person's Polar orders in the dashboard's shape. Polar gives the fee per order, so nothing is estimated. */
export async function polarOrders(env: Env, userId: string): Promise<StoreOrder[]> {
  if (!env.POLAR_ACCESS_TOKEN) return [];
  return (await polarOrderList(env, userId)).map((o) => {
    const total = cents(o.total_amount) ?? 0;
    const tax = cents(o.tax_amount);
    const fee = cents(o.platform_fee_amount);
    const refunded = cents(o.refunded_amount);
    const status: StoreOrder["status"] =
      o.status === "refunded" ? "refunded" : o.status === "partially_refunded" ? "partly_refunded" : o.status === "pending" ? "pending" : "paid";
    return {
      store: "polar",
      id: o.id,
      at: o.created_at ? Math.floor(Date.parse(o.created_at) / 1000) : null,
      what: polarWhat(env, o),
      status,
      currency: (o.currency ?? "usd").toUpperCase(),
      total,
      tax,
      fee,
      net: fee !== null ? Math.round((total - (tax ?? 0) - fee - (refunded ?? 0)) * 100) / 100 : cents(o.net_amount),
      refunded: refunded || null,
      country: o.billing_address?.country ?? null,
      test: false,
      renewal: o.billing_reason === "subscription_cycle",
      link: null, // Polar › Sales › Orders › search the order ID
    };
  });
}

/** Every order across the stores, newest first. A store that can't be reached is named in `problems`. */
export async function userOrders(env: Env, userId: string): Promise<{ orders: StoreOrder[]; problems: string[] }> {
  const problems: string[] = [];
  const [play, pol] = await Promise.all([
    playOrders(env, userId).catch(() => (problems.push("Google Play didn't answer, so its orders aren't listed."), [] as StoreOrder[])),
    polarOrders(env, userId).catch(() => (problems.push("Polar didn't answer, so its orders aren't listed."), [] as StoreOrder[])),
  ]);
  return { orders: [...play, ...pol].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), problems };
}

// MARK: Actions

/** Stops renewal; Pro stays until the paid time ends. */
export async function billingCancel(env: Env, user: User): Promise<Record<string, unknown>> {
  const store = storeOf(user);
  if (user.plan !== "pro" || !store) throw new AuthError(400, "nothing_to_cancel", "This person has no paid Pro subscription to cancel.");
  if (user.ends_at) throw new AuthError(400, "already_cancelled", "Pro is already set to end.");
  if (store === "play") return { store, ...(await adminPlayCancel(env, user)) };
  const reply = await polar<{ current_period_end?: string | null }>(env, "PATCH", `/v1/subscriptions/${encodeURIComponent(user.subscription_id!)}`, { cancel_at_period_end: true });
  const ends = reply?.current_period_end ? Math.floor(Date.parse(reply.current_period_end) / 1000) : user.renews_at;
  await env.DB.prepare("UPDATE users SET ends_at = ?, renews_at = NULL WHERE id = ?").bind(ends, user.id).run();
  return { store, endsAt: ends };
}

/** Refunds the latest payment in full and ends Pro (or the founding place) now. */
export async function billingRefund(env: Env, user: User): Promise<Record<string, unknown>> {
  const store = storeOf(user);
  if (!store) throw new AuthError(400, "nothing_to_refund", "This person hasn't paid through Google Play or Polar.");
  if (store === "play") return { store, ...(await adminPlayRefund(env, user)) };

  const orders = await polarOrderList(env, user.id);
  const founder = user.plan === "founder";
  const order = founder
    ? orders.find((o) => o.id === user.founder_order_id) ?? orders.find((o) => o.product_id === env.POLAR_PRODUCT_FOUNDER && o.status === "paid")
    : orders.find((o) => o.subscription_id === user.subscription_id && (o.status === "paid" || o.status === "partially_refunded"));
  if (!order) throw new AuthError(404, "no_order", "Polar has no paid order to refund for this plan.");
  const amount = order.refundable_amount ?? order.net_amount ?? 0;
  if (amount > 0) {
    await polar(env, "POST", "/v1/refunds/", { order_id: order.id, reason: "customer_request", amount, revoke_benefits: true, comment: "Refunded from the Sayd admin dashboard" });
  }
  if (founder) {
    await env.DB.prepare("UPDATE users SET plan = 'free', founder_order_id = NULL WHERE id = ?").bind(user.id).run();
  } else {
    await cancelSubscriptionNow(env, user.subscription_id!);
    await env.DB.prepare("UPDATE users SET plan = 'free', renews_at = NULL, ends_at = NULL WHERE id = ? AND plan = 'pro'").bind(user.id).run();
  }
  return { store, orderId: order.id, refundedCents: amount };
}

/** Moves the next renewal later. Google Play can; Polar can't move a renewal date. */
export async function billingExtend(env: Env, user: User, days: number): Promise<Record<string, unknown>> {
  const store = storeOf(user);
  if (user.plan !== "pro" || !store) throw new AuthError(400, "nothing_to_extend", "This person has no paid Pro subscription.");
  if (store === "polar") {
    throw new AuthError(400, "polar_cannot_defer", "Polar can't move a renewal date. Give a discount code for the next payment instead, from Codes.");
  }
  return { store, days, ...(await adminPlayExtend(env, user, days)) };
}
