import { adminInviteEmail, openPage, sendEmail } from "./emails";
import { WorkerEntrypoint } from "cloudflare:workers";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { chatFirst, modelsFor, ProviderError, transcribe } from "./ai";
import { saveFeedback, type FeedbackInput } from "./feedback";
import { userOrders } from "./storebilling";
import { AuthError, needsName, requireUser, sendEmailCode, setName, signInWithGoogle, signInWithGoogleCode, signOut, verifyEmailCode } from "./auth";
import { appleCallback, appleFinish, appleNative, appleNotification, appleStart, type AppleForm } from "./apple";
import { recheckAppStoreSubscriptions, verifyAppStorePurchase } from "./appstore";
import type { Env, User, Variables } from "./env";
import { recheckPlaySubscriptions, verifyPlayPurchase } from "./play";
import { foundersTaken, handlePolar, portalLink, resumeSubscription, startCheckout, userIdFor, verifyPolar, type PolarEvent } from "./polar";
import { afterPlanChange, loadUser, sendRenewalReminders, sendTestEmails, welcomeIfNew } from "./notify";
import { cleanUp, countTaste, countWords, isProStyle, overLimit, usageFor } from "./usage";
import { addToday, countToday, ipLimited, ipReply, overChatChars, overRate, rateReply } from "./rate";
import { countWords as wordsIn } from "./util";
import { dailySnapshot, trimStats } from "./stats";
import { moneyData, recentEmails } from "./admin";
import { checkBudget } from "./budget";
import { syncFounderOrders } from "./founders";
import { applyPriceMoves, PriceError, pricingOverview, publicPrices, setPrice, type PriceKey } from "./prices";
import { countRequest, notePlanEvent, raise, runChecks, sendDigestIfDue, trimAlerts } from "./alerts";
import { addEvents, readBatch, trimEvents } from "./events";
import { deleteAccount, endExpiredComps, userAction, type UserAction } from "./useradmin";
import { endExpiredPasses, sendPassReminders } from "./passes";
import { CodeError, createCode, endCode, listCodes, type NewCode } from "./codes";
import { eraseDeleted, selfReason } from "./deleted";
import { dollars } from "./util";
import { FoundingError, foundingPlaces, setFoundingPlaces } from "./founding";
import { cleanProCode, createProCode, endProCode, listProCodes, openProCode, proCodeByCode, ProCodeError, type NewProCode } from "./procodes";
import { buyerView, cleanCode, giftById, giftByCode, handleGiftOrder, listGifts, openGift, receiverView, sendDueGifts, startGiftCheckout, tidyGifts } from "./gifts";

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

// Security headers on every reply (security plan items 12 and 16, 11 Nov 2026). The only pages this Worker serves
// are /open and the Sign in with Apple result page; they use one inline style and one inline script, and load the
// logo and fonts from /email.
app.use("*", async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "DENY");
  h.set("Referrer-Policy", "no-referrer");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if ((h.get("content-type") ?? "").startsWith("text/html")) {
    h.set("Content-Security-Policy", "default-src 'none'; img-src 'self' data:; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  }
});

// Requests without an account are limited per address, so sign-in can't be used to flood someone's inbox or
// guess codes, and gifts and usage counts can't be spammed (security plan item 15). Polar's and Apple's server
// messages are not limited here: they're checked by their signatures.
const AUTH_ROUTES: [string, string][] = [
  ["/v1/auth/email/start", "email_start"], ["/v1/auth/email/verify", "email_verify"], ["/v1/auth/google", "google"],
  ["/v1/auth/google/code", "google_code"], ["/v1/auth/apple/start", "apple_start"], ["/v1/auth/apple/finish", "apple_finish"], ["/v1/auth/apple/native", "apple_native"],
];
for (const [path, name] of AUTH_ROUTES) {
  app.use(path, async (c, next) => ((await ipLimited(c, "auth", name)) ? c.json(ipReply, 429) : next()));
}
app.use("/v1/auth/apple/callback", async (c, next) =>
  (await ipLimited(c, "auth", "apple_callback")) ? c.html(openPage(c.env, { title: "Too many tries", text: "Wait a minute, then choose Apple in Sayd again.", link: null }), 429) : next()
);
for (const [path, name] of [["/v1/events", "events"], ["/v1/gift/checkout", "gift_checkout"], ["/v1/gift/open", "gift_open"], ["/v1/gift/status", "gift_status"], ["/v1/gift/redeem", "gift_redeem"]] as const) {
  app.use(path, async (c, next) => ((await ipLimited(c, "public", name)) ? c.json(ipReply, 429) : next()));
}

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

