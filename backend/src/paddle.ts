// Paddle tells us when someone subscribes, renews, cancels or buys the founding offer.
// Not live yet: Yves applies to Paddle after the website and legal pages are up.
// The app will open Paddle checkout with custom_data { user_id }, which comes back here.

import type { Env } from "./env";
import { hmac, now, safeEqual } from "./util";

/** Checks the `Paddle-Signature: ts=...;h1=...` header against the raw body. */
export async function verifyPaddle(env: Env, rawBody: string, header: string | undefined): Promise<boolean> {
  if (!env.PADDLE_WEBHOOK_SECRET || !header) return false;
  const parts = Object.fromEntries(header.split(";").map((p) => p.split("=") as [string, string]));
  const ts = Number(parts.ts);
  if (!ts || !parts.h1 || Math.abs(now() - ts) > 300) return false;
  const expected = await hmac(env.PADDLE_WEBHOOK_SECRET, `${parts.ts}:${rawBody}`);
  return safeEqual(expected, parts.h1);
}

type PaddleEvent = {
  event_type: string;
  data: {
    id: string;
    status?: string;
    customer_id?: string;
    custom_data?: { user_id?: string } | null;
    next_billed_at?: string | null;
    items?: { price?: { id?: string } }[];
  };
};

export async function handlePaddle(env: Env, event: PaddleEvent): Promise<string> {
  const userId = event.data.custom_data?.user_id;
  if (!userId) return "ignored: no user_id";
  const priceIds = (event.data.items ?? []).map((i) => i.price?.id).filter(Boolean) as string[];
  const renews = event.data.next_billed_at ? Math.floor(Date.parse(event.data.next_billed_at) / 1000) : null;

  // Founding member: a one-time purchase, Pro for life.
  if (event.event_type === "transaction.completed" && env.PADDLE_PRICE_FOUNDER && priceIds.includes(env.PADDLE_PRICE_FOUNDER)) {
    await env.DB.prepare("UPDATE users SET plan = 'founder', billing = NULL, renews_at = NULL, paddle_customer_id = ? WHERE id = ?")
      .bind(event.data.customer_id ?? null, userId)
      .run();
    return "founder";
  }

  if (event.event_type.startsWith("subscription.")) {
    const active = event.data.status === "active" || event.data.status === "trialing";
    if (active) {
      const billing = env.PADDLE_PRICE_YEARLY && priceIds.includes(env.PADDLE_PRICE_YEARLY) ? "yearly" : "monthly";
      // A founding member keeps "founder" even if they also subscribe.
      await env.DB.prepare(
        `UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'pro' END,
         billing = ?, renews_at = ?, paddle_customer_id = ?, paddle_subscription_id = ? WHERE id = ?`
      )
        .bind(billing, renews, event.data.customer_id ?? null, event.data.id, userId)
        .run();
      return "pro";
    }
    // past_due keeps Pro while Paddle retries the payment; Paddle cancels it if the retries fail.
    if (event.data.status === "canceled" || event.data.status === "paused") {
      await env.DB.prepare(
        "UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL WHERE id = ? AND paddle_subscription_id = ?"
      )
        .bind(userId, event.data.id)
        .run();
      return "free";
    }
  }
  return "ignored";
}
