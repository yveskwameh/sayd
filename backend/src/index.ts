import { adminInviteEmail, openPage, sendEmail } from "./emails";
import { WorkerEntrypoint } from "cloudflare:workers";
import { Hono } from "hono";
import { chatFirst, modelsFor, ProviderError, transcribe } from "./ai";
import { AuthError, needsName, requireUser, sendEmailCode, setName, signInWithGoogle, signInWithGoogleCode, signOut, verifyEmailCode } from "./auth";
import type { Env, User, Variables } from "./env";
import { cancelSubscriptionNow, FOUNDING_SEATS, foundersTaken, handlePolar, portalLink, resumeSubscription, startCheckout, userIdFor, verifyPolar, type PolarEvent } from "./polar";
import { afterPlanChange, loadUser, sendRenewalReminders, sendTestEmails, welcomeIfNew } from "./notify";
import { cleanUp, countWords, overLimit, usageFor } from "./usage";
import { countWords as wordsIn } from "./util";
import { dailySnapshot, trimStats } from "./stats";
import { moneyData, recentEmails } from "./admin";
import { checkBudget } from "./budget";
import { syncFounderOrders } from "./founders";
import { applyPriceMoves, PriceError, pricingOverview, publicPrices, setPrice, type PriceKey } from "./prices";

// Sayd's backend. The Mac app signs in here, asks for its plan and weekly cloud words,
// and sends dictations to the AI through the Worker, which holds every key.
// Never stores audio or text. Never logs what anyone said.

const app = new Hono<{ Bindings: Env; Variables: Variables }>();


app.onError((err, c) => {
  if (err instanceof AuthError) return c.json({ error: err.code, message: err.message }, err.status);
  if (err instanceof ProviderError) {
    console.log(JSON.stringify({ event: "provider_error", status: err.status }));
    const message = err.status === 429 ? "The AI is busy. Try again in a moment." : "The AI didn't answer. Try again.";
    return c.json({ error: "provider", status: err.status, message }, err.status === 429 ? 429 : 502);
  }
  console.log(JSON.stringify({ event: "error", message: String(err) }));
  return c.json({ error: "server", message: "Something went wrong on Sayd's side." }, 500);
});

app.get("/health", (c) => c.json({ ok: true }));

// Every email button lands here, because Gmail removes sayd:// links from emails.
app.get("/open", (c) => c.html(openPage(c.env)));

// MARK: Sign in

app.post("/v1/auth/email/start", async (c) => {
  const { email } = await c.req.json<{ email?: string }>();
  const result = await sendEmailCode(c.env, email ?? "");
  return c.json({ sent: true, ...(result.devCode ? { devCode: result.devCode } : {}) });
});

app.post("/v1/auth/email/verify", async (c) => {
  const { email, code } = await c.req.json<{ email?: string; code?: string }>();
  const { token, user } = await verifyEmailCode(c.env, email ?? "", code ?? "");
  c.executionCtx.waitUntil(welcomeIfNew(c.env, user));
  return c.json({ token, ...(await account(c.env, user)) });
});

app.post("/v1/auth/google", async (c) => {
  const { idToken } = await c.req.json<{ idToken?: string }>();
  if (!idToken) return c.json({ error: "bad_request", message: "Missing Google token." }, 400);
  const { token, user } = await signInWithGoogle(c.env, idToken);
  c.executionCtx.waitUntil(welcomeIfNew(c.env, user));
  return c.json({ token, ...(await account(c.env, user)) });
});

app.post("/v1/auth/google/code", async (c) => {
  const { code, verifier, redirectUri } = await c.req.json<{ code?: string; verifier?: string; redirectUri?: string }>();
  const { token, user } = await signInWithGoogleCode(c.env, code ?? "", verifier ?? "", redirectUri ?? "");
  c.executionCtx.waitUntil(welcomeIfNew(c.env, user));
  return c.json({ token, ...(await account(c.env, user)) });
});

