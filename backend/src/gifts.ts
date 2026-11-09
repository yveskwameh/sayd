// Gift passes (Yves, 9 Nov 2026). Someone buys a Pro pass for another person on getsayd.xyz/gift, no account needed.
// - The buyer picks how it reaches them: Sayd emails them right after paying or on a date (9am the buyer's time),
//   or the buyer gets the gift card and code by email to hand over themselves.
// - It's the same two pass products on Polar ($18 for 3 months, $54 for 12). The gift id rides in the checkout's
//   metadata, so the webhook knows it's a gift and never gives the months to the buyer.
// - The receiver opens it in Sayd: the email's button goes to getsayd.xyz/gift/open, which opens Sayd with the code,
//   or they type the code in Plan and account. The pass starts when it's opened (months add on to a running pass).
// - Refunds: an unopened gift's code stops working; an opened gift's months come back off, like a refunded pass.
// - Privacy: the receiver's email and the message are cleared 30 days after the gift is opened or refunded.

import { AuthError } from "./auth";
import { giftBuyerEmail, giftEmail, giftOpenedEmail, passStartedEmail, sendEmail } from "./emails";
import type { Env, User } from "./env";
import { grantPass, passProduct, refundPass } from "./passes";
import { polar } from "./polar";
import { looksLikeEmail, now, randomToken } from "./util";

const DAY = 86_400;
const ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0, O, 1, I, L
export const MESSAGE_MAX = 300;
export const NAME_MAX = 40;

export type Gift = {
  id: string;
  code: string;
  months: number;
  delivery: "email" | "me";
  to_name: string;
  to_email: string | null;
  from_name: string;
  message: string | null;
  send_at: number | null;
  status: "pending" | "paid" | "sent" | "opened" | "refunded";
  order_id: string | null;
  cents: number | null;
  buyer_email: string | null;
  created_at: number;
  paid_at: number | null;
  sent_at: number | null;
  send_tries: number;
  opened_at: number | null;
  opened_by: string | null;
  refunded_at: number | null;
};

function randomPart(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => ABC[b % ABC.length]).join("");
}

/** GIFT-7KQ4-M2XP. */
export function newCode(): string {
  return `GIFT-${randomPart(4)}-${randomPart(4)}`;
}

/** Accepts "gift-7kq4-m2xp", "7KQ4 M2XP", "GIFT7KQ4M2XP" and returns GIFT-7KQ4-M2XP, or null if it can't be one. */
export function cleanCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let s = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.startsWith("GIFT")) s = s.slice(4);
  if (s.length !== 8 || [...s].some((ch) => !ABC.includes(ch))) return null;
  return `GIFT-${s.slice(0, 4)}-${s.slice(4)}`;
}

const tidy = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
const tidyMessage = (v: unknown) =>
  typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, MESSAGE_MAX) : "";

export type GiftRequest = {
  months?: unknown;
  how?: unknown; // "email" or "me"
  toName?: unknown;
  toEmail?: unknown;
  fromName?: unknown;
  message?: unknown;
  sendOn?: unknown; // "YYYY-MM-DD" in the buyer's time zone, or empty for right after paying
  tzOffset?: unknown; // the browser's getTimezoneOffset(), in minutes
};

/** When a dated gift goes out: 9am on that day in the buyer's time zone. Null means right after paying. */
export function sendTime(sendOn: unknown, tzOffset: unknown, at = now()): number | null {
  if (sendOn === undefined || sendOn === null || sendOn === "") return null;
  const m = typeof sendOn === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(sendOn) : null;
  if (!m) throw new AuthError(400, "bad_date", "Pick the day to send it.");
  const tz = Number(tzOffset);
  const offset = Number.isFinite(tz) && Math.abs(tz) <= 14 * 60 ? Math.round(tz) : 0;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const utc = Date.UTC(y, mo, d, 9, 0) / 1000 + offset * 60;
  const check = new Date(Date.UTC(y, mo, d));
  if (check.getUTCMonth() !== mo || check.getUTCDate() !== d) throw new AuthError(400, "bad_date", "That day doesn't exist. Pick another.");
  // Today is fine (it goes now if 9am has passed). Not before today, and not more than a year ahead.
  if (utc < at - DAY) throw new AuthError(400, "bad_date", "That day has passed. Pick today or a day ahead.");
  if (utc > at + 366 * DAY) throw new AuthError(400, "bad_date", "Pick a day within the next year.");
  return utc;
}

