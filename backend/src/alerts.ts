// Alerts and the daily digest (admin dashboard phase 2, Yves, 6 Nov 2026). Each alert goes to ALERTS_TO by email
// and to every phone or computer that turned on notifications in the dashboard (web push). Owners switch each
// alert on or off in the dashboard (Alerts); settings key alerts_off lists the ones that are off.
// The checks run every 15 minutes from the cron. Counts only, never what anyone said.

import { capacityUse, type Usage } from "../../admin/shared/costs";
import { pushAll } from "../../admin/shared/webpush";
import { recentEmails } from "./admin";
import { alertEmail, digestEmail, sendEmail, SIGN_IN_SUBJECT } from "./emails";
import type { Env } from "./env";
import { MRR_SQL } from "./stats";
import { dollars, now } from "./util";

export type AlertKind = "capacity" | "errors" | "health" | "webhook" | "bounces" | "refunds" | "budget" | "digest" | "signin" | "test";

const ADMIN = "https://admin.getsayd.xyz";
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

async function setting(env: Env, key: string): Promise<string | null> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<{ value: string }>().catch(() => null);
  return r?.value ?? null;
}

async function putSetting(env: Env, key: string, value: string) {
  await env.DB.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  )
    .bind(key, value, now())
    .run();
}

export async function alertIsOn(env: Env, kind: AlertKind): Promise<boolean> {
  const off = (await setting(env, "alerts_off")) ?? "";
  return !off.split(",").includes(kind);
}

/**
 * Sends one alert by email and push, at most once per `every` seconds for the same kind and dedupe key,
 * and writes it to alerts_log. Returns false when it was off, already sent, or nothing could be sent.
 */
