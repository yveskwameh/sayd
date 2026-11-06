// Read-only data for the admin dashboard, reached only through the private AdminRPC entrypoint
// (a service binding from the sayd-admin Worker), never from the internet. The keys stay here.

import type { Env } from "./env";
import { polar } from "./polar";

type Period = Record<string, number | string>;
type PolarList<T> = { items: T[]; pagination?: { total_count: number } };

const METRICS = [
  "monthly_recurring_revenue",
  "revenue",
  "net_revenue",
  "orders",
  "new_subscriptions",
  "canceled_subscriptions",
  "active_subscriptions",
  "one_time_products",
  "one_time_products_net_revenue",
];

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Polar's own numbers for the last `days` days: MRR, revenue and orders per day, plus recent orders and refunds. */
export async function moneyData(env: Env, days: number, timezone: string) {
  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  const q = new URLSearchParams({ start_date: day(start), end_date: day(end), interval: "day", timezone });
  for (const m of METRICS) q.append("metrics", m);

  const [metrics, orders, refunds] = await Promise.all([
    polar<{ periods: Period[]; totals: Record<string, number> }>(env, "GET", `/v1/metrics/?${q}`),
    polar<PolarList<Record<string, any>>>(env, "GET", "/v1/orders/?limit=25&sorting=-created_at"),
    polar<PolarList<Record<string, any>>>(env, "GET", "/v1/refunds/?limit=25&sorting=-created_at"),
  ]);

  return {
    periods: (metrics?.periods ?? []).map((p) => ({
      day: String(p.timestamp).slice(0, 10),
      mrr: Number(p.monthly_recurring_revenue ?? 0),
      revenue: Number(p.revenue ?? 0),
      netRevenue: Number(p.net_revenue ?? 0),
      orders: Number(p.orders ?? 0),
      newSubscriptions: Number(p.new_subscriptions ?? 0),
      canceledSubscriptions: Number(p.canceled_subscriptions ?? 0),
      activeSubscriptions: Number(p.active_subscriptions ?? 0),
      oneTime: Number(p.one_time_products ?? 0),
    })),
    totals: {
      revenue: Number(metrics?.totals?.revenue ?? 0),
      netRevenue: Number(metrics?.totals?.net_revenue ?? 0),
      orders: Number(metrics?.totals?.orders ?? 0),
      newSubscriptions: Number(metrics?.totals?.new_subscriptions ?? 0),
      canceledSubscriptions: Number(metrics?.totals?.canceled_subscriptions ?? 0),
    },
    orders: (orders?.items ?? []).map((o) => ({
      id: String(o.id),
      createdAt: Math.floor(Date.parse(o.created_at) / 1000),
      email: String(o.customer?.email ?? ""),
      userId: (o.customer?.external_id as string | null) ?? null,
      product: String(o.product?.name ?? o.description ?? ""),
      netCents: Number(o.net_amount ?? 0),
      totalCents: Number(o.total_amount ?? 0),
      refundedCents: Number(o.refunded_amount ?? 0),
      status: String(o.status ?? ""),
      reason: String(o.billing_reason ?? ""),
    })),
    refunds: (refunds?.items ?? []).map((r) => ({
      id: String(r.id),
      createdAt: Math.floor(Date.parse(r.created_at) / 1000),
      amountCents: Number(r.amount ?? 0),
      reason: String(r.reason ?? ""),
      status: String(r.status ?? ""),
      orderId: String(r.order_id ?? ""),
    })),
  };
}

/** The latest emails Resend sent for Sayd, with their delivery status. */
export async function recentEmails(env: Env, limit: number, after?: string) {
  if (!env.RESEND_API_KEY) return { emails: [], hasMore: false };
  const q = new URLSearchParams({ limit: String(Math.min(Math.max(limit, 1), 100)) });
  if (after) q.set("after", after);
  const res = await fetch(`https://api.resend.com/emails?${q}`, { headers: { authorization: `Bearer ${env.RESEND_API_KEY}` } });
  if (!res.ok) {
    console.log(JSON.stringify({ event: "resend_list", status: res.status }));
    throw new Error("Resend didn't answer");
  }
  const json = (await res.json()) as { data?: Record<string, any>[]; has_more?: boolean };
  return {
    emails: (json.data ?? []).map((e) => ({
      id: String(e.id),
      to: Array.isArray(e.to) ? e.to.join(", ") : String(e.to ?? ""),
      subject: String(e.subject ?? ""),
      createdAt: Math.floor(Date.parse(e.created_at) / 1000),
      status: String(e.last_event ?? "sent"),
    })),
    hasMore: !!json.has_more,
  };
}