/** Saves the gift as pending and returns Polar's checkout address. */
export async function startGiftCheckout(env: Env, body: GiftRequest): Promise<{ url: string; id: string }> {
  const months = Number(body.months) === 12 ? 12 : Number(body.months) === 3 ? 3 : 0;
  if (!months) throw new AuthError(400, "bad_months", "Pick 3 or 12 months.");
  const product = passProduct(env, months === 12 ? "pass12" : "pass3");
  const delivery = body.how === "me" ? "me" : "email";
  const toName = tidy(body.toName, NAME_MAX);
  const fromName = tidy(body.fromName, NAME_MAX);
  const message = tidyMessage(body.message);
  let toEmail: string | null = null;
  let sendAt: number | null = null;
  if (delivery === "email") {
    toEmail = tidy(body.toEmail, 254).toLowerCase();
    if (!looksLikeEmail(toEmail)) throw new AuthError(400, "bad_email", "Add their email, so we can send it.");
    sendAt = sendTime(body.sendOn, body.tzOffset);
  }
  if (!fromName) throw new AuthError(400, "bad_name", "Add your name, so they know who it's from.");
  if (!product || !env.POLAR_ACCESS_TOKEN) throw new AuthError(503, "billing_not_set_up", "Gifts open soon.");

  // A light guard against someone filling the table: at most 60 unpaid gifts started in 10 minutes.
  const t = now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM gifts WHERE status = 'pending' AND created_at > ?").bind(t - 600).first<{ n: number }>();
  if ((recent?.n ?? 0) >= 60) throw new AuthError(429, "busy", "Lots of gifts are being made right now. Try again in a few minutes.");

  const id = randomToken(12);
  let code = newCode();
  for (let i = 0; i < 3; i++) {
    const r = await env.DB.prepare(
      `INSERT OR IGNORE INTO gifts (id, code, months, delivery, to_name, to_email, from_name, message, send_at, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).bind(id, code, months, delivery, toName, toEmail, fromName, message || null, sendAt, t).run();
    if (r.meta.changes) break;
    code = newCode();
    if (i === 2) throw new AuthError(500, "try_again", "Something went wrong. Try again.");
  }

  const site = env.SITE_URL || "https://getsayd.xyz";
  const checkout = await polar<{ url: string }>(env, "POST", "/v1/checkouts/", {
    products: [product],
    metadata: { gift_id: id, kind: "gift" },
    success_url: `${site}/gift/thanks?id=${id}`,
    return_url: `${site}/gift`,
    allow_trial: false,
  });
  return { url: checkout!.url, id };
}

export async function giftById(env: Env, id: string): Promise<Gift | null> {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) return null;
  return env.DB.prepare("SELECT * FROM gifts WHERE id = ?").bind(id).first<Gift>();
}

export async function giftByCode(env: Env, code: unknown): Promise<Gift | null> {
  const c = cleanCode(code);
  return c ? env.DB.prepare("SELECT * FROM gifts WHERE code = ?").bind(c).first<Gift>() : null;
}

/** For the thank-you page after paying (the id is only in the buyer's success address). */
export function buyerView(g: Gift) {
  const paid = g.status !== "pending";
  return {
    status: g.status,
    months: g.months,
    delivery: g.delivery,
    toName: g.to_name,
    fromName: g.from_name,
    message: paid && g.status !== "refunded" ? g.message : null, // for the gift image on the thank-you page
    sendAt: g.send_at,
    sentAt: g.sent_at,
    code: paid && g.status !== "refunded" ? g.code : null,
  };
}

/** For the page the gift email opens (anyone holding the code). */
export function receiverView(g: Gift) {
  const state = g.status === "pending" ? "unpaid" : g.status === "refunded" ? "refunded" : g.status === "opened" ? "opened" : "ready";
  return { state, months: g.months, toName: g.to_name, fromName: g.from_name, message: state === "ready" ? g.message : null };
}

// MARK: Webhook

/** A paid or refunded gift order. Returns the webhook outcome. */
export async function handleGiftOrder(env: Env, type: string, d: { id: string; status?: string; net_amount?: number | null; customer?: { email?: string | null } | null; metadata?: Record<string, unknown> | null }): Promise<string> {
  const id = String(d.metadata?.gift_id ?? "");
  const gift = await giftById(env, id);
  if (!gift) return "ignored: gift not found";
  const t = now();
  if (type === "order.paid") {
    const claimed = await env.DB.prepare(
      "UPDATE gifts SET status = 'paid', order_id = ?, cents = ?, buyer_email = ?, paid_at = ?, send_at = COALESCE(send_at, ?) WHERE id = ? AND status = 'pending'"
    )
      .bind(d.id, typeof d.net_amount === "number" ? d.net_amount : null, d.customer?.email?.trim().toLowerCase() || null, t, t, id)
      .run();
    if (!claimed.meta.changes) return "ignored: gift already paid";
    const paid = (await giftById(env, id))!;
    await deliver(env, paid, true);
    return "gift";
  }
  if (type === "order.refunded") {
    if (d.status !== "refunded") return "ignored: partial refund";
    if (gift.status === "refunded") return "ignored: gift already refunded";
    await env.DB.prepare("UPDATE gifts SET status = 'refunded', refunded_at = ? WHERE id = ?").bind(t, id).run();
    if (gift.status === "opened" && gift.opened_by && gift.order_id) {
      const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(gift.opened_by).first<User>();
      if (user) return refundPass(env, user, gift.order_id);
    }
    return "gift_refunded";
  }
  return "ignored";
}

/**
 * Sends what's due for a paid gift: the buyer's copy (always, once, at payment), and the receiver's email when
 * it's due. A gift handed over by the buyer is "sent" as soon as the buyer has it.
 */
async function deliver(env: Env, g: Gift, atPayment: boolean): Promise<void> {
  const t = now();
  const due = g.delivery === "email" && (g.send_at ?? 0) <= t;
  if (g.delivery === "email" && due && g.to_email) {
    // Claim first, so the cron and the webhook can't both send it.
    const claimed = await env.DB.prepare("UPDATE gifts SET status = 'sent', sent_at = ? WHERE id = ? AND status = 'paid'").bind(t, g.id).run();
    if (claimed.meta.changes) {
      // Local test servers can't reach the email service; DEV_RETURN_CODES is never set on the live Worker.
      const ok = (await sendEmail(env, g.to_email, giftEmail(env, g))) || !!env.DEV_RETURN_CODES;
      // A failed send is tried again every 15 minutes, 6 times; after that it counts as sent (the buyer has the code).
      if (!ok) {
        await env.DB.prepare("UPDATE gifts SET status = CASE WHEN send_tries >= 5 THEN 'sent' ELSE 'paid' END, sent_at = CASE WHEN send_tries >= 5 THEN sent_at ELSE NULL END, send_tries = send_tries + 1 WHERE id = ? AND status = 'sent'")
          .bind(g.id)
          .run();
        console.log(JSON.stringify({ event: "gift_email_failed" }));
      }
    }
  }
  if (g.delivery === "me") await env.DB.prepare("UPDATE gifts SET status = 'sent', sent_at = ? WHERE id = ? AND status = 'paid'").bind(t, g.id).run();
  if (atPayment && g.buyer_email) {
    const kind = g.delivery === "me" ? "yours" : due ? "sent" : "scheduled";
    await sendEmail(env, g.buyer_email, giftBuyerEmail(env, g, kind));
  }
}

/** Every 15 minutes: dated gifts whose day has come. Returns how many went out. */
export async function sendDueGifts(env: Env): Promise<number> {
  const due = await env.DB.prepare("SELECT * FROM gifts WHERE status = 'paid' AND delivery = 'email' AND send_at <= ? LIMIT 50")
    .bind(now())
    .all<Gift>()
    .catch(() => null);
  let sent = 0;
  for (const g of due?.results ?? []) {
    await deliver(env, g, false);
    const after = await giftById(env, g.id);
    if (after?.status === "sent") sent++;
  }
  return sent;
}

/** Daily: unpaid gifts older than 3 days go; the receiver's email and the message go 30 days after it's opened or refunded. */
export async function tidyGifts(env: Env): Promise<void> {
  const t = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM gifts WHERE status = 'pending' AND created_at < ?").bind(t - 3 * DAY),
    env.DB.prepare(
      "UPDATE gifts SET to_email = NULL, message = NULL WHERE (to_email IS NOT NULL OR message IS NOT NULL) AND ((status = 'opened' AND opened_at < ?1) OR (status = 'refunded' AND refunded_at < ?1))"
    ).bind(t - 30 * DAY),
  ]).catch(() => null);
}

// MARK: Opening a gift

export type Opened = { months: number; endsAt: number; fromName: string; extended: boolean };

/** Opens a gift for the signed-in person: the pass starts now, or its months add on to a pass already running. */
export async function openGift(env: Env, user: User, codeInput: unknown): Promise<Opened> {
  const code = cleanCode(codeInput);
  if (!code) throw new AuthError(400, "bad_code", "That doesn't look like a gift code. It looks like GIFT-7KQ4-M2XP.");
  const g = await giftByCode(env, code);
  if (!g || g.status === "pending") throw new AuthError(404, "no_gift", "We couldn't find that gift code. Check it and try again.");
  if (g.status === "refunded") throw new AuthError(409, "gift_refunded", "This gift was refunded, so it can't be opened any more.");
  if (g.status === "opened") {
    throw new AuthError(409, "gift_opened", g.opened_by === user.id ? "You've already opened this gift." : "This gift has already been opened.");
  }
  if (user.plan === "founder") throw new AuthError(409, "already_pro", "You're a founding member, so Pro is already yours for life. The code still works, so you can pass it on.");
  if (user.plan === "pro" && user.billing !== "pass" && !user.comped) {
    throw new AuthError(409, "already_pro", "You're on a Pro plan right now, so a gift can't be added. The code still works: open it once your plan ends, or pass it on.");
  }
  // Claim it first, so the same code can't be opened twice at once.
  const t = now();
  const claimed = await env.DB.prepare("UPDATE gifts SET status = 'opened', opened_at = ?, opened_by = ? WHERE id = ? AND status IN ('paid', 'sent')")
    .bind(t, user.id, g.id)
    .run();
  if (!claimed.meta.changes) throw new AuthError(409, "gift_opened", "This gift has already been opened.");
  const extended = user.plan === "pro" && user.billing === "pass" && !!user.ends_at && user.ends_at > t;
  const outcome = await grantPass(env, user, g.order_id!, g.months, g.cents);
  if (outcome !== "pass") {
    // Shouldn't happen (checked above); put the gift back so the code still works.
    await env.DB.prepare("UPDATE gifts SET status = 'sent', opened_at = NULL, opened_by = NULL WHERE id = ?").bind(g.id).run();
    throw new AuthError(409, "not_opened", "This gift couldn't be added to your account. Write to hello@getsayd.xyz and we'll sort it out.");
  }
  const after = await env.DB.prepare("SELECT ends_at FROM users WHERE id = ?").bind(user.id).first<{ ends_at: number }>();
  const endsAt = after?.ends_at ?? t;
  await sendEmail(env, user.email, passStartedEmail(env, user.name, g.months, endsAt, extended, g.from_name));
  if (g.buyer_email) await sendEmail(env, g.buyer_email, giftOpenedEmail(env, g));
  return { months: g.months, endsAt, fromName: g.from_name, extended };
}

// MARK: Admin dashboard

export type GiftRow = {
  id: string;
  months: number;
  delivery: "email" | "me";
  toName: string;
  fromName: string;
  status: Gift["status"];
  cents: number | null;
  sendAt: number | null;
  paidAt: number | null;
  openedAt: number | null;
  openedBy: string | null;
  refundedAt: number | null;
};

/** Every paid gift, newest first (unpaid checkouts aren't gifts yet). */
export async function listGifts(env: Env, limit = 200): Promise<GiftRow[]> {
  const rows = await env.DB.prepare("SELECT * FROM gifts WHERE status != 'pending' ORDER BY paid_at DESC LIMIT ?").bind(limit).all<Gift>();
  return (rows.results ?? []).map((g) => ({
    id: g.id,
    months: g.months,
    delivery: g.delivery,
    toName: g.to_name,
    fromName: g.from_name,
    status: g.status,
    cents: g.cents,
    sendAt: g.send_at,
    paidAt: g.paid_at,
    openedAt: g.opened_at,
    openedBy: g.opened_by,
    refundedAt: g.refunded_at,
  }));
}
