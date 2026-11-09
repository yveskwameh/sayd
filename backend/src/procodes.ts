// Free Pro codes (Yves, 9 Nov 2026): codes the owner makes in the admin dashboard that give Pro for 1, 3, 6 or 12 months,
// with no card. He types the code himself (SAYDTRIAL, CAMPUS), picks how long, how many people can use it (one,
// a number, or no limit) and an optional last day. People enter it in Sayd's "Have a code?" box (the same box and
// endpoint as gifts), signed in, so each person can use a code once.
// - It starts a Pro pass, the same way a gift does: on a pass already, the months are added after its end.
// - Someone paying for Pro (Monthly, Yearly) or a founding member is turned away with a clear message (Yves).
// - When the months run out they're back on Free, with the usual "Pro ended" email (passes.ts).
// Discount codes for the checkout stay on Polar (codes.ts).

import { AuthError } from "./auth";
import { passStartedEmail, sendEmail } from "./emails";
import type { Env, User } from "./env";
import { grantPass } from "./passes";
import { now } from "./util";

export const PRO_CODE_MONTHS = [1, 3, 6, 12] as const;
const CODE_RE = /^[A-Z0-9]{3,40}$/;

type ProCode = {
  id: string;
  code: string;
  months: number;
  max_uses: number | null;
  used: number;
  ends_at: number | null;
  note: string | null;
  made_by: string | null;
  created_at: number;
  turned_off_at: number | null;
};

export type ProCodeRow = {
  id: string;
  code: string;
  months: number;
  maxUses: number | null;
  used: number;
  endsAt: number | null;
  note: string | null;
  createdAt: number;
  off: boolean;
  uses: { userId: string; name: string | null; email: string | null; at: number }[];
};

export type NewProCode = { code: string; months: number; maxUses?: number | null; endsAt?: number | null; note?: string };

export class ProCodeError extends Error {}

/** Letters and numbers only, in capitals ("saydtrial" and "SAYD-TRIAL" are both SAYDTRIAL). */
export function cleanProCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return CODE_RE.test(s) ? s : null;
}

export async function proCodeByCode(env: Env, code: string): Promise<ProCode | null> {
  return env.DB.prepare("SELECT * FROM pro_codes WHERE code = ?").bind(code).first<ProCode>();
}

/** Opens a free Pro code for a signed-in person. Same reply shape as a gift, from "Sayd". */
export async function openProCode(env: Env, user: User, code: string) {
  const c = await proCodeByCode(env, code);
  if (!c) throw new AuthError(404, "no_code", "We couldn't find that code. Check it and try again.");
  const t = now();
  if (c.turned_off_at || (c.ends_at && c.ends_at <= t)) throw new AuthError(409, "code_ended", "This code has ended, so it can't be used any more.");
  if (user.plan === "founder") throw new AuthError(409, "already_pro", "You're a founding member, so Pro is already yours for life. You don't need this code.");
  if (user.plan === "pro" && user.billing !== "pass" && !user.comped) {
    throw new AuthError(409, "already_pro", "You already pay for Pro, so this code can't be added to your account. It's for people on Free or on a Pro pass.");
  }
  const before = await env.DB.prepare("SELECT 1 FROM pro_code_uses WHERE code_id = ? AND user_id = ?").bind(c.id, user.id).first();
  if (before) throw new AuthError(409, "code_used", "You've already used this code. Each person can use it once.");
  // Claim a use first, so two people can't take the last one at once.
  const claimed = await env.DB.prepare(
    "UPDATE pro_codes SET used = used + 1 WHERE id = ? AND turned_off_at IS NULL AND (max_uses IS NULL OR used < max_uses)"
  )
    .bind(c.id)
    .run();
  if (!claimed.meta.changes) throw new AuthError(409, "code_used_up", "This code has been used by as many people as it allows.");
  const mine = await env.DB.prepare("INSERT OR IGNORE INTO pro_code_uses (code_id, user_id, months, used_at) VALUES (?, ?, ?, ?)")
    .bind(c.id, user.id, c.months, t)
    .run();
  const giveBack = () => env.DB.prepare("UPDATE pro_codes SET used = MAX(used - 1, 0) WHERE id = ?").bind(c.id).run();
  if (!mine.meta.changes) {
    await giveBack();
    throw new AuthError(409, "code_used", "You've already used this code. Each person can use it once.");
  }
  const extended = user.plan === "pro" && user.billing === "pass" && !!user.ends_at && user.ends_at > t;
  const outcome = await grantPass(env, user, `code:${c.id}:${user.id}`, c.months, null);
  if (outcome !== "pass") {
    await env.DB.prepare("DELETE FROM pro_code_uses WHERE code_id = ? AND user_id = ?").bind(c.id, user.id).run();
    await giveBack();
    throw new AuthError(409, "not_opened", "This code couldn't be added to your account. Write to hello@getsayd.xyz and we'll sort it out.");
  }
  const after = await env.DB.prepare("SELECT ends_at FROM users WHERE id = ?").bind(user.id).first<{ ends_at: number }>();
  const endsAt = after?.ends_at ?? t;
  await sendEmail(env, user.email, passStartedEmail(env, user.name, c.months, endsAt, extended, "Sayd"));
  return { months: c.months, endsAt, fromName: "Sayd", extended };
}