export async function raise(
  env: Env,
  kind: AlertKind,
  a: { title: string; lines: string[]; url?: string; tag: string; push?: string },
  opts: { dedupe?: string; every?: number; email?: boolean; pushedElsewhere?: number } = {}
): Promise<boolean> {
  try {
    if (kind !== "test" && !(await alertIsOn(env, kind))) return false;
    const dedupe = opts.dedupe ?? "";
    const every = opts.every ?? 3600;
    const last = await env.DB.prepare("SELECT max(created_at) t FROM alerts_log WHERE kind = ? AND dedupe = ?").bind(kind, dedupe).first<{ t: number | null }>();
    if (last?.t && now() - last.t < every) return false;

    const to = env.ALERTS_TO || env.REPLY_TO;
    const emailed = opts.email === false || !to ? false : await sendEmail(env, to, alertEmail(env, { title: a.title, lines: a.lines, url: a.url, tag: a.tag }));
    // The dashboard's health check pushes by itself (the backend may be the thing that's down) and passes the count.
    const pushed = opts.pushedElsewhere ?? (await pushAll(env.DB, { title: a.title, body: a.push ?? a.lines[0] ?? "", url: a.url ?? `${ADMIN}/alerts`, tag: kind }));
    await env.DB.prepare("INSERT INTO alerts_log (kind, dedupe, title, body, emailed, pushed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(kind, dedupe, a.title, a.push ?? a.lines.join(" "), emailed ? 1 : 0, pushed, now())
      .run();
    console.log(JSON.stringify({ event: "alert", kind, emailed, pushed }));
    return emailed || pushed > 0;
  } catch (e) {
    console.log(JSON.stringify({ event: "alert_failed", kind, message: String(e).slice(0, 200) }));
    return false;
  }
}

// MARK: Counting cloud requests for the error alert

/** Adds one cloud request (and whether it failed) to the current 15-minute bucket. */
export function countRequest(env: Env, failed: boolean): Promise<unknown> {
  const bucket = Math.floor(now() / 900);
  return env.DB.prepare(
    `INSERT INTO request_buckets (bucket, requests, errors) VALUES (?, 1, ?)
     ON CONFLICT(bucket) DO UPDATE SET requests = requests + 1, errors = errors + excluded.errors`
  )
    .bind(bucket, failed ? 1 : 0)
    .run()
    .catch(() => null);
}

// MARK: The checks

type DayRow = Usage & { requests: number };

async function dayUsage(env: Env, d: string): Promise<DayRow[]> {
  const r = await env.DB.prepare(
    `SELECT provider, model, kind, requests, audio_seconds audioSeconds, billed_seconds billedSeconds, input_tokens inputTokens, output_tokens outputTokens
     FROM ai_daily WHERE day = ?`
  )
    .bind(d)
    .all<DayRow>()
    .catch(() => null);
  return r?.results ?? [];
}

const unitText = (u: { used: number; limit: number; unit: string }) =>
  u.unit === "seconds"
    ? `${(u.used / 3600).toFixed(1)} of ${u.limit / 3600} hours of audio`
    : `${u.used.toLocaleString("en-US")} of ${u.limit.toLocaleString("en-US")} ${u.unit}`;

/** AI capacity: a free daily allowance passed 80% (and again at 100%). Once a day per allowance and level. */
async function checkCapacity(env: Env): Promise<void> {
  const today = day(now());
  const groqPlan = (await setting(env, "groq_plan")) === "developer" ? "developer" : "free";
  for (const u of capacityUse(await dayUsage(env, today), groqPlan)) {
    const level = u.pct >= 100 ? 100 : u.pct >= 80 ? 80 : 0;
    if (!level) continue;
    const full = level === 100;
    await raise(
      env,
      "capacity",
      {
        title: full ? `${u.name} used up for today` : `${u.name} at ${Math.floor(u.pct)}% of today's free limit`,
        lines: [
          `Today Sayd used ${unitText(u)} on the free plan.`,
          full
            ? "Until it resets, cloud dictation falls back to the backup engine or to Apple's engine on each Mac."
            : "If it reaches 100%, cloud dictation falls back to the backup engine or to Apple's engine on each Mac.",
        ],
        url: `${ADMIN}/infrastructure`,
        tag: `${Math.min(100, Math.floor(u.pct))}%`,
      },
      { dedupe: `${today}:${u.name}:${level}`, every: 86_400 }
    );
  }
}

/** Backend errors: more than 2% of cloud requests failed in the last full 15 minutes (and at least 3 failures). */
async function checkErrors(env: Env): Promise<void> {
  const bucket = Math.floor(now() / 900) - 1;
  const r = await env.DB.prepare("SELECT requests, errors FROM request_buckets WHERE bucket = ?").bind(bucket).first<{ requests: number; errors: number }>().catch(() => null);
  if (!r || r.errors < 3 || r.errors / r.requests <= 0.02) return;
  const pct = Math.round((r.errors * 100) / r.requests);
  await raise(
    env,
    "errors",
    {
      title: `${pct}% of cloud requests failed`,
      lines: [
        `${r.errors} of ${r.requests} cloud requests failed in the last 15 minutes.`,
        "People still get their words from Apple's engine on their Mac, but cloud dictation isn't working well. A deploy or an AI provider is the usual cause.",
      ],
      url: `${ADMIN}/infrastructure`,
      tag: `${pct}%`,
      push: `${r.errors} of ${r.requests} cloud requests failed in the last 15 minutes.`,
    },
    { dedupe: "errors", every: 3600 }
  );
}

/** Emails bouncing: sign-in code emails bounced above 5% in the last hour (at least 2 bounces). */
async function checkBounces(env: Env): Promise<void> {
  if (!env.RESEND_API_KEY) return;
  const list = await recentEmails(env, 100).catch(() => null);
  if (!list) return;
  const since = now() - 3600;
  // Sign-in code emails: "482 913 is your Sayd code", and "Your Sayd sign-in code" (sent on 11 Nov 2026 only).
  const codes = list.emails.filter((e) => e.createdAt >= since && (e.subject === SIGN_IN_SUBJECT || / is your Sayd code$/.test(e.subject)));
  const bounced = codes.filter((e) => e.status === "bounced").length;
  if (bounced < 2 || bounced / codes.length <= 0.05) return;
  await raise(
    env,
    "bounces",
    {
      title: "Sign-in emails are bouncing",
      lines: [
        `${bounced} of ${codes.length} sign-in code emails in the last hour bounced, so those people can't sign in with email.`,
        "The Emails screen shows which addresses bounced.",
      ],
      url: `${ADMIN}/emails`,
      tag: `${bounced} bounced`,
    },
    { dedupe: "bounces", every: 6 * 3600 }
  );
}

/** Every 15 minutes (cron): the checks above, then the digest when it's time. */
export async function runChecks(env: Env): Promise<void> {
  await Promise.all([
    checkCapacity(env).catch(() => null),
    checkErrors(env).catch(() => null),
    checkBounces(env).catch(() => null),
    sendDigestIfDue(env).catch(() => null),
  ]);
}

/**
 * Daily clean-up: request buckets older than 2 days, alert history older than 90 days, plan events older than 400,
 * and records of what the team did to an account older than 2 years (the Privacy page promises this).
 */
export async function trimAlerts(env: Env): Promise<void> {
  const t = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM request_buckets WHERE bucket < ?").bind(Math.floor((t - 2 * 86_400) / 900)),
    env.DB.prepare("DELETE FROM alerts_log WHERE created_at < ?").bind(t - 90 * 86_400),
    env.DB.prepare("DELETE FROM plan_events WHERE created_at < ?").bind(t - 400 * 86_400),
    env.DB.prepare("DELETE FROM admin_audit WHERE action LIKE 'user.%' AND created_at < ?").bind(t - 730 * 86_400),
  ]).catch(() => null);
}

// MARK: Plan events (for the digest) and refund alerts, from the Polar webhook

export async function notePlanEvent(env: Env, kind: "pro_started" | "founder" | "cancelled" | "ended" | "refund" | "pass" | "gift", cents?: number | null) {
  await env.DB.prepare("INSERT INTO plan_events (kind, cents, created_at) VALUES (?, ?, ?)").bind(kind, cents ?? null, now()).run().catch(() => null);
}

// MARK: The daily digest

