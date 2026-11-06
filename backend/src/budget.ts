// Monthly AI budget (Yves, 6 Nov 2026). The owner sets an amount in the admin dashboard (Finance, Costs and profit);
// every 15 minutes the backend adds up this month's AI calls and emails ALERTS_TO once at 80% and once at 100%.
// Prices and the "what Sayd pays today" rules come from admin/shared/costs.ts, the same file the dashboard uses.
// (A price change in that file alone doesn't redeploy the backend; it goes out with the next backend change.)

import { actualCost, BUDGET_WARN_PERCENT, listCost, type Usage } from "../../admin/shared/costs";
import { budgetAlertEmail, sendEmail } from "./emails";
import type { Env } from "./env";
import { now } from "./util";
import { raise } from "./alerts";

type Setting = { key: string; value: string };

export async function checkBudget(env: Env): Promise<string> {
  const rows = await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('ai_budget_cents', 'ai_budget_basis', 'groq_plan', 'ai_budget_alerted')")
    .all<Setting>()
    .catch(() => null);
  const get = (k: string) => rows?.results.find((r) => r.key === k)?.value ?? null;
  const budgetCents = Number(get("ai_budget_cents"));
  if (!budgetCents || budgetCents <= 0) return "no budget";

  const today = new Date();
  const month = today.toISOString().slice(0, 7);
  const usage = await env.DB.prepare(
    `SELECT day, provider, model, kind, audio_seconds audioSeconds, billed_seconds billedSeconds, input_tokens inputTokens, output_tokens outputTokens
     FROM ai_daily WHERE day >= ?`
  )
    .bind(`${month}-01`)
    .all<Usage & { day: string }>()
    .catch(() => null);
  const list = usage?.results ?? [];
  const basis = get("ai_budget_basis") === "actual" ? "actual" : "paid";
  const spent = basis === "actual" ? actualCost(list, get("groq_plan") ?? "free") : list.reduce((a, r) => a + listCost(r), 0);
  const pct = (spent * 100 * 100) / budgetCents;
  const level = pct >= 100 ? 100 : pct >= BUDGET_WARN_PERCENT ? BUDGET_WARN_PERCENT : 0;
  if (!level) return "under";

  // Each level is sent once a month: "2026-11:80" means the 80% warning went out in November.
  const [sentMonth, sentLevel] = (get("ai_budget_alerted") ?? "").split(":");
  if (sentMonth === month && Number(sentLevel) >= level) return "already sent";

  const daysInMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
  const projected = (spent * daysInMonth) / today.getUTCDate();
  const to = env.ALERTS_TO || env.REPLY_TO;
  if (!to) return "no address";
  const ok = await sendEmail(env, to, budgetAlertEmail(env, { level, spent, budgetCents, projected, basis, month }));
  if (ok) {
    await env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES ('ai_budget_alerted', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    )
      .bind(`${month}:${level}`, now())
      .run();
    // The same alert on the phone, and in the dashboard's alert history (the email above is the budget's own).
    const usd = "$" + spent.toFixed(2);
    await raise(
      env,
      "budget",
      { title: level >= 100 ? "AI cost passed the budget" : `AI cost is at ${level}% of the budget`, lines: [`${usd} of $${(budgetCents / 100).toFixed(2)} so far this month.`], url: "https://admin.getsayd.xyz/money/costs", tag: `${level}%` },
      { email: false, every: 0, dedupe: `${month}:${level}` }
    );
  }
  console.log(JSON.stringify({ event: "budget_alert", level, ok }));
  return ok ? `sent ${level}` : "email failed";
}