app.post("/v1/auth/signout", requireUser, async (c) => {
  await signOut(c.env, c.get("tokenHash"));
  return c.json({ ok: true });
});

// MARK: Account

app.get("/v1/me", requireUser, async (c) => c.json(await account(c.env, c.get("user"))));

/** Change your name: asked once after an email sign-up, and editable in Plan and account. */
app.patch("/v1/me", requireUser, async (c) => {
  const { name } = await c.req.json<{ name?: string }>();
  const user = await setName(c.env, c.get("user"), name ?? "");
  // An email sign-up gets its welcome once it has a real name.
  c.executionCtx.waitUntil(welcomeIfNew(c.env, user));
  return c.json(await account(c.env, user));
});

/**
 * Delete your account: everything the server keeps about you, at once. A Pro subscription is cancelled first
 * (straight away, so nobody is charged again); if Polar can't be reached, nothing is deleted and the app says so.
 * Polar keeps its own payment records, as the law requires. Dictation history lives only on the Mac.
 */
app.delete("/v1/me", requireUser, async (c) => {
  const user = c.get("user");
  if (user.plan === "pro" && user.subscription_id) {
    await cancelSubscriptionNow(c.env, user.subscription_id);
  }
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM counted WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("DELETE FROM usage WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("DELETE FROM ai_user_daily WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("DELETE FROM price_moves WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("DELETE FROM email_codes WHERE email = ?").bind(user.email),
    c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
  ]);
  console.log(JSON.stringify({ event: "account_deleted", plan: user.plan }));
  return c.json({ deleted: true });
});

app.get("/v1/founding", async (c) => c.json({ taken: await foundersTaken(c.env), total: FOUNDING_SEATS }));

// Today's prices, in US cents, for the website and the Mac app. Changed only from the admin dashboard.
app.get("/v1/prices", async (c) => {
  c.header("cache-control", "public, max-age=60");
  c.header("access-control-allow-origin", "*");
  return c.json(await publicPrices(c.env));
});


