// Discount codes for the admin dashboard's Codes screen (Yves, 7 Nov 2026), made on Polar with the server's token.
// Three kinds, set by the money plan:
// - student: 30% off Pro for the first 12 months, one use. Handed out by hand to people who write from a school address.
// - creator: 20% off the first Pro payment, one use per person, any number of people. The creator earns 20% of what
//   Sayd receives from payments made with their code (paid by hand each month), so the list shows what each one is owed.
// - test: 100% off one purchase (any plan or pass), one use, for Yves's test accounts.
// - custom (Yves, 9 Nov 2026): he picks everything. The code, the percentage off, which plans, how long the discount
//   lasts on a monthly or yearly plan (the first payment, a number of months, or every payment), how many people can
//   use it (or no limit) and a last day. Each person can use it once.
// Codes never apply to products other than Pro (and Founding for test codes), so new products are never discounted by accident.
// The token needs discounts read and write (SETUP.md).

import type { Env } from "./env";
import { polar } from "./polar";
import { now } from "./util";

export type CodeKind = "student" | "creator" | "test" | "custom" | "other";
export type CodePlan = "monthly" | "yearly" | "founder" | "pass3" | "pass12";

export type CodeRow = {
  id: string;
  code: string | null;
  name: string;
  kind: CodeKind;
  creator: string | null;          // creator codes: who it's for
  percent: number;                 // 30 = 30% off
  duration: "once" | "forever" | "repeating";
  months: number | null;           // repeating: how many months
  maxUses: number | null;          // across everyone
  perPerson: number | null;
  used: number;
  endsAt: number | null;
  startsAt: number | null;
  createdAt: number;
  products: string[];              // product names it works on
  note: string | null;             // who it's for (student, test and custom codes)
  off: boolean;                    // ended or used up
  commissionPct: number | null;    // creator codes
  // Creator codes: payments made with the code, after discounts and refunds, before tax, in cents.
  sales: { thisMonth: number; lastMonth: number; total: number; orders: number } | null;
};

export type NewCode = {
  kind: "student" | "creator" | "test" | "custom";
  name?: string;
  code?: string;
  endsAt?: number | null;
  // custom only
  percent?: number;
  plans?: CodePlan[];
  duration?: "once" | "repeating" | "forever";
  months?: number | null;
  maxUses?: number | null;
};

type PolarDiscount = {
  id: string;
  name: string;
  code: string | null;
  basis_points?: number;
  duration: "once" | "forever" | "repeating";
  duration_in_months?: number | null;
  max_redemptions: number | null;
  max_redemptions_per_customer: number | null;
  redemptions_count: number;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  metadata: Record<string, string | number | boolean>;
  products: { id: string; name: string }[];
};

type Page<T> = { items: T[]; pagination: { max_page: number } };
const unix = (iso: string | null | undefined) => (iso ? Math.floor(Date.parse(iso) / 1000) : null);
const CODE_RE = /^[A-Za-z0-9]{3,40}$/;
export class CodeError extends Error {}

/** Letters and numbers people won't misread (no 0, O, 1, I, L). */
function randomPart(length: number): string {
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

function kindOf(d: PolarDiscount): CodeKind {
  const k = String(d.metadata?.kind ?? "");
  if (k === "student" || k === "creator" || k === "test" || k === "custom") return k;
  // Codes made by hand in Polar before this screen existed: guess from the name Claude's directions used.
  const n = d.name.toLowerCase();
  if (n.startsWith("student")) return "student";
  if (n.startsWith("creator")) return "creator";
  if (n.startsWith("test")) return "test";
  return "other";
}

async function allPages<T>(env: Env, path: string, query: Record<string, string>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= 20; page++) {
    const qs = new URLSearchParams({ ...query, page: String(page), limit: "100" });
    const r = await polar<Page<T>>(env, "GET", `${path}?${qs}`);
    out.push(...(r?.items ?? []));
    if (!r || page >= r.pagination.max_page) break;
  }
  return out;
}