// Sign in with Apple (web flow, Mac and Windows; see src/apple.ts).
app.post("/v1/auth/apple/start", async (c) => {
  const { challenge } = await c.req.json<{ challenge?: string }>().catch(() => ({ challenge: "" }));
  return c.json(await appleStart(c.env, challenge ?? ""));
});

/** Apple posts the result here (response_mode=form_post), in the person's browser. Always answers with a page. */
app.post("/v1/auth/apple/callback", async (c) => {
  const form = (await c.req.parseBody().catch(() => ({}))) as AppleForm;
  const r = await appleCallback(c.env, form, (p) => c.executionCtx.waitUntil(p));
  if (r.ok) {
    return c.html(openPage(c.env, { title: "You're signed in", text: "Going back to Sayd. If your browser asks, choose Open Sayd.<br>Nothing happened? Click the button.", link: r.link, button: "Back to Sayd" }));
  }
  const text = r.reason === "cancelled"
    ? "Sign in with Apple was cancelled. You can choose another way to sign in in Sayd."
    : r.reason === "expired"
      ? "This sign-in has expired. Choose Apple in Sayd again."
      : "Sign in with Apple didn't work this time. Try again in Sayd, or use Google or email.";
  // Hand back to Sayd anyway, so the app stops waiting and the other sign-in buttons work again.
  const state = typeof form.state === "string" ? form.state : "";
  const back = `sayd://apple?error=${r.reason === "cancelled" ? "cancelled" : "failed"}${state ? `&state=${encodeURIComponent(state)}` : ""}`;
  return c.html(openPage(c.env, { title: r.reason === "cancelled" ? "Sign-in cancelled" : "Couldn't sign you in", text, link: back, button: "Back to Sayd" }), r.reason === "cancelled" ? 200 : 400);
});

app.post("/v1/auth/apple/finish", async (c) => {
  const { state, code, verifier } = await c.req.json<{ state?: string; code?: string; verifier?: string }>();
  const { token, user } = await appleFinish(c.env, state ?? "", code ?? "", verifier ?? "");
  c.executionCtx.waitUntil(welcomeIfNew(c.env, user));
  return c.json({ token, ...(await account(c.env, user)) });
});

/** The iPhone app's built-in Sign in with Apple: { identityToken, name } (apple.ts appleNative). */
app.post("/v1/auth/apple/native", async (c) => {
  const { identityToken, name } = await c.req.json<{ identityToken?: string; name?: string }>().catch(() => ({} as { identityToken?: string; name?: string }));
  const { token, user } = await appleNative(c.env, String(identityToken ?? ""), String(name ?? ""));
  c.executionCtx.waitUntil(welcomeIfNew(c.env, user));
  return c.json({ token, ...(await account(c.env, user)) });
});

/** Apple's server-to-server notifications (email forwarding changes, Sayd removed, Apple Account deleted). */
app.post("/v1/auth/apple/notifications", async (c) => {
  await appleNotification(c.env, await c.req.json().catch(() => null));
  return c.json({ ok: true });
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
  // Optional, from the app: why they're leaving (one of SELF_REASONS) and their own words.
  const { reason, note } = selfReason(await c.req.json().catch(() => null));
  await deleteAccount(c.env, user, { by: "self", reason, note });
  console.log(JSON.stringify({ event: "account_deleted", plan: user.plan, reason }));
  return c.json({ deleted: true });
});

// The website reads the founding places left from the visitor's browser (live counter, Yves, 9 Nov 2026).
app.use("/v1/founding", async (c, next) => {
  const site = c.env.SITE_URL || "https://getsayd.xyz";
  return cors({ origin: (o) => (o === site || o === "https://www.getsayd.xyz" || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o) ? o : null), allowMethods: ["GET"], maxAge: 600 })(c, next);
});

app.get("/v1/founding", async (c) => c.json({ taken: await foundersTaken(c.env), total: await foundingPlaces(c.env) }));

