// Anonymous app usage data (Yves, 6 Nov 2026). The Mac app counts what happens on the Mac (dictations by engine,
// setup steps reached, features used, fallbacks) and sends the day's counts about once a day, unless the person
// turned it off in Settings, AI and privacy. No account id, no device id: the request carries no sign-in, and the
// server keeps no IP and no single event, only daily totals per app version (app_events_daily).

import type { Env } from "./env";

type Incoming = { day?: unknown; app?: unknown; events?: unknown };
type Counted = { n: string; d: string; c: number; s: number };

const NAME = /^[a-z][a-z0-9_]{0,39}$/;
const DETAIL = /^[a-z0-9_.:+-]{0,40}$/;
const VERSION = /^[0-9A-Za-z .()-]{1,24}$/;
const MAX_EVENTS = 100;

/** Checks one batch and returns the rows to add, or a reason it was refused. */
export function readBatch(body: Incoming, today = new Date()): { day: string; app: string; events: Counted[] } | { error: string } {
  const day = typeof body.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : null;
  if (!day) return { error: "Missing day." };
  // Counts from the last 7 days (a Mac that was off for a while sends them late); nothing from the future.
  const t = Date.parse(`${day}T00:00:00Z`);
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (!(t <= start && t >= start - 7 * 86_400_000)) return { error: "That day is too old or in the future." };
  const app = typeof body.app === "string" && VERSION.test(body.app) ? body.app : "";
  if (!Array.isArray(body.events) || body.events.length === 0) return { error: "No events." };
  if (body.events.length > MAX_EVENTS) return { error: `At most ${MAX_EVENTS} counts at a time.` };
  const events: Counted[] = [];
  for (const raw of body.events as Record<string, unknown>[]) {
    const n = raw?.n, d = raw?.d ?? "", c = raw?.c, s = raw?.s ?? 0;
    if (typeof n !== "string" || !NAME.test(n)) return { error: "Bad event name." };
    if (typeof d !== "string" || !DETAIL.test(d)) return { error: "Bad event detail." };
    if (typeof c !== "number" || !Number.isInteger(c) || c < 1 || c > 100_000) return { error: "Bad count." };
    if (typeof s !== "number" || !Number.isInteger(s) || s < 0 || s > 100_000_000) return { error: "Bad total." };
    events.push({ n, d, c, s });
  }
  return { day, app, events };
}

export async function addEvents(env: Env, b: { day: string; app: string; events: Counted[] }): Promise<void> {
  await env.DB.batch(
    b.events.map((e) =>
      env.DB.prepare(
        `INSERT INTO app_events_daily (day, name, detail, app_version, count, total) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(day, name, detail, app_version) DO UPDATE SET count = count + excluded.count, total = total + excluded.total`
      ).bind(b.day, e.n, e.d, b.app, e.c, e.s)
    )
  );
}

/** Daily clean-up: totals older than 400 days. */
export async function trimEvents(env: Env): Promise<void> {
  const cutoff = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  await env.DB.prepare("DELETE FROM app_events_daily WHERE day < ?").bind(cutoff).run().catch(() => null);
}
