// Payments with Paddle.
// - The app asks for a checkout (/v1/billing/checkout). The Worker creates a Paddle transaction for that
//   person, with custom_data { user_id } set here on the server so nobody can pay for someone else's account,
//   and sends back a link to Sayd's checkout page (CHECKOUT_URL, getsayd.xyz/checkout), which opens Paddle's checkout.
// - Paddle tells us when someone subscribes, renews, cancels or buys the founding offer (the webhook below).
// - Pro members manage or cancel their subscription in Paddle's customer portal (/v1/billing/portal).
// PADDLE_ENV is "sandbox" (test cards, no real money) until Paddle approves Sayd, then "live".

import { AuthError } from "./auth";
import type { Env, User } from "./env";
import { hmac, now, safeEqual } from "./util";

export const FOUNDING_SEATS = 500;

const unavailable = () => new AuthError(502, "billing_failed", "Couldn't reach the payment service. Try again in a moment.");

function apiBase(env: Env): string {
  return env.PADDLE_ENV === "live" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
}

/** Calls Paddle's API with the server-side key. Logs only the route and status, never names or emails. */
async function paddle<T>(env: Env, method: string, path: string, body?: unknown): Promise<T> {
  if (!env.PADDLE_API_KEY) throw new AuthError(503, "billing_not_set_up", "Upgrading opens soon.");
  const res = await fetch(apiBase(env) + path, {
    method,
    headers: { authorization: `Bearer ${env.PADDLE_API_KEY}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw unavailable();
  });
  const json = (await res.json().catch(() => ({}))) as { data?: unknown; error?: { code?: string } };
  if (!res.ok) {
    console.log(JSON.stringify({ event: "paddle_api", route: path.split("/")[1]?.split("?")[0], status: res.status, code: json.error?.code }));
    throw unavailable();
  }
  return json as T;
}

/** The person's Paddle customer: the one we saved, one Paddle already has for this email, or a new one. */
async function customerFor(env: Env, user: User): Promise<string> {
  if (user.paddle_customer_id) return user.paddle_customer_id;
  const found = await paddle<{ data: { id: string }[] }>(env, "GET", `/customers?email=${encodeURIComponent(user.email)}`);
  const id =
    found.data[0]?.id ??
    (await paddle<{ data: { id: string } }>(env, "POST", "/customers", { email: user.email, name: user.name || undefined })).data.id;
  await env.DB.prepare("UPDATE users SET paddle_customer_id = ? WHERE id = ?").bind(id, user.id).run();
  return id;
}

/** Stops a Pro subscription straight away, so nobody is charged after deleting their account. */
export async function cancelSubscriptionNow(env: Env, subscriptionId: string): Promise<void> {
  await paddle(env, "POST", `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, { effective_from: "immediately" });
}

export async function foundersTaken(env: Env): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE plan = 'founder'").first<{ n: number }>();
  return row?.n ?? 0;
}

export type CheckoutKind = "monthly" | "yearly" | "founder";

/** Starts a purchase and returns the link to open in the browser. */
export async function startCheckout(env: Env, user: User, kind: CheckoutKind, origin: string): Promise<string> {
  const price = { monthly: env.PADDLE_PRICE_MONTHLY, yearly: env.PADDLE_PRICE_YEARLY, founder: env.PADDLE_PRICE_FOUNDER }[kind];
  if (!price || !env.PADDLE_CLIENT_TOKEN) throw new AuthError(503, "billing_not_set_up", "Upgrading opens soon.");
  if (user.plan === "founder") throw new AuthError(409, "already_pro", "You're a founding member, so Pro is yours for life.");
  if (kind !== "founder" && user.plan === "pro") throw new AuthError(409, "already_pro", "You're already on Pro.");
  if (kind === "founder" && (await foundersTaken(env)) >= FOUNDING_SEATS) {
    throw new AuthError(409, "sold_out", "All 500 founding member places are taken.");
  }

  const customerId = await customerFor(env, user);
  const txn = await paddle<{ data: { id: string } }>(env, "POST", "/transactions", {
    items: [{ price_id: price, quantity: 1 }],
    customer_id: customerId,
    custom_data: { user_id: user.id },
  });
  // The checkout page lives on the website (Paddle approves getsayd.xyz); the Worker's own /checkout stays as a fallback.
  const page = env.CHECKOUT_URL || `${origin}/checkout`;
  return `${page}?_ptxn=${encodeURIComponent(txn.data.id)}`;
}

/** Undoes a cancellation that hasn't taken effect yet, so Pro renews again. Returns the new renewal date. */
export async function resumeSubscription(env: Env, user: User): Promise<number | null> {
  if (!user.paddle_subscription_id || !user.ends_at) throw new AuthError(409, "nothing_to_resume", "Your plan isn't set to end.");
  const reply = await paddle<{ data: { next_billed_at?: string | null } }>(env, "PATCH", `/subscriptions/${user.paddle_subscription_id}`, {
    scheduled_change: null,
  });
  const renews = reply.data.next_billed_at ? Math.floor(Date.parse(reply.data.next_billed_at) / 1000) : null;
  await env.DB.prepare("UPDATE users SET ends_at = NULL, renews_at = ? WHERE id = ?").bind(renews, user.id).run();
  return renews;
}

/** A one-time link to Paddle's customer portal: change card, see invoices, cancel. */
export async function portalLink(env: Env, user: User): Promise<string> {
  if (!user.paddle_customer_id) throw new AuthError(409, "no_billing", "There's no subscription on this account yet.");
  const reply = await paddle<{ data: { urls: { general: { overview: string } } } }>(
    env,
    "POST",
    `/customers/${user.paddle_customer_id}/portal-sessions`,
    { subscription_ids: user.paddle_subscription_id ? [user.paddle_subscription_id] : [] }
  );
  return reply.data.urls.general.overview;
}

/** Sayd's checkout page. Paddle.js reads ?_ptxn= and opens the checkout for that transaction. */
export function checkoutPage(env: Env): string {
  const sandbox = env.PADDLE_ENV !== "live";
  const token = JSON.stringify(env.PADDLE_CLIENT_TOKEN ?? "");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Sayd checkout</title>
<style>
:root{--bg:#F7FAF7;--surface:#FFFFFF;--ink:#0F1A14;--muted:#4F5F56;--line:#DFE8E1;--accent:#16A34A;--accent-soft:#DDF3E5}
@media (prefers-color-scheme:dark){:root{--bg:#0B120E;--surface:#101913;--ink:#EEF5F0;--muted:#9DB0A4;--line:#23332A;--accent:#22C55E;--accent-soft:#13301F}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}
.card{width:100%;max-width:420px;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:32px;text-align:center}
.logo{font-size:22px;font-weight:700;letter-spacing:-.4px;margin:0 0 20px}h1{font-size:24px;letter-spacing:-.4px;margin:0 0 8px}
p{margin:0;color:var(--muted);font-size:15px;line-height:1.55}.badge{display:inline-flex;width:48px;height:48px;border-radius:14px;align-items:center;justify-content:center;background:var(--accent-soft);color:var(--accent);font-size:24px;margin-bottom:16px}
a.btn{display:inline-block;margin-top:22px;background:var(--accent);color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:12px}
.hidden{display:none}.note{margin-top:14px;font-size:13px}
</style></head><body>
<div class="card" id="waiting"><p class="logo">sayd</p><h1>Opening checkout</h1><p>Paddle, Sayd's payment partner, handles the payment securely.${sandbox ? " This is a test checkout: use a Paddle test card, no real money is taken." : ""}</p></div>
<div class="card hidden" id="done"><p class="logo">sayd</p><div class="badge">&#10003;</div><h1>You're on Pro</h1><p>Thank you for backing Sayd. Your Mac picks up the change on its own.</p><a class="btn" href="sayd://upgraded">Back to Sayd</a><p class="note">You can close this tab.</p></div>
<div class="card hidden" id="closed"><p class="logo">sayd</p><h1>Checkout closed</h1><p>Nothing was charged. You can upgrade any time from Sayd, in Settings, Plan and account.</p><a class="btn" href="sayd://checkout-closed">Back to Sayd</a></div>
<div class="card hidden" id="error"><p class="logo">sayd</p><h1>Checkout didn't open</h1><p>This link may have expired. Start again from Sayd, in Settings, Plan and account.</p></div>
<script src="https://cdn.paddle.com/paddle/v2/paddle.js"></script>
<script>
function show(id){for(const c of document.querySelectorAll(".card"))c.classList.toggle("hidden",c.id!==id)}
let paid=false;
try{
  ${sandbox ? 'Paddle.Environment.set("sandbox");' : ""}
  Paddle.Initialize({token:${token},checkout:{settings:{displayMode:"overlay",theme:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light",allowLogout:false}},
    eventCallback:function(e){
      if(e.name==="checkout.completed"){paid=true;show("done");setTimeout(function(){location.href="sayd://upgraded"},1200)}
      else if(e.name==="checkout.closed"&&!paid){show("closed")}
      else if(e.name==="checkout.error"){show("error")}
    }});
  if(!new URLSearchParams(location.search).get("_ptxn"))show("error");
}catch(_){show("error")}
</script></body></html>`;
}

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
    scheduled_change?: { action?: string; effective_at?: string } | null;
    items?: { price?: { id?: string } }[];
  };
};

export async function handlePaddle(env: Env, event: PaddleEvent): Promise<string> {
  const userId = event.data.custom_data?.user_id;
  if (!userId) return "ignored: no user_id";
  const priceIds = (event.data.items ?? []).map((i) => i.price?.id).filter(Boolean) as string[];
  const renews = event.data.next_billed_at ? Math.floor(Date.parse(event.data.next_billed_at) / 1000) : null;
  // Cancelled in the portal: Paddle keeps the subscription active until the paid period ends and says when.
  const change = event.data.scheduled_change;
  const ends = change && (change.action === "cancel" || change.action === "pause") && change.effective_at
    ? Math.floor(Date.parse(change.effective_at) / 1000)
    : null;

  // Founding member: a one-time purchase, Pro for life.
  if (event.event_type === "transaction.completed" && env.PADDLE_PRICE_FOUNDER && priceIds.includes(env.PADDLE_PRICE_FOUNDER)) {
    await env.DB.prepare("UPDATE users SET plan = 'founder', billing = NULL, renews_at = NULL, ends_at = NULL, paddle_customer_id = ? WHERE id = ?")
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
         billing = ?, renews_at = ?, ends_at = ?, paddle_customer_id = ?, paddle_subscription_id = ? WHERE id = ?`
      )
        .bind(billing, ends ? null : renews, ends, event.data.customer_id ?? null, event.data.id, userId)
        .run();
      return "pro";
    }
    // past_due keeps Pro while Paddle retries the payment; Paddle cancels it if the retries fail.
    if (event.data.status === "canceled" || event.data.status === "paused") {
      await env.DB.prepare(
        "UPDATE users SET plan = CASE WHEN plan = 'founder' THEN 'founder' ELSE 'free' END, renews_at = NULL, ends_at = NULL WHERE id = ? AND paddle_subscription_id = ?"
      )
        .bind(userId, event.data.id)
        .run();
      return "free";
    }
  }
  return "ignored";
}