/** Every code on Polar, newest first, with what creator codes brought in. */
export async function listCodes(env: Env): Promise<CodeRow[]> {
  const discounts = await allPages<PolarDiscount>(env, "/v1/discounts/", { sorting: "-created_at" });
  const t = now();
  const d0 = new Date();
  const monthStart = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1) / 1000;
  const lastMonthStart = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() - 1, 1) / 1000;
  const rows: CodeRow[] = [];
  for (const d of discounts) {
    const kind = kindOf(d);
    let sales: CodeRow["sales"] = null;
    if (kind === "creator") {
      const orders = await allPages<{ status: string; net_amount: number; refunded_amount: number; created_at: string }>(env, "/v1/orders/", { discount_id: d.id });
      sales = { thisMonth: 0, lastMonth: 0, total: 0, orders: 0 };
      for (const o of orders) {
        if (o.status !== "paid" && o.status !== "partially_refunded") continue;
        const kept = Math.max(0, (o.net_amount ?? 0) - (o.refunded_amount ?? 0));
        const at = unix(o.created_at) ?? 0;
        sales.total += kept;
        sales.orders++;
        if (at >= monthStart) sales.thisMonth += kept;
        else if (at >= lastMonthStart) sales.lastMonth += kept;
      }
    }
    const endsAt = unix(d.ends_at);
    rows.push({
      id: d.id,
      code: d.code,
      name: d.name,
      kind,
      creator: kind === "creator" ? String(d.metadata?.creator ?? d.code ?? "") || null : null,
      percent: Math.round((d.basis_points ?? 0) / 100),
      duration: d.duration,
      months: d.duration === "repeating" ? d.duration_in_months ?? null : null,
      maxUses: d.max_redemptions,
      perPerson: d.max_redemptions_per_customer,
      used: d.redemptions_count,
      endsAt,
      startsAt: unix(d.starts_at),
      createdAt: unix(d.created_at) ?? t,
      products: (d.products ?? []).map((p) => p.name),
      note: d.metadata?.note ? String(d.metadata.note) : null,
      off: (endsAt !== null && endsAt <= t) || (d.max_redemptions !== null && d.redemptions_count >= d.max_redemptions),
      commissionPct: kind === "creator" ? Number(d.metadata?.commission_pct ?? 20) : null,
      sales,
    });
  }
  return rows;
}