/** True for the accounts listed in ADMIN_EMAILS (wrangler.toml). */
function isAdmin(env: Env, user: User): boolean {
  const admins = (env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return admins.includes(user.email.toLowerCase());
}

async function account(env: Env, user: User) {
  return {
    user: { id: user.id, email: user.email, name: user.name, method: user.method },
    needsName: needsName(user),
    // Only admins can open the app's developer options; the app hides them for everyone else.
    isAdmin: isAdmin(env, user),
    plan: { plan: user.plan, billing: user.billing, renewsAt: user.renews_at, endsAt: user.ends_at ?? null, priceCents: user.plan === "pro" ? user.price_cents ?? null : null, founderSeat: user.plan === "founder" ? user.founder_seat ?? null : null },
    usage: await usageFor(env, user),
  };
}

// MARK: Billing (Polar)

/** Starts a purchase: { plan: "monthly" | "yearly" | "founder" }. Returns { url } to open in the browser. */
app.post("/v1/billing/checkout", requireUser, async (c) => {
  const { plan } = await c.req.json<{ plan?: string }>().catch(() => ({ plan: undefined }));
  if (plan !== "monthly" && plan !== "yearly" && plan !== "founder") {
    return c.json({ error: "bad_request", message: "Pick monthly, yearly or founder." }, 400);
  }
  const url = await startCheckout(c.env, c.get("user"), plan);
  return c.json({ url });
});

/** Keeps Pro after a cancellation that hasn't taken effect yet. Returns the account, with the renewal date back. */
app.post("/v1/billing/resume", requireUser, async (c) => {
  const user = c.get("user");
  const renews = await resumeSubscription(c.env, user);
  return c.json(await account(c.env, { ...user, ends_at: null, renews_at: renews }));
});

/** A short-lived link to Polar's customer portal (change card, invoices, cancel). Returns { url }. */
app.post("/v1/billing/portal", requireUser, async (c) => c.json({ url: await portalLink(c.env, c.get("user")) }));


// MARK: AI

const limitReply = (info: Awaited<ReturnType<typeof usageFor>>) => ({
  error: "weekly_limit",
  message: "This week's cloud words are used up. Sayd keeps working in private mode until Monday.",
  usage: info,
});

/**
 * Polishing and summaries. The app sends the instructions and text; the Worker picks the model.
 * `kind`: "rewrite" (a dictation, counts toward cloud words) or "summary" (Pro only, not counted).
 * Header `X-Sayd-Dictation`: the dictation's id, so Whisper and polishing for one dictation count once.
 */
app.post("/v1/chat", requireUser, async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{ instructions?: string; prompt?: string; maxTokens?: number; kind?: "rewrite" | "summary" }>();
  const kind = body.kind === "summary" ? "summary" : "rewrite";
  if (!body.instructions || !body.prompt || body.prompt.length > 40_000 || body.instructions.length > 8_000) {
    return c.json({ error: "bad_request", message: "That request was too big or empty." }, 400);
  }
  if (kind === "summary" && user.plan === "free") {
    return c.json({ error: "pro_only", message: "AI summaries are part of Pro." }, 403);
  }
  if (kind === "rewrite") {
    const over = await overLimit(c.env, user);
    if (over) return c.json(limitReply(over), 402);
  }

  const started = Date.now();
  const bg = Object.assign((p: Promise<unknown>) => c.executionCtx.waitUntil(p), { userId: user.id });
  const { text, provider, model } = await chatFirst(c.env, modelsFor(c.env, user), body.instructions, body.prompt, Math.min(Math.max(body.maxTokens ?? 800, 16), 2000), bg);
  if (kind === "rewrite") await countWords(c.env, user, wordsIn(text), c.req.header("X-Sayd-Dictation"));

  const ms = Date.now() - started;
  console.log(JSON.stringify({ event: "chat", kind, provider, model, ms, plan: user.plan }));
  return c.json({ text, provider, model, ms, usage: await usageFor(c.env, user) });
});

/**
 * Whisper. Multipart form: `file` (16 kHz mono WAV) and optional `prompt` (the user's own words, for spelling).
 * Counts the words heard toward this week's cloud words.
 */
app.post("/v1/transcribe", requireUser, async (c) => {
  const user = c.get("user");
  const over = await overLimit(c.env, user);
  if (over) return c.json(limitReply(over), 402);

  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size < 3_200 || file.size > 12_000_000) {
    return c.json({ error: "bad_audio", message: "That recording was empty or too long." }, 400);
  }
  const prompt = typeof form.get("prompt") === "string" ? (form.get("prompt") as string) : "";

  const started = Date.now();
  const text = await transcribe(c.env, file, prompt, Object.assign((p: Promise<unknown>) => c.executionCtx.waitUntil(p), { userId: user.id }));
  await countWords(c.env, user, wordsIn(text), c.req.header("X-Sayd-Dictation"));

  const ms = Date.now() - started;
  console.log(JSON.stringify({ event: "transcribe", ms, kb: Math.round(file.size / 1024), plan: user.plan }));
  return c.json({ text, ms, usage: await usageFor(c.env, user) });
});

// MARK: Admin

/** Sends every email Sayd can send to the signed-in admin, so they can see them in a real inbox. */
app.post("/v1/admin/test-emails", requireUser, async (c) => {
  const user = c.get("user");
  if (!isAdmin(c.env, user)) return c.json({ error: "not_admin", message: "Only Sayd's admins can send test emails." }, 403);
  if (!c.env.RESEND_API_KEY) return c.json({ error: "email_not_set_up", message: "Emails aren't set up on the server." }, 503);
  const sent = await sendTestEmails(c.env, user);
  return c.json({ sent, total: 7 });
});

