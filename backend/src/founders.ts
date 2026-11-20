// Founders checked against Polar (Yves, 6 Nov 2026). Every founding purchase is a Polar order, so the backend
// asks Polar for all paid founder orders, links each to its Sayd account (by Sayd user id, else by email) and
// saves it in users.founder_order_id. Once a full check has finished (settings.founder_orders_checked_at), a
// founder with no paid order counts as not paying: no income in the dashboard and no public founding place.
// Founding places bought on Google Play (founder_order_id "play:<order>") aren't Polar orders and are left alone.
// Runs every night and from the dashboard's Founders screen ("Check with Polar").

import type { Env } from "./env";
import { polar } from "./polar";
import { now } from "./util";

type Order = { id: string; status: string; customer?: { external_id?: string | null; email?: string | null }; metadata?: Record<string, unknown> };
type Page = { items: Order[]; pagination: { max_page: number } };

export async function syncFounderOrders(env: Env): Promise<{ orders: number; linked: number; founders: number; withoutOrder: number }> {
  if (!env.POLAR_ACCESS_TOKEN || !env.POLAR_PRODUCT_FOUNDER) throw new Error("Polar isn't set up on the server.");
  const paid: Order[] = [];
  for (let page = 1; page <= 50; page++) {
    const res = await polar<Page>(env, "GET", `/v1/orders/?product_id=${env.POLAR_PRODUCT_FOUNDER}&limit=100&page=${page}`);
    for (const o of res?.items ?? []) if (o.status === "paid" || o.status === "partially_refunded") paid.push(o);
    if (!res || page >= (res.pagination?.max_page ?? 1)) break;
  }
  // A full answer from Polar, so links can be rebuilt: clear orders that are no longer paid, then link the paid ones.
  const stmts = [env.DB.prepare("UPDATE users SET founder_order_id = NULL WHERE founder_order_id IS NOT NULL AND founder_order_id NOT LIKE 'play:%'")];
  for (const o of paid) {
    const userId = (o.customer?.external_id ?? (typeof o.metadata?.user_id === "string" ? o.metadata.user_id : null)) || null;
    const email = o.customer?.email?.toLowerCase() ?? null;
    stmts.push(
      env.DB.prepare(
        `UPDATE users SET founder_order_id = ?1 WHERE plan = 'founder'
         AND id = coalesce((SELECT id FROM users WHERE id = ?2), (SELECT id FROM users WHERE lower(email) = ?3 LIMIT 1))`
      ).bind(o.id, userId, email)
    );
  }
  stmts.push(
    env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('founder_orders_checked_at', ?1, ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    ).bind(String(now()))
  );
  await env.DB.batch(stmts);
  const counts = await env.DB.prepare(
    "SELECT count(*) founders, sum(founder_order_id IS NOT NULL) linked FROM users WHERE plan = 'founder'"
  ).first<{ founders: number; linked: number | null }>();
  const founders = counts?.founders ?? 0;
  const linked = counts?.linked ?? 0;
  console.log(JSON.stringify({ event: "founder_orders", orders: paid.length, linked, founders }));
  return { orders: paid.length, linked, founders, withoutOrder: founders - linked };
}

/** SQL: this founder counts (not a test account, and a paid Polar order once Polar has been checked). */
export const COUNTED_FOUNDER = `plan = 'founder' AND is_test = 0
  AND (founder_order_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM settings WHERE key = 'founder_orders_checked_at'))`;