// Anonymous app usage data: the day's counts from one Mac, without a sign-in (events.ts). Nothing identifies the
// Mac or the person, and the IP address isn't stored. Sent only while "Share anonymous usage data" is on.
app.post("/v1/events", async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return c.json({ error: "bad_request", message: "Send JSON." }, 400);
  const batch = readBatch(body);
  if ("error" in batch) return c.json({ error: "bad_request", message: batch.error }, 400);
  await addEvents(c.env, batch);
  return c.json({ ok: true, added: batch.events.length });
});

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
    // Paused from the admin dashboard: private dictation on the Mac keeps working, the cloud doesn't.
    suspended: !!user.suspended_at,
  };
}

// MARK: Gift passes (Yves, 9 Nov 2026): bought on getsayd.xyz/gift without an account, opened in Sayd.

// The website calls these from the visitor's browser.
app.use("/v1/gift/*", async (c, next) => {
  const site = c.env.SITE_URL || "https://getsayd.xyz";
  return cors({ origin: (o) => (o === site || o === "https://www.getsayd.xyz" || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o) ? o : null), allowMethods: ["GET", "POST"], maxAge: 600 })(c, next);
});

/** Starts a gift: { months, how: "email" | "me", toName, toEmail, fromName, message, sendOn, tzOffset }. Returns { url } (Polar's checkout). */
app.post("/v1/gift/checkout", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  return c.json(await startGiftCheckout(c.env, body));
});

// Gift lookups are POST only, so the gift code and gift id travel in the body and stay out of request logs, which
// keep addresses (security plan item 9). The GET versions were removed on 11 Nov 2026, after the website moved.
/** For the thank-you page after paying: the gift's state, and its code once paid. Body { id }. */
app.post("/v1/gift/status", async (c) => {
  const { id } = await c.req.json<{ id?: string }>().catch(() => ({ id: undefined }));
  const g = typeof id === "string" && id.length <= 64 ? await giftById(c.env, id) : null;
  return g ? c.json(buyerView(g)) : c.json({ error: "no_gift", message: "We couldn't find that gift." }, 404);
});
/** For the page the gift email opens: who it's from, the message and whether it can still be opened. Body { code }. */
app.post("/v1/gift/open", async (c) => {
  const { code } = await c.req.json<{ code?: string }>().catch(() => ({ code: undefined }));
  const g = typeof code === "string" && code.length <= 64 ? await giftByCode(c.env, code) : null;
  return g ? c.json(receiverView(g)) : c.json({ error: "no_gift", message: "We couldn't find that gift code." }, 404);
});

/**
 * The app's "Have a code?" box: opens a gift, or a free Pro code made in the dashboard (procodes.ts).
 * Returns { opened: { months, endsAt, fromName, extended }, account }; free Pro codes are "from" Sayd.
 */
app.post("/v1/gift/redeem", requireUser, async (c) => {
  const { code } = await c.req.json<{ code?: string }>().catch(() => ({ code: undefined }));
  const user = c.get("user");
  // Guessing codes (security plan item 15): at most 20 wrong codes a day per account.
  const wrongKey = "redeem:" + user.id;
  if ((await countToday(c.env, wrongKey)) >= 20) {
    return c.json({ error: "too_many_tries", message: "Too many wrong codes today. Check the code and try again tomorrow." }, 429);
  }
  const giftCode = cleanCode(code);
  const proCode = cleanProCode(code);
  let opened;
  try {
    if (giftCode && (await giftByCode(c.env, giftCode))) opened = await openGift(c.env, user, code);
    else if (proCode && (await proCodeByCode(c.env, proCode))) opened = await openProCode(c.env, user, proCode);
    else if (giftCode) opened = await openGift(c.env, user, code);
    else if (proCode) throw new AuthError(404, "no_code", "We couldn't find that code. Check it and try again.");
    else throw new AuthError(400, "bad_code", "That doesn't look like a code. Codes are letters and numbers, like GIFT-7KQ4-M2XP or SAYDTRIAL.");
  } catch (e) {
    if (e instanceof AuthError && (e.status === 404 || e.code === "bad_code" || e.code === "no_gift" || e.code === "no_code")) await addToday(c.env, wrongKey);
    throw e;
  }
  c.executionCtx.waitUntil(notePlanEvent(c.env, "pass", 0));
  const fresh = await loadUser(c.env, user.id);
  return c.json({ opened, account: await account(c.env, fresh ?? user) });
});

// MARK: Billing (Polar)