// MARK: Payments

app.post("/v1/polar/webhook", async (c) => {
  const raw = await c.req.text();
  const signed = await verifyPolar(c.env, raw, {
    id: c.req.header("webhook-id"),
    timestamp: c.req.header("webhook-timestamp"),
    signature: c.req.header("webhook-signature"),
  });
  if (!signed) return c.json({ error: "bad_signature" }, 403);
  const event = JSON.parse(raw) as PolarEvent;
  const userId = await userIdFor(c.env, event);
  const before = userId ? await loadUser(c.env, userId) : null;
  const outcome = await handlePolar(c.env, event, before ? userId : null);
  if (before) c.executionCtx.waitUntil(afterPlanChange(c.env, before, outcome));
  console.log(JSON.stringify({ event: "polar", type: event.type, outcome }));
  return c.json({ ok: true, outcome });
});

/**
 * For the admin dashboard Worker only, through its service binding (entrypoint "AdminRPC"). Not reachable
 * from the internet. Sends invitation emails and reads Polar and Resend with the keys only this Worker holds.
 */
export class AdminRPC extends WorkerEntrypoint<Env> {
  async sendInvite(i: { to: string; name: string; inviter: string; password: string; link: string; expiresAt: number }): Promise<boolean> {
    const ok = await sendEmail(this.env, i.to, adminInviteEmail(this.env, i));
    console.log(JSON.stringify({ event: "admin_invite_email", ok }));
    return ok;
  }
  /** Polar's numbers, or { error } saying which part Polar refused and why. */
  async money(days: number, timezone: string) {
    try {
      return await moneyData(this.env, Math.min(Math.max(Math.round(days), 1), 365), timezone || "UTC");
    } catch (e) {
      return { error: e instanceof Error && e.message ? e.message : "Polar didn't answer." };
    }
  }
  /** Checks every founder against Polar's paid founding orders (also runs nightly). */
  async syncFounders() {
    try {
      return await syncFounderOrders(this.env);
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Polar didn't answer. Try again in a moment." };
    }
  }
  async emails(limit: number, after?: string) {
    return recentEmails(this.env, limit, after);
  }
  async pricing() {
    return pricingOverview(this.env);
  }
  /** Changes a price on Polar and everywhere Sayd shows it. Returns { error } instead of throwing for a refused change. */
  async setPrice(key: string, cents: number, by: string) {
    try {
      return await setPrice(this.env, key as PriceKey, cents, by, (p) => this.ctx.waitUntil(p));
    } catch (e) {
      if (e instanceof PriceError) return { error: e.message };
      if (e instanceof AuthError) return { error: "Polar didn't accept the change, so nothing was changed. Try again in a moment." };
      throw e;
    }
  }
}

/** The earlier name of the same entrypoint, kept so an older admin deploy keeps working. */
export class AdminMail extends AdminRPC {}

const DAILY_CRON = "17 3 * * *";

export default {
  fetch: app.fetch,
  // Daily: clean-up, yearly renewal reminders and the admin snapshot (see the cron in wrangler.toml).
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    // Hourly: only the AI budget check (cheap). Daily (03:17 UTC): everything below, and the budget check too.
    ctx.waitUntil(checkBudget(env));
    if (event.cron !== DAILY_CRON) return;
    ctx.waitUntil(cleanUp(env));
    ctx.waitUntil(sendRenewalReminders(env));
    // People told about a new Pro price 30 days ago move to it from their next renewal.
    ctx.waitUntil(applyPriceMoves(env));
    // Founders matched to Polar's paid orders, so founders without a payment stop counting.
    ctx.waitUntil(syncFounderOrders(env).catch(() => null));
    // A snapshot of users and plans for the admin dashboard's history, and old AI call counts trimmed.
    ctx.waitUntil(dailySnapshot(env).then(() => trimStats(env)));
  },
} satisfies ExportedHandler<Env>;