/** Makes a code. Returns the new row, or throws CodeError with a message for the dashboard. */
export async function createCode(env: Env, input: NewCode, by: string): Promise<CodeRow> {
  const pro = [env.POLAR_PRODUCT_MONTHLY, env.POLAR_PRODUCT_YEARLY].filter(Boolean) as string[];
  if (pro.length < 2) throw new CodeError("The Pro products aren't set up on this server.");
  const endsAt = input.endsAt && input.endsAt > now() ? new Date(input.endsAt * 1000).toISOString() : null;
  let body: Record<string, unknown>;
  if (input.kind === "creator") {
    const name = (input.name ?? "").trim();
    if (name.length < 2 || name.length > 60) throw new CodeError("Write the creator's name.");
    const code = (input.code ?? name.replace(/[^A-Za-z0-9]/g, "")).toUpperCase();
    if (!CODE_RE.test(code)) throw new CodeError("Codes can only use letters and numbers, 3 to 40 of them.");
    body = {
      type: "percentage", name: "Creator code: 20% off Pro", code, basis_points: 2000, duration: "once",
      max_redemptions_per_customer: 1, products: pro, ends_at: endsAt,
      metadata: { kind: "creator", creator: name, commission_pct: 20, made_by: by },
    };
  } else if (input.kind === "student") {
    const code = (input.code ?? `STUDENT${randomPart(4)}`).toUpperCase();
    if (!CODE_RE.test(code)) throw new CodeError("Codes can only use letters and numbers, 3 to 40 of them.");
    body = {
      type: "percentage", name: "Student: 30% off Pro for a year", code, basis_points: 3000, duration: "repeating",
      duration_in_months: 12, max_redemptions: 1, products: pro, ends_at: endsAt,
      metadata: { kind: "student", made_by: by, ...(input.name ? { note: input.name.slice(0, 200) } : {}) },
    };
  } else if (input.kind === "custom") {
    const code = (input.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!CODE_RE.test(code)) throw new CodeError("Type the code: letters and numbers, 3 to 40 of them.");
    const percent = Number(input.percent);
    if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw new CodeError("The discount is a whole percentage from 1 to 100.");
    const productOf: Record<CodePlan, string | undefined> = {
      monthly: env.POLAR_PRODUCT_MONTHLY, yearly: env.POLAR_PRODUCT_YEARLY, founder: env.POLAR_PRODUCT_FOUNDER,
      pass3: env.POLAR_PRODUCT_PASS3, pass12: env.POLAR_PRODUCT_PASS12,
    };
    const plans = [...new Set(input.plans ?? [])].filter((p): p is CodePlan => p in productOf);
    if (!plans.length) throw new CodeError("Pick at least one plan the code works on.");
    const products = plans.map((p) => productOf[p]).filter(Boolean) as string[];
    if (products.length !== plans.length) throw new CodeError("One of those plans isn't set up on this server yet.");
    const duration = input.duration ?? "once";
    if (!["once", "repeating", "forever"].includes(duration)) throw new CodeError("Pick how long the discount lasts.");
    const months = duration === "repeating" ? Number(input.months) : null;
    if (duration === "repeating" && (!Number.isInteger(months) || months! < 1 || months! > 36)) throw new CodeError("The number of months is from 1 to 36.");
    const maxUses = input.maxUses ?? null;
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100_000)) throw new CodeError("How many people can use it: a whole number from 1, or no limit.");
    const lasts = duration === "once" ? "first payment" : duration === "forever" ? "every payment" : `${months} months`;
    body = {
      type: "percentage", name: `${percent}% off, ${lasts}`.slice(0, 80), code, basis_points: percent * 100, duration,
      ...(duration === "repeating" ? { duration_in_months: months } : {}),
      max_redemptions: maxUses, max_redemptions_per_customer: 1, products, ends_at: endsAt,
      metadata: { kind: "custom", made_by: by, plans: plans.join(","), ...(input.name ? { note: input.name.slice(0, 200) } : {}) },
    };
  } else {
    const all = [...pro, env.POLAR_PRODUCT_FOUNDER, env.POLAR_PRODUCT_PASS3, env.POLAR_PRODUCT_PASS12].filter(Boolean) as string[];
    const code = (input.code ?? `TEST${randomPart(6)}`).toUpperCase();
    if (!CODE_RE.test(code)) throw new CodeError("Codes can only use letters and numbers, 3 to 40 of them.");
    body = {
      type: "percentage", name: "Test: 100% off", code, basis_points: 10000, duration: "once",
      max_redemptions: 1, products: all, ends_at: endsAt,
      metadata: { kind: "test", made_by: by, ...(input.name ? { note: input.name.slice(0, 200) } : {}) },
    };
  }
  try {
    await polar(env, "POST", "/v1/discounts/", body);
  } catch (e) {
    const status = (e as { polarStatus?: number }).polarStatus;
    if (status === 403 || status === 401) throw new CodeError("The server's Polar token can't make discounts yet. Add discounts read and write to it (backend SETUP.md).");
    if (status === 422 || status === 409) throw new CodeError(`Polar refused the code ${String(body.code)}. It may already exist; try another.`);
    throw new CodeError("Polar didn't answer. Try again in a moment.");
  }
  const rows = await listCodes(env);
  const made = rows.find((r) => r.code === body.code);
  if (!made) throw new CodeError("The code was made, but Polar didn't list it yet. Refresh in a moment.");
  return made;
}

/** Turns a code off by ending it now. Polar keeps it, so its history and creator sales stay. */
export async function endCode(env: Env, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new CodeError("That isn't a code.");
  try {
    await polar(env, "PATCH", `/v1/discounts/${id}`, { ends_at: new Date().toISOString() });
  } catch (e) {
    const status = (e as { polarStatus?: number }).polarStatus;
    if (status === 403 || status === 401) throw new CodeError("The server's Polar token can't change discounts yet. Add discounts write to it.");
    throw new CodeError("Polar didn't answer. Try again in a moment.");
  }
}