/** Starts a purchase: { plan: "monthly" | "yearly" | "founder" | "pass3" | "pass12" }. Returns { url } to open in the browser. */
app.post("/v1/billing/checkout", requireUser, async (c) => {
  const { plan } = await c.req.json<{ plan?: string }>().catch(() => ({ plan: undefined }));
  if (plan !== "monthly" && plan !== "yearly" && plan !== "founder" && plan !== "pass3" && plan !== "pass12") {
    return c.json({ error: "bad_request", message: "Pick monthly, yearly, founder, pass3 or pass12." }, 400);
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

/**
 * Pro bought in the Android app through Google Play: { token, productId } from Play's purchase. Checked with Google,
 * tied to this account and acknowledged (play.ts). The app sends its purchases again on every open, so this is safe
 * to repeat. Returns { result, account }.
 */
app.post("/v1/billing/play", requireUser, async (c) => {
  const body = await c.req.json<{ token?: string; productId?: string }>().catch(() => ({} as { token?: string; productId?: string }));
  const before = c.get("user");
  const result = await verifyPlayPurchase(c.env, before, String(body.token ?? ""), String(body.productId ?? ""));
  const after = (await loadUser(c.env, before.id)) ?? before;
  // Emails: the founding member welcome and "Pro ended" as on the web. No "Pro started" email, because it quotes the
  // dollar price and Play charges in the buyer's own currency (Google sends the receipt).
  const emails = result === "founder" || result === "free" ? afterPlanChange(c.env, before, result) : Promise.resolve();
  if (result !== "pending") c.executionCtx.waitUntil(emails.then(() => notePlanChange(c.env, before, result)));
  return c.json({ result, account: await account(c.env, after) });
});

/**
 * Feedback from the apps: the week question, thumbs on a dictation, or the feedback sheet (feedback.ts).
 * Body { source, answer, reasons, message, style, app, lastError, details, reviewed }. Returns { ok, id }.
 */
app.post("/v1/feedback", requireUser, async (c) => {
  const body = await c.req.json<FeedbackInput>().catch(() => ({} as FeedbackInput));
  const r = await saveFeedback(c.env, c.get("user"), body, c.req.header("X-Sayd-Version") ?? null, c.req.header("X-Sayd-Device") ?? null);
  return c.json({ ok: true, id: r.id });
});

/**
 * Pro bought in the iPhone app through the App Store: { transactionId } from StoreKit. Checked with Apple's App Store
 * Server API and tied to this account (appstore.ts). The app sends its transactions again on every open and on
 * Restore, so this is safe to repeat. Returns { result, account }.
 */
app.post("/v1/billing/appstore", requireUser, async (c) => {
  const body = await c.req.json<{ transactionId?: string }>().catch(() => ({} as { transactionId?: string }));
  const before = c.get("user");
  const result = await verifyAppStorePurchase(c.env, before, String(body.transactionId ?? ""));
  const after = (await loadUser(c.env, before.id)) ?? before;
  // Like Play: no "Pro started" email, because Apple charges in the buyer's own currency and sends the receipt.
  const emails = result === "founder" || result === "free" ? afterPlanChange(c.env, before, result) : Promise.resolve();
  c.executionCtx.waitUntil(emails.then(() => notePlanChange(c.env, before, result)));
  return c.json({ result, account: await account(c.env, after) });
});

/** A short-lived link to Polar's customer portal (change card, invoices, cancel). Returns { url }. */
app.post("/v1/billing/portal", requireUser, async (c) => c.json({ url: await portalLink(c.env, c.get("user")) }));


// MARK: AI

// Cloud requests and failures per 15 minutes, for the "backend errors" alert (alerts.ts).
for (const path of ["/v1/transcribe", "/v1/chat"]) {
  app.use(path, async (c, next) => {
    await next();
    const status = c.res.status;
    // An account over its own request limit is not a backend failure, so it stays out of the errors alert.
    const ours = c.res.headers.get("x-sayd-limited") === "1";
    c.executionCtx.waitUntil(countRequest(c.env, status >= 500 || (status === 429 && !ours)));
  });
}

const suspendedReply = {
  error: "suspended",
  message: "This account's cloud features are paused. Sayd keeps working privately on your Mac. Write to hello@getsayd.xyz.",
};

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
  const body = await c.req.json<{ instructions?: string; prompt?: string; maxTokens?: number; kind?: "rewrite" | "summary"; style?: string }>();
  const kind = body.kind === "summary" ? "summary" : "rewrite";
  // A rewrite is one dictation (at most about 6 minutes of speech), so 20,000 characters is plenty; summaries read more.
  const maxPrompt = kind === "rewrite" ? 20_000 : 40_000;
  if (!body.instructions || !body.prompt || typeof body.prompt !== "string" || typeof body.instructions !== "string" || body.prompt.length > maxPrompt || body.instructions.length > 8_000) {
    return c.json({ error: "bad_request", message: "That request was too big or empty." }, 400);
  }
  if (user.suspended_at) return c.json(suspendedReply, 403);
  if (kind === "summary" && user.plan === "free") {
    return c.json({ error: "pro_only", message: "AI summaries are part of Pro." }, 403);
  }
  if (await overRate(c.env, user.id, "chat")) return c.json(rateReply, 429, { "x-sayd-limited": "1" });
  if (await overChatChars(c.env, user, body.instructions.length + body.prompt.length)) {
    return c.json({ error: "rate_limited", message: "This account has sent a lot of text to Sayd's AI today. Sayd keeps working privately on your computer, and the cloud is back tomorrow." }, 429, { "x-sayd-limited": "1" });
  }
  // Polish, Structure and Pidgin laid out like Structure are Pro. Free gets a weekly taste of them, counted here.
  const taste = kind === "rewrite" && user.plan === "free" && isProStyle(body.instructions);
  if (kind === "rewrite") {
    const over = await overLimit(c.env, user);
    if (over) return c.json(limitReply(over), 402);
    if (taste) {
      const info = await usageFor(c.env, user);
      if (info.taste.left === 0) {
        return c.json({ error: "taste_used", message: "This week's Pro words are used up. Sayd writes with Instant until Monday.", usage: info }, 403);
      }
    }
  }

  const started = Date.now();
  const bg = Object.assign((p: Promise<unknown>) => c.executionCtx.waitUntil(p), { userId: user.id });
  const { text, provider, model } = await chatFirst(c.env, modelsFor(c.env, user), body.instructions, body.prompt, Math.min(Math.max(body.maxTokens ?? 800, 16), 4000), bg);
  if (kind === "rewrite") await countWords(c.env, user, wordsIn(text), c.req.header("X-Sayd-Dictation"), "chat");
  if (taste) await countTaste(c.env, user, wordsIn(text));

  const ms = Date.now() - started;
  const style = typeof body.style === "string" ? body.style.slice(0, 16) : undefined;
  console.log(JSON.stringify({ event: "chat", kind, style, provider, model, ms, plan: user.plan }));
  return c.json({ text, provider, model, ms, usage: await usageFor(c.env, user) });
});

/**
 * Whisper. Multipart form: `file` (16 kHz mono WAV) and optional `prompt` (the user's own words, for spelling).
 * Counts the words heard toward this week's cloud words.
 */
app.post("/v1/transcribe", requireUser, async (c) => {
  const user = c.get("user");
  if (user.suspended_at) return c.json(suspendedReply, 403);
  if (await overRate(c.env, user.id, "transcribe")) return c.json(rateReply, 429, { "x-sayd-limited": "1" });
  const over = await overLimit(c.env, user);
  if (over) return c.json(limitReply(over), 402);

  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size < 3_200 || file.size > 12_000_000) {
    return c.json({ error: "bad_audio", message: "That recording was empty or too long." }, 400);
  }
  // Only WAV recordings, which is what both apps send (security plan item 13): "RIFF" then "WAVE".
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = (from: number) => String.fromCharCode(...head.slice(from, from + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") {
    return c.json({ error: "bad_audio", message: "That recording wasn't in a format Sayd reads." }, 400);
  }
  // The person's own words, as spelling hints. Whisper reads only about 220 tokens of it, so longer is cut.
  const prompt = typeof form.get("prompt") === "string" ? (form.get("prompt") as string).slice(0, 1_000) : "";

  const started = Date.now();
  const text = await transcribe(c.env, file, prompt, Object.assign((p: Promise<unknown>) => c.executionCtx.waitUntil(p), { userId: user.id }));
  await countWords(c.env, user, wordsIn(text), c.req.header("X-Sayd-Dictation"), "transcribe");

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

// Local testing only (DEV_RETURN_CODES=1, never set on the live Worker): the dashboard's account actions over HTTP,
// because the AdminRPC entrypoint can't be called from the test script.
app.get("/__dev/user-orders/:id", async (c) => {
  if (c.env.DEV_RETURN_CODES !== "1") return c.json({ error: "not_found" }, 404);
  return c.json(await userOrders(c.env, c.req.param("id")));
});
app.post("/__dev/user-action/:id", async (c) => {
  if (c.env.DEV_RETURN_CODES !== "1") return c.json({ error: "not_found" }, 404);
  return c.json(await userAction(c.env, c.req.param("id"), await c.req.json<UserAction>()));
});

// Local testing only: counts words the way /v1/chat and /v1/transcribe do after the AI answers, because the
// tests never reach a real AI model.
app.post("/__dev/count-words", async (c) => {
  if (c.env.DEV_RETURN_CODES !== "1") return c.json({ error: "not_found" }, 404);
  const { userId, words, dictationId, route } = await c.req.json<{ userId: string; words: number; dictationId?: string; route: "chat" | "transcribe" }>();
  const user = await loadUser(c.env, userId);
  if (!user) return c.json({ error: "no_user" }, 404);
  await countWords(c.env, user, words, dictationId, route);
  return c.json(await usageFor(c.env, user));
});

// Local testing only: the dashboard's founding places change over HTTP, for the same reason.
app.post("/__dev/founding-places", async (c) => {
  if (c.env.DEV_RETURN_CODES !== "1") return c.json({ error: "not_found" }, 404);
  const { places } = await c.req.json<{ places: number }>();
  try {
    return c.json(await setFoundingPlaces(c.env, places, "test", (p) => c.executionCtx.waitUntil(p)));
  } catch (e) {
    if (e instanceof FoundingError) return c.json({ error: e.message });
    throw e;
  }
});

// MARK: Payments

app.post("/v1/polar/webhook", async (c) => {
  const raw = await c.req.text();
  const signed = await verifyPolar(c.env, raw, {
    id: c.req.header("webhook-id"),
    timestamp: c.req.header("webhook-timestamp"),
    signature: c.req.header("webhook-signature"),
  });
  if (!signed) {
    c.executionCtx.waitUntil(
      raise(c.env, "webhook", {
        title: "A Polar webhook failed its signature check",
        lines: [
          "Sayd refused a payment webhook because its signature didn't match. If Polar's webhook secret changed, payments won't reach Sayd until the POLAR_WEBHOOK_SECRET secret is updated.",
          "Polar retries failed webhooks, and its dashboard (Settings, Webhooks) shows each delivery.",
        ],
        tag: "Webhook",
      })
    );
    return c.json({ error: "bad_signature" }, 403);
  }
  // A genuine message already handled is not handled again (security plan item 21), so one captured within its
  // 5 minutes can't be sent twice. Recorded only after it was handled, so Polar's own retries of a failure still work.
  const hookId = c.req.header("webhook-id")!;
  if (await c.env.DB.prepare("SELECT 1 FROM webhook_seen WHERE id = ?").bind(hookId).first()) {
    return c.json({ ok: true, outcome: "duplicate" });
  }
  const event = JSON.parse(raw) as PolarEvent;
  let userId: string | null, before: User | null, outcome: string;
  // A gift is never given to the buyer: it waits for the receiver to open it (gifts.ts).
  const giftId = (event.data.metadata as Record<string, unknown> | null | undefined)?.gift_id;
  try {
    if (giftId && event.type.startsWith("order.")) {
      const g = await giftById(c.env, String(giftId));
      userId = event.type === "order.refunded" && g?.status === "opened" ? g.opened_by : null;
      before = userId ? await loadUser(c.env, userId) : null;
      outcome = await handleGiftOrder(c.env, event.type, event.data as Parameters<typeof handleGiftOrder>[2]);
      if (outcome === "gift") c.executionCtx.waitUntil(notePlanEvent(c.env, "gift", typeof event.data.net_amount === "number" ? event.data.net_amount : 0));
    } else {
      userId = await userIdFor(c.env, event);
      before = userId ? await loadUser(c.env, userId) : null;
      outcome = await handlePolar(c.env, event, before ? userId : null);
    }
  } catch (e) {
    // Polar retries, but someone may have paid and not got Pro yet.
    c.executionCtx.waitUntil(
      raise(c.env, "webhook", {
        title: "A Polar webhook failed",
        lines: [`Sayd couldn't handle Polar's "${event.type}" event: ${String(e).slice(0, 160)}`, "Someone may have paid and not got Pro yet. Polar retries the webhook; its dashboard (Settings, Webhooks) shows each delivery."],
        tag: "Webhook",
      })
    );
    throw e;
  }
  if (before) c.executionCtx.waitUntil(afterPlanChange(c.env, before, outcome).then(() => notePlanChange(c.env, before!, outcome)));
  if (event.type === "order.refunded") {
    const d = event.data as Record<string, any>;
    const cents = Number(d.refunded_amount ?? 0);
    c.executionCtx.waitUntil(
      Promise.all([
        notePlanEvent(c.env, "refund", cents),
        raise(
          c.env,
          "refunds",
          {
            title: `Refund: ${dollars(cents)}`,
            lines: [`${dollars(cents)} was refunded for ${String(d.product?.name ?? "an order")}${d.customer?.email ? ` (${d.customer.email})` : ""}.`, "Polar's dashboard has the order and the reason."],
            url: "https://admin.getsayd.xyz/money",
            tag: dollars(cents),
          },
          { dedupe: String(d.id ?? ""), every: 365 * 86_400 }
        ),
      ])
    );
  }
  await c.env.DB.prepare("INSERT OR IGNORE INTO webhook_seen (id, at) VALUES (?, ?)").bind(hookId, Math.floor(Date.now() / 1000)).run();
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
  /** One action on one account from the dashboard (give Pro, words, edit, sign out, suspend, delete). */
  async userAction(id: string, a: UserAction) {
    return userAction(this.env, id, a);
  }
  /** Every order a person has across Google Play and Polar, for the user page's Plan and billing tab. */
  async userOrders(id: string) {
    try {
      return await userOrders(this.env, id);
    } catch (e) {
      return { orders: [], problems: [e instanceof Error ? e.message : "Couldn't load orders."] };
    }
  }
  /** Where alert emails go, for the dashboard's Alerts screen. */
  async alertsTo(): Promise<string | null> {
    return this.env.ALERTS_TO || this.env.REPLY_TO || null;
  }
  /** A test alert (email and push), or today's digest straight away. */
  async testAlert(what: "alert" | "digest"): Promise<boolean> {
    if (what === "digest") return sendDigestIfDue(this.env, true);
    return raise(this.env, "test", { title: "Test alert from Sayd", lines: ["Alerts reach you here. Real ones say what happened and link to the right screen."], tag: "Test" }, { every: 0, dedupe: String(Date.now()) });
  }
  /** Someone finished signing in to the admin dashboard (passkey or backup code): tell the owner by email and push. */
  async dashboardSignIn(s: { email: string; name: string; via: string; browser: string; country: string }): Promise<boolean> {
    const who = s.name ? `${s.name} (${s.email})` : s.email;
    return raise(
      this.env,
      "signin",
      {
        title: `Dashboard sign-in: ${s.name || s.email}`,
        lines: [`${who} signed in to the admin dashboard with a ${s.via}, from ${s.browser}, country ${s.country}.`, "If this wasn't you or your team, change the password or remove the person from Team, and check Account, Passkeys."],
        url: "https://admin.getsayd.xyz/team",
        tag: "Sign-in",
      },
      { every: 0, dedupe: String(Date.now()) }
    );
  }
  /** The dashboard's health check found the backend down or back up (push is sent by the dashboard itself). */
  async healthEmail(down: boolean, detail: string, pushed: number): Promise<boolean> {
    return raise(this.env, "health", { title: down ? "Sayd's server isn't answering" : "Sayd's server is back", lines: [detail], url: "https://admin.getsayd.xyz/infrastructure", tag: down ? "Down" : "Back up" }, { every: 0, dedupe: String(Date.now()), pushedElsewhere: pushed });
  }
  /** Discount codes for the Codes screen, or { error } saying why Polar refused. */
  async codes() {
    try {
      return { codes: await listCodes(this.env) };
    } catch (e) {
      const status = (e as { polarStatus?: number }).polarStatus;
      if (status === 401 || status === 403) return { error: "The server's Polar token can't read discounts yet. Add discounts read and write to it (backend SETUP.md)." };
      return { error: "Polar didn't answer. Try again in a moment." };
    }
  }
  async createCode(input: NewCode, by: string) {
    try {
      return { code: await createCode(this.env, input, by) };
    } catch (e) {
      if (e instanceof CodeError) return { error: e.message };
      throw e;
    }
  }
  async endCode(id: string) {
    try {
      await endCode(this.env, id);
      return { ok: true as const };
    } catch (e) {
      if (e instanceof CodeError) return { error: e.message };
      throw e;
    }
  }
  /** Free Pro codes for the Codes screen, with who used each one. */
  async proCodes() {
    return { codes: await listProCodes(this.env) };
  }
  async createProCode(input: NewProCode, by: string) {
    try {
      return { code: await createProCode(this.env, input, by) };
    } catch (e) {
      if (e instanceof ProCodeError) return { error: e.message };
      throw e;
    }
  }
  async endProCode(id: string) {
    try {
      await endProCode(this.env, id);
      return { ok: true as const };
    } catch (e) {
      if (e instanceof ProCodeError) return { error: e.message };
      throw e;
    }
  }
  /** Changes how many founding places there are. Returns { error } for a number that isn't allowed. */
  async setFoundingPlaces(places: number, by: string) {
    try {
      return await setFoundingPlaces(this.env, places, by, (p) => this.ctx.waitUntil(p));
    } catch (e) {
      if (e instanceof FoundingError) return { error: e.message };
      throw e;
    }
  }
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

/** Plan changes from the webhook, counted for the daily digest. */
async function notePlanChange(env: Env, before: User, outcome: string) {
  const after = await loadUser(env, before.id);
  if (!after) return;
  if (outcome === "founder" && before.plan !== "founder") await notePlanEvent(env, "founder");
  else if (outcome === "pro" && after.plan === "pro" && (before.plan !== "pro" || (before.billing === "pass" && after.billing !== "pass"))) await notePlanEvent(env, "pro_started");
  else if (outcome === "pro" && !before.ends_at && after.ends_at) await notePlanEvent(env, "cancelled");
  else if (outcome === "free" && before.plan === "pro" && after.plan === "free") await notePlanEvent(env, "ended");
  else if (outcome === "pass") await notePlanEvent(env, "pass", after.price_cents ?? 0);
}

export default {
  fetch: app.fetch,
  // Daily: clean-up, yearly renewal reminders and the admin snapshot (see the cron in wrangler.toml).
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    // Every 15 minutes: the AI budget check and the alert checks (capacity, errors, bounces, the morning digest).
    // Daily (03:17 UTC): everything below, and the checks too.
    ctx.waitUntil(checkBudget(env));
    ctx.waitUntil(runChecks(env));
    // Pro passes that ran out end within 15 minutes of their end time.
    ctx.waitUntil(endExpiredPasses(env));
    // Pro bought on Google Play: subscriptions whose paid time ran out are checked again (renewed, cancelled, refunded).
    ctx.waitUntil(recheckPlaySubscriptions(env).catch(() => 0));
    // Pro bought on the App Store: the same re-check with Apple.
    ctx.waitUntil(recheckAppStoreSubscriptions(env).catch(() => 0));
    // Gifts dated for today go out (9am the buyer's time, within 15 minutes).
    ctx.waitUntil(sendDueGifts(env));
    if (event.cron !== DAILY_CRON) return;
    ctx.waitUntil(tidyGifts(env));
    ctx.waitUntil(endExpiredComps(env));
    // Accounts deleted more than 30 days ago are erased, leaving an anonymous record.
    ctx.waitUntil(eraseDeleted(env));
    ctx.waitUntil(trimAlerts(env));
    ctx.waitUntil(trimEvents(env));
    ctx.waitUntil(cleanUp(env));
    ctx.waitUntil(sendRenewalReminders(env));
    ctx.waitUntil(sendPassReminders(env));
    // People told about a new Pro price 30 days ago move to it from their next renewal.
    ctx.waitUntil(applyPriceMoves(env));
    // Founders matched to Polar's paid orders, so founders without a payment stop counting.
    ctx.waitUntil(syncFounderOrders(env).catch(() => null));
    // A snapshot of users and plans for the admin dashboard's history, and old AI call counts trimmed.
    ctx.waitUntil(dailySnapshot(env).then(() => trimStats(env)));
  },
} satisfies ExportedHandler<Env>;