/** Sends the digest once a day, in the first check after the chosen hour (UTC; 8 = 9am in Lagos). */
export async function sendDigestIfDue(env: Env, force = false): Promise<boolean> {
  const t = now();
  const hour = Number((await setting(env, "digest_hour_utc")) ?? "8");
  const today = day(t);
  if (!force) {
    if (new Date(t * 1000).getUTCHours() < hour) return false;
    if ((await setting(env, "digest_sent")) === today) return false;
    if (!(await alertIsOn(env, "digest"))) return false;
    // Claim today's digest first, so two overlapping runs can't both send it.
    await putSetting(env, "digest_sent", today);
  }
  const d = await digestData(env);
  const to = env.ALERTS_TO || env.REPLY_TO;
  const emailed = to ? await sendEmail(env, to, digestEmail(env, d)) : false;
  const pushed = await pushAll(env.DB, { title: `Sayd yesterday: ${d.headline}`, body: d.pushBody, url: `${ADMIN}/`, tag: "digest" });
  await env.DB.prepare("INSERT INTO alerts_log (kind, dedupe, title, body, emailed, pushed, created_at) VALUES ('digest', ?, ?, ?, ?, ?, ?)")
    .bind(today, `Sayd yesterday: ${d.headline}`, d.pushBody, emailed ? 1 : 0, pushed, t)
    .run()
    .catch(() => null);
  console.log(JSON.stringify({ event: "digest", emailed, pushed }));
  return emailed || pushed > 0;
}

/** Yesterday (UTC) in numbers: sign-ups, plan changes, MRR, people active, and the busiest AI allowance. */
export async function digestData(env: Env) {
  const t = now();
  const yStart = Math.floor(t / 86_400) * 86_400 - 86_400;
  const yEnd = yStart + 86_400;
  const yesterday = day(yStart);
  const groqPlan = (await setting(env, "groq_plan")) === "developer" ? "developer" : "free";

  const [signups, events, mrr, users, active, alerts, usage] = await Promise.all([
    env.DB.prepare("SELECT count(*) n FROM users WHERE created_at >= ? AND created_at < ? AND is_test = 0").bind(yStart, yEnd).first<{ n: number }>(),
    env.DB.prepare("SELECT kind, count(*) n, coalesce(sum(cents), 0) cents FROM plan_events WHERE created_at >= ? AND created_at < ? GROUP BY kind")
      .bind(yStart, yEnd)
      .all<{ kind: string; n: number; cents: number }>()
      .catch(() => ({ results: [] as { kind: string; n: number; cents: number }[] })),
    env.DB.prepare(MRR_SQL).first<{ mrr: number }>(),
    env.DB.prepare("SELECT count(*) n FROM users WHERE is_test = 0").first<{ n: number }>(),
    env.DB.prepare("SELECT count(DISTINCT user_id) n FROM sessions WHERE last_used_at >= ?").bind(yStart).first<{ n: number }>(),
    env.DB.prepare("SELECT count(*) n FROM alerts_log WHERE created_at >= ? AND created_at < ? AND kind NOT IN ('digest', 'test')").bind(yStart, yEnd).first<{ n: number }>().catch(() => null),
    dayUsage(env, yesterday),
  ]);
  const ev = (k: string) => events.results.find((e) => e.kind === k)?.n ?? 0;
  const refunds = events.results.find((e) => e.kind === "refund");
  const requests = usage.reduce((a, r) => a + r.requests, 0);
  const peak = capacityUse(usage, groqPlan)[0];
  const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  const rows: [string, string][] = [
    ["Sign-ups", String(signups?.n ?? 0)],
    ["New Pro", String(ev("pro_started"))],
    ["New founding members", String(ev("founder"))],
    ["Cancelled (ends later)", String(ev("cancelled"))],
    ["Pro ended", String(ev("ended"))],
    ...(refunds ? [["Refunds", `${refunds.n}, ${dollars(refunds.cents)}`] as [string, string]] : []),
    ["MRR now", dollars(mrr?.mrr ?? 0)],
    ["People in Sayd", `${(users?.n ?? 0).toLocaleString("en-US")}, ${active?.n ?? 0} active yesterday`],
    ["Cloud requests", requests.toLocaleString("en-US")],
    ["Busiest free AI limit", peak ? `${Math.round(peak.pct)}%, ${peak.name}` : "Under 1%"],
    ["Alerts", String(alerts?.n ?? 0)],
  ];
  const parts = [s(signups?.n ?? 0, "sign-up"), ev("pro_started") ? `${ev("pro_started")} new Pro` : "", ev("founder") ? s(ev("founder"), "new founder") : ""].filter(Boolean);
  const headline = parts.join(", ");
  const pushBody = `${headline}. MRR ${dollars(mrr?.mrr ?? 0)}. Busiest AI limit ${peak ? Math.round(peak.pct) : 0}%.`;
  const note = peak && peak.pct >= 60 ? `${peak.name} reached ${Math.round(peak.pct)}% of Groq's free daily limit. At 100% cloud dictation falls back.` : undefined;
  return { day: yesterday, headline, rows, note, pushBody };
}