// MARK: Admin dashboard

export async function listProCodes(env: Env): Promise<ProCodeRow[]> {
  const t = now();
  const codes = (await env.DB.prepare("SELECT * FROM pro_codes ORDER BY created_at DESC LIMIT 500").all<ProCode>()).results ?? [];
  const uses =
    (
      await env.DB.prepare(
        `SELECT u.code_id, u.user_id, u.used_at, us.name, us.email FROM pro_code_uses u LEFT JOIN users us ON us.id = u.user_id
         ORDER BY u.used_at DESC LIMIT 5000`
      ).all<{ code_id: string; user_id: string; used_at: number; name: string | null; email: string | null }>()
    ).results ?? [];
  return codes.map((c) => ({
    id: c.id,
    code: c.code,
    months: c.months,
    maxUses: c.max_uses,
    used: c.used,
    endsAt: c.ends_at,
    note: c.note,
    createdAt: c.created_at,
    off: !!c.turned_off_at || (!!c.ends_at && c.ends_at <= t) || (c.max_uses !== null && c.used >= c.max_uses),
    uses: uses.filter((u) => u.code_id === c.id).map((u) => ({ userId: u.user_id, name: u.name, email: u.email, at: u.used_at })),
  }));
}

export async function createProCode(env: Env, input: NewProCode, by: string): Promise<ProCodeRow> {
  const code = cleanProCode(input.code);
  if (!code) throw new ProCodeError("Codes can only use letters and numbers, 3 to 40 of them.");
  if (code.startsWith("GIFT")) throw new ProCodeError("Codes can't start with GIFT. Those are kept for gifts.");
  if (!PRO_CODE_MONTHS.includes(input.months as (typeof PRO_CODE_MONTHS)[number])) throw new ProCodeError("Pick 1, 3, 6 or 12 months.");
  const maxUses = input.maxUses ?? null;
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100_000)) throw new ProCodeError("How many people can use it: a whole number from 1, or no limit.");
  const t = now();
  const endsAt = input.endsAt ?? null;
  if (endsAt !== null && endsAt <= t) throw new ProCodeError("The last day has to be in the future.");
  const note = typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, 200) : null;
  const id = crypto.randomUUID();
  const r = await env.DB.prepare(
    "INSERT OR IGNORE INTO pro_codes (id, code, months, max_uses, used, ends_at, note, made_by, created_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)"
  )
    .bind(id, code, input.months, maxUses, endsAt, note, by, t)
    .run();
  if (!r.meta.changes) throw new ProCodeError(`${code} is already a code. Pick another.`);
  const made = (await listProCodes(env)).find((c) => c.id === id);
  if (!made) throw new ProCodeError("The code was made, but couldn't be read back. Refresh in a moment.");
  return made;
}

/** Turns a code off now. People who already used it keep their months. */
export async function endProCode(env: Env, id: string): Promise<void> {
  const r = await env.DB.prepare("UPDATE pro_codes SET turned_off_at = ? WHERE id = ? AND turned_off_at IS NULL").bind(now(), id).run();
  if (!r.meta.changes) throw new ProCodeError("That code isn't there, or it's already off.");
}
