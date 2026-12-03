// End-to-end checks against a local `wrangler dev` (http://localhost:8787) with DEV_RETURN_CODES=1.
// Run: `npm run dev:test` in one terminal, then `node test/run.mjs` in another.
// dev:test uses a copy of wrangler.toml without the Workers AI binding, because that binding only works
// against the live Cloudflare account, and these tests never call an AI model.
// Never run against the live Worker.
import { execSync } from "node:child_process";
import { createHmac, createSign, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";

const BASE = process.env.SAYD_TEST_URL ?? "http://localhost:8787";
if (!BASE.includes("localhost") && !BASE.includes("127.0.0.1")) throw new Error("Only run these tests locally.");

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + detail}`);
}

async function call(method, path, { body, token, headers = {}, raw } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      // Each test request comes from its own address, so the per-address limits only apply where a test means them to.
      "x-test-ip": `test-${Math.random().toString(36).slice(2)}`,
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}

function sqlRows(query) {
  const out = execSync(`npx wrangler d1 execute sayd --local --json --command ${JSON.stringify(query)}`, { env: { ...process.env, WRANGLER_SEND_METRICS: "false" } }).toString();
  return JSON.parse(out)[0]?.results ?? [];
}

function sql(query) {
  execSync(`npx wrangler d1 execute sayd --local --command ${JSON.stringify(query)}`, { stdio: "ignore", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
}

// Daily limits per email address and per account start fresh on every run.
sql("DELETE FROM limit_counts");

const email = `test.person+${Date.now()}@example.com`;

// Health
check("health", (await call("GET", "/health")).json?.ok === true);

// Email images and fonts are served from public/email
for (const [file, type] of [["logo-ink.png", "image/png"], ["logo-light.png", "image/png"], ["Geist-Regular.woff2", "font/woff2"], ["GeistSerif-Regular.woff2", "font/woff2"]]) {
  const r = await fetch(`${BASE}/email/${file}`);
  check(`email asset ${file}`, r.status === 200 && (r.headers.get("content-type") ?? "").startsWith(type), `${r.status} ${r.headers.get("content-type")}`);
}

// Email buttons land on /open, which hands over to the app (Gmail strips sayd:// links)
{
  const r = await fetch(`${BASE}/open`);
  const html = await r.text();
  check("open page hands over to the app", r.status === 200 && html.includes('href="sayd://open"') && html.includes('location.href="sayd://open"'), String(r.status));
}

// Email code: bad email, send, too soon, wrong code, right code
check("bad email rejected", (await call("POST", "/v1/auth/email/start", { body: { email: "nope" } })).status === 400);
const start = await call("POST", "/v1/auth/email/start", { body: { email } });
check("code sent", start.status === 200 && /^\d{6}$/.test(start.json?.devCode ?? ""), JSON.stringify(start.json));
const again = await call("POST", "/v1/auth/email/start", { body: { email } });
check("second code too soon is refused", again.status === 429, String(again.status));
const wrong = start.json.devCode === "000000" ? "111111" : "000000";
const bad = await call("POST", "/v1/auth/email/verify", { body: { email, code: wrong } });
check("wrong code refused", bad.status === 400 && bad.json?.error === "bad_code", JSON.stringify(bad.json));
const ok = await call("POST", "/v1/auth/email/verify", { body: { email: email.toUpperCase(), code: start.json.devCode.slice(0, 3) + " " + start.json.devCode.slice(3) } });
check("right code signs in (any case, spaces ok)", ok.status === 200 && typeof ok.json?.token === "string", JSON.stringify(ok.json));
check("name guessed from email", ok.json?.user?.name === "Test Person", ok.json?.user?.name);
check("new users are Free with 4,000 words", ok.json?.plan?.plan === "free" && ok.json?.usage?.limit === 4000 && ok.json?.usage?.words === 0);
const token = ok.json.token;
check("an email sign-up asks for a name", ok.json?.needsName === true, JSON.stringify(ok.json?.needsName));
const welcomedFor = (e) => sqlRows(`SELECT welcomed_at FROM users WHERE email = '${e.toLowerCase()}'`)[0]?.welcomed_at;
await new Promise((r) => setTimeout(r, 300));
check("no welcome email before the real name is known", welcomedFor(email) == null, String(welcomedFor(email)));
const named = await call("PATCH", "/v1/me", { token, body: { name: "  Ada   Lovelace " } });
check("name can be set", named.status === 200 && named.json?.user?.name === "Ada Lovelace" && named.json?.needsName === false, JSON.stringify(named.json));
await new Promise((r) => setTimeout(r, 300));
const firstWelcome = welcomedFor(email);
check("welcome email goes out once the name is set", typeof firstWelcome === "number", String(firstWelcome));
await call("PATCH", "/v1/me", { token, body: { name: "Ada L" } });
await new Promise((r) => setTimeout(r, 300));
check("welcome email is only sent once", welcomedFor(email) === firstWelcome, `${firstWelcome} vs ${welcomedFor(email)}`);
check("empty name refused", (await call("PATCH", "/v1/me", { token, body: { name: "  " } })).status === 400);
check("name needs a session", (await call("PATCH", "/v1/me", { body: { name: "X" } })).status === 401);
const reuse = await call("POST", "/v1/auth/email/verify", { body: { email, code: start.json.devCode } });
check("a code works only once", reuse.status === 400, String(reuse.status));

// Too many wrong tries
const email2 = `tries+${Date.now()}@example.com`;
const s2 = await call("POST", "/v1/auth/email/start", { body: { email: email2 } });
for (let i = 0; i < 5; i++) await call("POST", "/v1/auth/email/verify", { body: { email: email2, code: s2.json.devCode === "123456" ? "654321" : "123456" } });
const locked = await call("POST", "/v1/auth/email/verify", { body: { email: email2, code: s2.json.devCode } });
check("locked after 5 wrong tries, even with the right code", locked.status === 429, String(locked.status));

// Sessions
check("/v1/me needs a session", (await call("GET", "/v1/me")).status === 401);
check("ordinary accounts are not admins (developer options stay locked)", (await call("GET", "/v1/me", { token })).json?.isAdmin === false);
check("/v1/me rejects a made-up token", (await call("GET", "/v1/me", { token: "made-up" })).status === 401);
const me = await call("GET", "/v1/me", { token });
check("/v1/me returns the account", me.status === 200 && me.json?.user?.email === email.toLowerCase(), JSON.stringify(me.json));
check("week looks like 2026-W45", /^\d{4}-W\d{2}$/.test(me.json?.usage?.week ?? ""), me.json?.usage?.week);

// Google: a stand-in for Google's key server (wrangler dev runs with GOOGLE_CERTS_URL pointing here),
// so real RS256 signatures are checked: a good token signs in, anything off is refused.
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-kid", alg: "RS256", use: "sig" };
const certs = createServer((_req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ keys: [jwk] })); });
await new Promise((r) => certs.listen(8799, "127.0.0.1", r));
function googleToken(claims, { kid = "test-kid", tamper = false } = {}) {
  const head = Buffer.from(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${body}`);
  let sig = signer.sign(privateKey).toString("base64url");
  if (tamper) sig = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
  return `${head}.${body}.${sig}`;
}
const gEmail = `g.user+${Date.now()}@gmail.com`;
{
  const s3 = await call("POST", "/v1/auth/email/start", { body: { email: gEmail } });
  await call("POST", "/v1/auth/email/verify", { body: { email: gEmail, code: s3.json.devCode } });
}
const good = { iss: "https://accounts.google.com", aud: "test-client", exp: Math.floor(Date.now() / 1000) + 600, email: gEmail, email_verified: true, name: "Ada Okafor" };
const gOk = await call("POST", "/v1/auth/google", { body: { idToken: googleToken(good) } });
check("Google: a real signed token signs in", gOk.status === 200 && gOk.json?.user?.name === "Ada Okafor", `${gOk.status} ${JSON.stringify(gOk.json)}`);
const gAgain = await call("POST", "/v1/auth/google", { body: { idToken: googleToken(good) } });
check("Google: signing in again finds the same account", gAgain.json?.user?.id === gOk.json?.user?.id);
check("Google: real name replaces a name guessed from the email", gOk.json?.user?.name === "Ada Okafor" && gOk.json?.needsName === false, JSON.stringify(gOk.json?.user));
for (const [label, claims, opts] of [
  ["wrong app (audience)", { ...good, aud: "someone-else" }, {}],
  ["expired", { ...good, exp: Math.floor(Date.now() / 1000) - 10 }, {}],
  ["unverified email", { ...good, email_verified: false }, {}],
  ["wrong issuer", { ...good, iss: "evil.example" }, {}],
  ["tampered signature", good, { tamper: true }],
  ["unknown key", good, { kid: "nope" }],
]) {
  const r = await call("POST", "/v1/auth/google", { body: { idToken: googleToken(claims, opts) } });
  check(`Google: ${label} refused`, r.status === 401, `${r.status} ${JSON.stringify(r.json)}`);
}
certs.close();

// AI: no provider key locally, so the request reaches the provider step and fails cleanly
const chatBad = await call("POST", "/v1/chat", { token, body: { instructions: "", prompt: "" } });
check("empty chat refused", chatBad.status === 400);
const chatNoKey = await call("POST", "/v1/chat", { token, body: { instructions: "Fix it.", prompt: "hello", kind: "rewrite" } });
check("chat without a provider key fails cleanly (502)", chatNoKey.status === 502 && chatNoKey.json?.error === "provider", `${chatNoKey.status} ${JSON.stringify(chatNoKey.json)}`);
const summaryFree = await call("POST", "/v1/chat", { token, body: { instructions: "Sum up.", prompt: "a week", kind: "summary" } });
check("summary is Pro only", summaryFree.status === 403 && summaryFree.json?.error === "pro_only");

// Weekly limit: set this user's words to 4,000 and check both AI routes refuse
const userId = me.json.user.id;
sql(`INSERT INTO usage (user_id, week, words) VALUES ('${userId}', '${me.json.usage.week}', 4000) ON CONFLICT(user_id, week) DO UPDATE SET words = 4000`);
const limited = await call("POST", "/v1/chat", { token, body: { instructions: "Fix it.", prompt: "hello" } });
check("rewrite refused at the weekly limit (402)", limited.status === 402 && limited.json?.error === "weekly_limit" && limited.json?.usage?.left === 0, JSON.stringify(limited.json));
const form = new FormData();
form.append("file", new Blob([new Uint8Array(8000)], { type: "audio/wav" }), "audio.wav");
const tLimited = await fetch(BASE + "/v1/transcribe", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form });
check("transcribe refused at the weekly limit (402)", tLimited.status === 402, String(tLimited.status));

// Pro: no limit, summaries allowed (they then fail only at the provider step)
sql(`UPDATE users SET plan = 'pro' WHERE id = '${userId}'`);
const proMe = await call("GET", "/v1/me", { token });
check("Pro has no weekly limit", proMe.json?.plan?.plan === "pro" && proMe.json?.usage?.limit === null && proMe.json?.usage?.left === null);
const proChat = await call("POST", "/v1/chat", { token, body: { instructions: "Sum up.", prompt: "a week", kind: "summary" } });
check("Pro over 4,000 words is not blocked (reaches the provider)", proChat.status === 502, String(proChat.status));

// Transcribe input checks
const tiny = new FormData();
tiny.append("file", new Blob([new Uint8Array(100)]), "audio.wav");
const tTiny = await fetch(BASE + "/v1/transcribe", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: tiny });
check("empty recording refused", tTiny.status === 400, String(tTiny.status));

// Founding count
const f = await call("GET", "/v1/founding");
check("founding count", f.json?.total === 500 && typeof f.json?.taken === "number");

// Polar webhook (Standard Webhooks): bad signature refused, good one applied.
// The local .dev.vars must have POLAR_WEBHOOK_SECRET=whsec_c2F5ZC10ZXN0LXNlY3JldC0xMjM0NTY3ODk= (see SETUP.md).
const WHSEC = "whsec_c2F5ZC10ZXN0LXNlY3JldC0xMjM0NTY3ODk=";
function polarHeaders(body, secret = WHSEC) {
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${id}.${ts}.${body}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` };
}
const polarSend = (obj) => { const raw = JSON.stringify(obj); return call("POST", "/v1/polar/webhook", { raw, headers: polarHeaders(raw) }); };
const MONTHLY = "8517eda0-3a99-43b2-b5d8-d3865fdd25db";
const FOUNDER = "d8991611-8edd-4b16-bc65-fa35137669ab";
const PASS3 = "ee81675e-b1f6-46ec-acbe-1a7e51ae1f55";   // sandbox: Sayd Pro, 3 months
const PASS12 = "6515bada-9a6b-47f7-b43c-321e34904785";  // sandbox: Sayd Pro, 12 months
sql(`UPDATE users SET plan = 'free' WHERE id = '${userId}'`);
const subActive = { type: "subscription.active", data: { id: "sub_1", status: "active", product_id: MONTHLY, cancel_at_period_end: false, current_period_end: "2026-12-04T10:00:00Z", ends_at: null, customer: { external_id: userId } } };
const event = JSON.stringify(subActive);
check("Polar: no signature refused", (await call("POST", "/v1/polar/webhook", { raw: event })).status === 403);
check("Polar: wrong signature refused", (await call("POST", "/v1/polar/webhook", { raw: event, headers: { ...polarHeaders(event), "webhook-signature": "v1,abc=" } })).status === 403);
check("Polar: wrong secret refused", (await call("POST", "/v1/polar/webhook", { raw: event, headers: polarHeaders(event, "whsec_b3RoZXItc2VjcmV0") })).status === 403);
const paid = await polarSend(subActive);
check("Polar: signed subscription makes the user Pro", paid.status === 200 && paid.json?.outcome === "pro", JSON.stringify(paid.json));
const afterPay = await call("GET", "/v1/me", { token });
{
  const r = await polarSend({ type: "subscription.updated", data: { ...subActive.data, amount: 600 } });
  const plan = (await call("GET", "/v1/me", { token })).json?.plan;
  check("Polar: what a Pro member pays is kept", r.status === 200 && plan?.priceCents === 600, JSON.stringify(plan));
}
check("Pro shows billing and renewal date", afterPay.json?.plan?.plan === "pro" && afterPay.json?.plan?.billing === "monthly" && afterPay.json?.plan?.renewsAt === 1796378400, JSON.stringify(afterPay.json?.plan));
// Cancelled in the portal: still Pro until the end of the period, with the end date and no renewal date.
await polarSend({ type: "subscription.canceled", data: { ...subActive.data, cancel_at_period_end: true, ends_at: "2026-12-04T10:00:00Z" } });
const ending = (await call("GET", "/v1/me", { token })).json?.plan;
check("Polar: a scheduled cancellation keeps Pro and shows when it ends", ending?.plan === "pro" && ending?.endsAt === 1796378400 && ending?.renewsAt === null, JSON.stringify(ending));
check("resume needs a session", (await call("POST", "/v1/billing/resume")).status === 401);
await polarSend({ type: "subscription.uncanceled", data: subActive.data });
const kept = (await call("GET", "/v1/me", { token })).json?.plan;
check("Polar: uncancelled subscription renews again", kept?.plan === "pro" && kept?.endsAt === null && kept?.renewsAt === 1796378400, JSON.stringify(kept));
await polarSend({ type: "subscription.revoked", data: { ...subActive.data, status: "canceled", ended_at: "2026-12-04T10:00:00Z" } });
const afterCancel = (await call("GET", "/v1/me", { token })).json?.plan;
check("Polar: ended subscription goes back to Free and clears the end date", afterCancel?.plan === "free" && afterCancel?.endsAt === null, JSON.stringify(afterCancel));
// Checkout links have no Sayd id: the buyer's email finds the account.
const byEmail = await polarSend({ type: "subscription.active", data: { ...subActive.data, id: "sub_2", customer: { external_id: null, email: email.toUpperCase() } } });
check("Polar: a purchase without a Sayd id is matched by email", byEmail.json?.outcome === "pro", JSON.stringify(byEmail.json));
await polarSend({ type: "subscription.revoked", data: { ...subActive.data, id: "sub_2", status: "canceled", customer: { external_id: null, email } } });
const stranger = await polarSend({ type: "order.paid", data: { id: "ord_x", product_id: FOUNDER, customer: { external_id: null, email: "nobody@example.com" } } });
check("Polar: a purchase from an unknown buyer changes nothing", stranger.json?.outcome?.startsWith("ignored"), JSON.stringify(stranger.json));
const founder = await polarSend({ type: "order.paid", data: { id: "ord_1", status: "paid", product_id: FOUNDER, billing_reason: "purchase", customer: { external_id: userId } } });
check("Polar: founding purchase makes a founding member", founder.json?.outcome === "founder" && (await call("GET", "/v1/me", { token })).json?.plan?.plan === "founder", JSON.stringify(founder.json));
const seatPlan = (await call("GET", "/v1/me", { token })).json?.plan;
check("Polar: a founding member gets a place number", Number.isInteger(seatPlan?.founderSeat) && seatPlan.founderSeat >= 1, JSON.stringify(seatPlan));
await polarSend({ type: "order.paid", data: { id: "ord_1", status: "paid", product_id: FOUNDER, customer: { external_id: userId } } });
check("Polar: the place number stays the same if the event comes twice", (await call("GET", "/v1/me", { token })).json?.plan?.founderSeat === seatPlan?.founderSeat);
{
  // A test account's founding place isn't counted in the public 500 (Yves, 6 Nov 2026).
  const before = (await call("GET", "/v1/founding")).json?.taken;
  sql(`UPDATE users SET is_test = 1 WHERE id = '${userId}'`);
  const after = (await call("GET", "/v1/founding")).json?.taken;
  sql(`UPDATE users SET is_test = 0 WHERE id = '${userId}'`);
  check("a test founder doesn't take a public founding place", after === before - 1, `${before} -> ${after}`);
  const order = sqlRows(`SELECT founder_order_id FROM users WHERE id = '${userId}'`)[0];
  check("a founding purchase keeps its Polar order", order?.founder_order_id === "ord_1", JSON.stringify(order));
}
await polarSend({ type: "order.refunded", data: { id: "ord_1", status: "refunded", product_id: FOUNDER, customer: { external_id: userId } } });
check("Polar: a refunded founding purchase gives the place back", (await call("GET", "/v1/me", { token })).json?.plan?.plan === "free");
// A refunded Pro payment goes back to Free straight away.
await polarSend({ type: "subscription.active", data: { ...subActive.data, id: "sub_3" } });
check("Polar: Pro again before the refund test", (await call("GET", "/v1/me", { token })).json?.plan?.plan === "pro");
const partial = await polarSend({ type: "order.refunded", data: { id: "ord_2", status: "partially_refunded", product_id: MONTHLY, subscription_id: "sub_3", customer: { external_id: userId } } });
check("Polar: a partial refund keeps Pro", partial.json?.outcome === "ignored" && (await call("GET", "/v1/me", { token })).json?.plan?.plan === "pro", JSON.stringify(partial.json));
const refunded = await polarSend({ type: "order.refunded", data: { id: "ord_2", status: "refunded", product_id: MONTHLY, subscription_id: "sub_3", customer: { external_id: userId } } });
const afterRefund = (await call("GET", "/v1/me", { token })).json?.plan;
check("Polar: a refunded Pro payment goes back to Free", refunded.json?.outcome === "free" && afterRefund?.plan === "free" && afterRefund?.renewsAt === null, JSON.stringify(afterRefund));
// Pro passes: Pro until an end date, paid once.
{
  const DAY = 86400;
  const t0 = Math.floor(Date.now() / 1000);
  const plan = async () => (await call("GET", "/v1/me", { token })).json?.plan;
  sql(`DELETE FROM pass_orders WHERE order_id LIKE 'ord_p%'`); // the local database keeps orders from earlier runs
  const p1 = await polarSend({ type: "order.paid", data: { id: "ord_p1", status: "paid", product_id: PASS3, net_amount: 1800, customer: { external_id: userId } } });
  const a = await plan();
  check("pass: 3 months of Pro", p1.json?.outcome === "pass" && a?.plan === "pro" && a?.billing === "pass" && a?.renewsAt === null && a.endsAt - t0 > 88 * DAY && a.endsAt - t0 < 93 * DAY, JSON.stringify([p1.json, a]));
  const again = await polarSend({ type: "order.paid", data: { id: "ord_p1", status: "paid", product_id: PASS3, net_amount: 1800, customer: { external_id: userId } } });
  check("pass: the same order twice adds nothing", again.json?.outcome?.startsWith("ignored") && (await plan())?.endsAt === a.endsAt, JSON.stringify(again.json));
  const p2 = await polarSend({ type: "order.paid", data: { id: "ord_p2", status: "paid", product_id: PASS12, net_amount: 5400, customer: { external_id: userId } } });
  const b = await plan();
  check("pass: a second pass adds its months after the first", p2.json?.outcome === "pass" && b.endsAt - a.endsAt > 360 * DAY && b.endsAt - a.endsAt < 370 * DAY, JSON.stringify([a.endsAt, b.endsAt]));
  check("pass: Pro counts as unlimited", (await call("GET", "/v1/me", { token })).json?.usage?.limit == null || (await call("GET", "/v1/me", { token })).json?.plan?.plan === "pro");
  const half = await polarSend({ type: "order.refunded", data: { id: "ord_p2", status: "partially_refunded", product_id: PASS12, customer: { external_id: userId } } });
  check("pass: a partial refund changes nothing", half.json?.outcome?.startsWith("ignored") && (await plan())?.endsAt === b.endsAt, JSON.stringify(half.json));
  const r2 = await polarSend({ type: "order.refunded", data: { id: "ord_p2", status: "refunded", product_id: PASS12, customer: { external_id: userId } } });
  check("pass: refunding the second pass takes its months back", r2.json?.outcome === "pass_shortened" && (await plan())?.endsAt === a.endsAt, JSON.stringify([r2.json, (await plan())?.endsAt, a.endsAt]));
  check("pass: checkout for a plan while a pass runs is allowed (opens soon without a token)", (await call("POST", "/v1/billing/checkout", { token, body: { plan: "yearly" } })).status === 503);
  check("pass: checkout for another pass is allowed (opens soon without a token)", (await call("POST", "/v1/billing/checkout", { token, body: { plan: "pass3" } })).status === 503);
  check("pass: unknown checkout kinds are refused", (await call("POST", "/v1/billing/checkout", { token, body: { plan: "pass6" } })).status === 400);
  // A plan started during the pass takes over (Polar trial until the pass ends).
  await polarSend({ type: "subscription.created", data: { ...subActive.data, id: "sub_p", status: "trialing", current_period_end: new Date(a.endsAt * 1000).toISOString() } });
  const c2 = await plan();
  check("pass: a plan started during the pass takes over, first charge at the pass end", c2?.billing === "monthly" && c2?.endsAt === null && c2?.renewsAt === a.endsAt, JSON.stringify(c2));
  await polarSend({ type: "subscription.revoked", data: { ...subActive.data, id: "sub_p", status: "canceled" } });
  // A pass that ran out ends with the 15-minute check.
  const p3 = await polarSend({ type: "order.paid", data: { id: "ord_p3", status: "paid", product_id: PASS3, net_amount: 1800, customer: { external_id: userId } } });
  check("pass: a new pass after Free", p3.json?.outcome === "pass" && (await plan())?.billing === "pass", JSON.stringify(p3.json));
  sql(`UPDATE users SET ends_at = ${t0 - 60} WHERE id = '${userId}'`);
  await fetch(`${BASE}/__scheduled?cron=*/15+*+*+*+*`);
  await new Promise((r) => setTimeout(r, 1500));
  const d = await plan();
  check("pass: a pass that ran out ends", d?.plan === "free" && d?.billing === null && d?.endsAt === null, JSON.stringify(d));
  // Refunding the only pass, while it runs, ends Pro now.
  await polarSend({ type: "order.paid", data: { id: "ord_p4", status: "paid", product_id: PASS3, net_amount: 1800, customer: { external_id: userId } } });
  const r4 = await polarSend({ type: "order.refunded", data: { id: "ord_p4", status: "refunded", product_id: PASS3, customer: { external_id: userId } } });
  check("pass: refunding the only pass ends Pro", r4.json?.outcome === "free" && (await plan())?.plan === "free", JSON.stringify(r4.json));
  // The 7-day reminder, once per end date.
  await polarSend({ type: "order.paid", data: { id: "ord_p5", status: "paid", product_id: PASS3, net_amount: 1800, customer: { external_id: userId } } });
  sql(`UPDATE users SET ends_at = ${t0 + 6 * DAY}, pass_reminded_for = NULL WHERE id = '${userId}'`);
  await fetch(`${BASE}/__scheduled?cron=17+3+*+*+*`);
  await new Promise((r) => setTimeout(r, 1500));
  const rem = sqlRows(`SELECT pass_reminded_for FROM users WHERE id = '${userId}'`)[0];
  check("pass: the 7-day reminder is marked as sent for this end date", rem?.pass_reminded_for === t0 + 6 * DAY, JSON.stringify(rem));
  // Founders keep their plan if a pass is bought anyway (refund it in Polar).
  sql(`UPDATE users SET plan = 'founder', billing = NULL, ends_at = NULL WHERE id = '${userId}'`);
  const f = await polarSend({ type: "order.paid", data: { id: "ord_p6", status: "paid", product_id: PASS3, net_amount: 1800, customer: { external_id: userId } } });
  const fo = sqlRows(`SELECT applied FROM pass_orders WHERE order_id = 'ord_p6'`)[0];
  check("pass: a founder keeps founding membership, the order is kept as not applied", f.json?.outcome?.startsWith("ignored") && (await plan())?.plan === "founder" && fo?.applied === 0, JSON.stringify([f.json, fo]));
  check("pass: founders can't buy a pass", (await call("POST", "/v1/billing/checkout", { token, body: { plan: "pass12" } })).status === 409);
  sql(`UPDATE users SET plan = 'free', billing = NULL, ends_at = NULL, renews_at = NULL, subscription_id = NULL WHERE id = '${userId}'`);
}
check("checkout without a Polar token says it opens soon", (await call("POST", "/v1/billing/checkout", { token, body: { plan: "monthly" } })).status === 503);
check("resume with nothing scheduled is refused", (await call("POST", "/v1/billing/resume", { token })).status === 409);

check("test emails are admin only", (await call("POST", "/v1/admin/test-emails", { token })).status === 403);

// Yearly renewal reminder: once, about 7 days before.
const renewsAt = Math.floor(Date.now() / 1000) + 6 * 86400;
sql(`UPDATE users SET plan = 'pro', billing = 'yearly', renews_at = ${renewsAt}, renewal_reminded_for = NULL WHERE id = '${userId}'`);
await fetch(`${BASE}/__scheduled?cron=17+3+*+*+*`);
await new Promise((r) => setTimeout(r, 500));
check("renewal reminder goes out about 7 days before a yearly renewal", sqlRows(`SELECT renewal_reminded_for FROM users WHERE id = '${userId}'`)[0]?.renewal_reminded_for === renewsAt);
sql(`UPDATE users SET plan = 'free', billing = NULL, renews_at = NULL WHERE id = '${userId}'`);

// Admin dashboard numbers: app version and Mac per sign-in, and the daily snapshot
{
  await call("GET", "/v1/me", { token, headers: { "X-Sayd-Version": "1.0 (1)", "X-Sayd-Device": "Mac14,2, macOS 26.1" } });
  await new Promise((r) => setTimeout(r, 300));
  const s = sqlRows(`SELECT app_version, device FROM sessions WHERE user_id = '${userId}'`)[0];
  check("sign-in remembers the app version and Mac", s?.app_version === "1.0 (1)" && s?.device === "Mac14,2, macOS 26.1", JSON.stringify(s));
  await call("GET", "/v1/me", { token, headers: { "X-Sayd-Version": "  1.1 (2)  " } });
  await new Promise((r) => setTimeout(r, 300));
  const s2 = sqlRows(`SELECT app_version, device FROM sessions WHERE user_id = '${userId}'`)[0];
  check("a new app version replaces the old one, and keeps the Mac", s2?.app_version === "1.1 (2)" && s2?.device === "Mac14,2, macOS 26.1", JSON.stringify(s2));
  const day = new Date().toISOString().slice(0, 10);
  const snap = sqlRows(`SELECT users, mrr_cents FROM daily_stats WHERE day = '${day}'`)[0];
  const users = sqlRows(`SELECT COUNT(*) AS n FROM users`)[0]?.n;
  check("the daily cron saves a snapshot for the dashboard", snap && snap.users >= 1 && snap.users <= users && typeof snap.mrr_cents === "number", JSON.stringify(snap));
}

// Sign out
check("sign out", (await call("POST", "/v1/auth/signout", { token })).status === 200);
check("token stops working after sign out", (await call("GET", "/v1/me", { token })).status === 401);

// Delete account: a fresh email account, deleted, then gone everywhere
{
  const gone = `delete.me+${Date.now()}@example.com`;
  const st = await call("POST", "/v1/auth/email/start", { body: { email: gone } });
  const vr = await call("POST", "/v1/auth/email/verify", { body: { email: gone, code: st.json?.devCode } });
  const t = vr.json?.token;
  const id = sqlRows(`SELECT id FROM users WHERE email = '${gone}'`)[0]?.id;
  check("delete account needs a session", (await call("DELETE", "/v1/me")).status === 401);
  sql(`INSERT INTO usage (user_id, week, words) VALUES ('${id}', '2026-W40', 321)`);
  const del = await call("DELETE", "/v1/me", { token: t, body: { reason: "too_expensive", note: "  Just testing  " } });
  check("delete account", del.status === 200 && del.json?.deleted === true, JSON.stringify(del.json));
  check("deleted account's session stops working", (await call("GET", "/v1/me", { token: t })).status === 401);
  check(
    "deleted account leaves nothing behind",
    sqlRows(`SELECT COUNT(*) AS n FROM users WHERE email = '${gone}'`)[0]?.n === 0 &&
      sqlRows(`SELECT COUNT(*) AS n FROM sessions WHERE user_id = '${id}'`)[0]?.n === 0 &&
      sqlRows(`SELECT COUNT(*) AS n FROM usage WHERE user_id = '${id}'`)[0]?.n === 0
  );
  // Kept for 30 days with the reason, so the dashboard can show it and restore it.
  const kept = sqlRows(`SELECT by, reason, note, words_total, erase_at - deleted_at AS keep FROM deleted_users WHERE id = '${id}'`)[0];
  check("a deleted account is kept 30 days with its reason", kept?.by === "self" && kept?.reason === "too_expensive" && kept?.note === "Just testing" && kept?.words_total === 321 && kept?.keep === 30 * 86400, JSON.stringify(kept));
  // A reason the app doesn't know is dropped.
  // Restore: back on Free with the name and word counts.
  const rs = await call("POST", `/__dev/user-action/${id}`, { body: { action: "restore" } });
  const back = sqlRows(`SELECT plan, email FROM users WHERE id = '${id}'`)[0];
  check("restore brings the account back on Free", rs.json?.ok && back?.plan === "free" && back?.email === gone && sqlRows(`SELECT words FROM usage WHERE user_id = '${id}' AND week = '2026-W40'`)[0]?.words === 321 && sqlRows(`SELECT COUNT(*) n FROM deleted_users WHERE id = '${id}'`)[0]?.n === 0, JSON.stringify([rs.json, back]));
  check("restoring twice says it's gone", (await call("POST", `/__dev/user-action/${id}`, { body: { action: "restore" } })).json?.error?.includes("isn't in the deleted list"));
  // Delete again, sign up again with the same email, and the old one can't be restored over the new one.
  const st2 = await call("POST", "/v1/auth/email/start", { body: { email: gone } });
  const vr2 = await call("POST", "/v1/auth/email/verify", { body: { email: gone, code: st2.json?.devCode } });
  await call("DELETE", "/v1/me", { token: vr2.json?.token });
  const st3 = await call("POST", "/v1/auth/email/start", { body: { email: gone } });
  const vr3 = await call("POST", "/v1/auth/email/verify", { body: { email: gone, code: st3.json?.devCode } });
  const newId = sqlRows(`SELECT id FROM users WHERE email = '${gone}'`)[0]?.id;
  check("signing up again after deleting makes a new account", vr3.status === 200 && newId && newId !== id, JSON.stringify([vr3.status, newId]));
  check("restore refuses when the email has a new account", (await call("POST", `/__dev/user-action/${id}`, { body: { action: "restore" } })).json?.error?.includes("already has a new Sayd account"));
  // After 30 days it's erased, leaving a record with no email.
  sql(`UPDATE deleted_users SET erase_at = 1 WHERE id = '${id}'`);
  await fetch(`${BASE}/__scheduled?cron=17+3+*+*+*`);
  await new Promise((r) => setTimeout(r, 1500));
  check("after 30 days the account is erased", sqlRows(`SELECT COUNT(*) n FROM deleted_users WHERE id = '${id}'`)[0]?.n === 0);
  const rec = sqlRows(`SELECT reason, by_self FROM deleted_records ORDER BY id DESC LIMIT 1`)[0];
  check("an anonymous record stays", rec?.by_self === 1 && rec?.reason !== undefined, JSON.stringify(rec));
  await call("DELETE", "/v1/me", { token: vr3.json?.token });
}

// Prices: one place, read by the website and the app
{
  const r = await call("GET", "/v1/prices");
  check("prices are public and in cents", r.status === 200 && r.json?.proMonthly === 600 && r.json?.proYearly === 5400 && r.json?.founder === 7900 && r.json?.currency === "usd", JSON.stringify(r.json));
  // A price move for someone who has since cancelled is closed by the daily job without touching Polar.
  sql(`DELETE FROM price_moves WHERE subscription_id = 'sub_gone'`);
  sql(`INSERT INTO price_moves (subscription_id, user_id, key, from_cents, to_cents, change_id, notified_at, due_at) VALUES ('sub_gone', '${userId}', 'pro_monthly', 600, 800, 1, 1, 1)`);
  await fetch(`${BASE}/__scheduled?cron=17+3+*+*+*`);
  await new Promise((r) => setTimeout(r, 1500));
  const row = sqlRows(`SELECT done_at FROM price_moves WHERE subscription_id = 'sub_gone'`)[0];
  check("daily job skips price moves for people who stopped paying", row && row.done_at > 0, JSON.stringify(row));
}

// Founding places: a number the owner changes in the dashboard (Yves, 7 Nov 2026)
{
  const set = (places) => call("POST", "/__dev/founding-places", { body: { places } });
  sql(`DELETE FROM settings WHERE key = 'founding_places'`);
  const signUp = async (e) => {
    const st = await call("POST", "/v1/auth/email/start", { body: { email: e } });
    return (await call("POST", "/v1/auth/email/verify", { body: { email: e, code: st.json?.devCode } })).json?.token;
  };
  // One paid founder, so there is always at least one place taken.
  const fe = `founding.one+${Date.now()}@example.com`;
  await signUp(fe);
  sql(`UPDATE users SET plan = 'founder', is_test = 0, founder_order_id = 'ord_places' WHERE email = '${fe}'`);
  const taken = (await call("GET", "/v1/founding")).json?.taken ?? 0;
  check("founding places: 500 until changed", (await call("GET", "/v1/founding")).json?.total === 500 && (await call("GET", "/v1/prices")).json?.foundingPlaces === 500);
  const r = await set(taken + 7);
  check("founding places: the owner can change the number", r.json?.places === taken + 7 && r.json?.fromPlaces === 500, JSON.stringify(r.json));
  check("founding places: /v1/founding and /v1/prices show the new number",
    (await call("GET", "/v1/founding")).json?.total === taken + 7 && (await call("GET", "/v1/prices")).json?.foundingPlaces === taken + 7);
  const saved = sqlRows(`SELECT value, updated_by FROM settings WHERE key = 'founding_places'`)[0];
  check("founding places: saved with who changed it", saved?.value === String(taken + 7) && saved?.updated_by === "test", JSON.stringify(saved));
  check("founding places: the same number again is refused", typeof (await set(taken + 7)).json?.error === "string");
  for (const bad of [0, -3, 2.5, 10_001]) check(`founding places: ${bad} is refused`, typeof (await set(bad)).json?.error === "string");
  check("founding places: never below the places taken", taken >= 1 && /already taken/.test((await set(taken - 1)).json?.error ?? ""), `taken ${taken}`);
  // Sold out: a buyer can't start a founding checkout once every place is taken.
  check("founding places: can be set to exactly the places taken", (await set(taken)).json?.places === taken);
  const co = await call("POST", "/v1/billing/checkout", { token: await signUp(`founding.full+${Date.now()}@example.com`), body: { plan: "founder" } });
  check("founding places: sold out when every place is taken, with the right number", co.status === 409 && co.json?.error === "sold_out" && co.json?.message?.includes(`All ${taken} founding`), JSON.stringify(co.json));
  sql(`DELETE FROM settings WHERE key = 'founding_places'`);
  sql(`UPDATE users SET plan = 'free', founder_order_id = NULL WHERE email = '${fe}'`);
  check("founding places: back to 500 when the setting is removed", (await call("GET", "/v1/founding")).json?.total === 500);
}

// Phase 2: account actions from the dashboard, suspension, free Pro, alerts and the digest
{
  const act = (id, body) => call("POST", `/__dev/user-action/${id}`, { body });
  const mk = async (e) => {
    const st = await call("POST", "/v1/auth/email/start", { body: { email: e } });
    const vr = await call("POST", "/v1/auth/email/verify", { body: { email: e, code: st.json?.devCode } });
    return { token: vr.json?.token, id: sqlRows(`SELECT id FROM users WHERE email = '${e}'`)[0]?.id };
  };
  const p = await mk(`phase2+${Date.now()}@example.com`);

  // Give Pro for free, for a set time; never counted as income; ends on its date
  const until = Math.floor(Date.now() / 1000) + 30 * 86400;
  const comp = await act(p.id, { action: "comp", until });
  const me1 = await call("GET", "/v1/me", { token: p.token });
  check("give Pro for free", comp.json?.ok && me1.json?.plan?.plan === "pro" && me1.json?.usage?.limit === null, JSON.stringify(comp.json));
  check("free Pro isn't income (no subscription, comped)", sqlRows(`SELECT comped, subscription_id FROM users WHERE id = '${p.id}'`)[0]?.comped === 1);
  check("free Pro refuses a past date", (await act(p.id, { action: "comp", until: 1000 })).json?.error === "Pick a date in the future.");
  sql(`UPDATE users SET comp_until = 1000 WHERE id = '${p.id}'`);
  await fetch(`${BASE}/__scheduled?cron=17+3+*+*+*`);
  await new Promise((r) => setTimeout(r, 1500));
  check("free Pro ends on its date", sqlRows(`SELECT plan, comped FROM users WHERE id = '${p.id}'`)[0]?.plan === "free");
  check("founders can't be given Pro", (sql(`UPDATE users SET plan = 'founder' WHERE id = '${p.id}'`), (await act(p.id, { action: "comp", until: null })).json?.error?.includes("Founding")));
  sql(`UPDATE users SET plan = 'free' WHERE id = '${p.id}'`);

  // This week's words: set, with before and after
  sql(`INSERT INTO usage (user_id, week, words) VALUES ('${p.id}', '${me1.json.usage.week}', 3900) ON CONFLICT(user_id, week) DO UPDATE SET words = 3900`);
  const w = await act(p.id, { action: "words", words: 0 });
  check("reset this week's words", w.json?.detail?.before === 3900 && w.json?.detail?.after === 0, JSON.stringify(w.json));

  // Suspend: the cloud says no, the account still works
  check("suspend", (await act(p.id, { action: "suspend" })).json?.ok === true);
  const chat = await call("POST", "/v1/chat", { token: p.token, body: { instructions: "x", prompt: "y" } });
  check("suspended accounts can't use the cloud", chat.status === 403 && chat.json?.error === "suspended", JSON.stringify(chat.json));
  const me2 = await call("GET", "/v1/me", { token: p.token });
  check("suspended accounts still sign in and see their plan", me2.status === 200 && me2.json?.suspended === true);
  check("unsuspend", (await act(p.id, { action: "unsuspend" })).json?.ok === true && (await call("GET", "/v1/me", { token: p.token })).json?.suspended === false);

  // Edit: name, then email (signs them out so the new email is confirmed by signing in)
  check("edit name", (await act(p.id, { action: "edit", name: "  Ada   Obi " })).json?.detail?.name?.to === "Ada Obi");
  check("edit refuses an email already in use", (await act(p.id, { action: "edit", email })).json?.error?.includes("already uses"));
  const newEmail = `phase2new+${Date.now()}@example.com`;
  const ed = await act(p.id, { action: "edit", email: newEmail.toUpperCase() });
  check("edit email", ed.json?.detail?.email?.to === newEmail, JSON.stringify(ed.json));
  check("changing the email signs them out", (await call("GET", "/v1/me", { token: p.token })).status === 401);
  const again2 = await mk(newEmail);
  check("they sign in with the new email to the same account", again2.id === p.id);

  // Sign out everywhere
  const so = await act(p.id, { action: "signout" });
  check("sign out everywhere", so.json?.detail?.sessions >= 1 && (await call("GET", "/v1/me", { token: again2.token })).status === 401, JSON.stringify(so.json));

  // Delete from the dashboard: same path as the app's Delete account
  const dl = await act(p.id, { action: "delete", reason: "Asked by email", by: "owner@example.com" });
  check("delete from the dashboard", dl.json?.ok && sqlRows(`SELECT COUNT(*) n FROM users WHERE id = '${p.id}'`)[0]?.n === 0, JSON.stringify(dl.json));
  const kd = sqlRows(`SELECT by, note FROM deleted_users WHERE id = '${p.id}'`)[0];
  check("a dashboard delete keeps who and why", kd?.by === "owner@example.com" && kd?.note === "Asked by email", JSON.stringify(kd));
  check("actions on a deleted account say so", (await act(p.id, { action: "signout" })).json?.error === "This account no longer exists.");

  // Alerts: errors in the last 15 minutes, a bad webhook, and the digest (no email or push set up locally, but each is logged)
  sql(`DELETE FROM alerts_log`);
  sql(`DELETE FROM settings WHERE key IN ('alerts_off', 'digest_sent', 'digest_hour_utc')`);
  const lastBucket = Math.floor(Date.now() / 1000 / 900) - 1;
  sql(`INSERT OR REPLACE INTO request_buckets (bucket, requests, errors) VALUES (${lastBucket}, 40, 5)`);
  sql(`INSERT INTO settings (key, value, updated_at) VALUES ('digest_hour_utc', '0', 0)`);
  await fetch(`${BASE}/__scheduled?cron=*/15+*+*+*+*`);
  await new Promise((r) => setTimeout(r, 2500));
  const kinds = sqlRows(`SELECT kind, title FROM alerts_log ORDER BY id`);
  check("error alert when more than 2% of requests fail", kinds.some((k) => k.kind === "errors" && k.title.startsWith("13%")), JSON.stringify(kinds));
  check("daily digest goes out once it's time", kinds.some((k) => k.kind === "digest"), JSON.stringify(kinds));
  await fetch(`${BASE}/__scheduled?cron=*/15+*+*+*+*`);
  await new Promise((r) => setTimeout(r, 2500));
  check("the same alert and digest aren't sent twice", sqlRows(`SELECT COUNT(*) n FROM alerts_log`)[0]?.n === kinds.length);
  sql(`INSERT INTO settings (key, value, updated_at) VALUES ('alerts_off', 'webhook', 0)`);
  await call("POST", "/v1/polar/webhook", { raw: "{}", headers: { "webhook-id": "x", "webhook-timestamp": "1", "webhook-signature": "v1,bad" } });
  await new Promise((r) => setTimeout(r, 800));
  check("an alert switched off isn't sent", sqlRows(`SELECT COUNT(*) n FROM alerts_log WHERE kind = 'webhook'`)[0]?.n === 0);
  sql(`DELETE FROM settings WHERE key = 'alerts_off'`);
  await call("POST", "/v1/polar/webhook", { raw: "{}", headers: { "webhook-id": "x", "webhook-timestamp": "1", "webhook-signature": "v1,bad" } });
  await new Promise((r) => setTimeout(r, 800));
  check("a webhook with a bad signature raises an alert", sqlRows(`SELECT COUNT(*) n FROM alerts_log WHERE kind = 'webhook'`)[0]?.n === 1);
  sql(`DELETE FROM request_buckets`);
  sql(`DELETE FROM settings WHERE key IN ('digest_sent', 'digest_hour_utc')`);
}

// Anonymous app usage data: daily totals only, no sign-in
{
  const today = new Date().toISOString().slice(0, 10);
  sql(`DELETE FROM app_events_daily WHERE app_version = 'test 9'`);
  const send = (body) => call("POST", "/v1/events", { body });
  const ok1 = await send({ day: today, app: "test 9", events: [{ n: "dictation", d: "cloud", c: 3, s: 120 }, { n: "setup", d: "accessibility", c: 1 }] });
  const ok2 = await send({ day: today, app: "test 9", events: [{ n: "dictation", d: "cloud", c: 2, s: 30 }] });
  const row = sqlRows(`SELECT count, total FROM app_events_daily WHERE day = '${today}' AND name = 'dictation' AND detail = 'cloud' AND app_version = 'test 9'`)[0];
  check("app events add up into daily totals", ok1.status === 200 && ok2.status === 200 && row?.count === 5 && row?.total === 150, JSON.stringify(row));
  check("app events need no sign-in and keep no user", sqlRows(`PRAGMA table_info(app_events_daily)`).every((c) => !/user|ip|device/.test(c.name)));
  check("app events refuse a bad name", (await send({ day: today, app: "test 9", events: [{ n: "Bad Name!", c: 1 }] })).status === 400);
  check("app events refuse text in the detail", (await send({ day: today, app: "test 9", events: [{ n: "dictation", d: "hello world, my secret", c: 1 }] })).status === 400);
  check("app events refuse old days", (await send({ day: "2020-01-01", app: "test 9", events: [{ n: "active", c: 1 }] })).status === 400);
  check("app events refuse huge batches", (await send({ day: today, app: "test 9", events: Array.from({ length: 101 }, () => ({ n: "active", c: 1 })) })).status === 400);
  sql(`DELETE FROM app_events_daily WHERE app_version = 'test 9'`);
}

// Gift passes: bought without an account, opened in Sayd by the receiver, never given to the buyer.
{
  const DAY = 86400;
  const t0 = Math.floor(Date.now() / 1000);
  const PASS12 = "6515bada-9a6b-47f7-b43c-321e34904785";
  const signUp = async (e) => {
    const s = await call("POST", "/v1/auth/email/start", { body: { email: e } });
    const v = await call("POST", "/v1/auth/email/verify", { body: { email: e, code: s.json.devCode } });
    return { token: v.json.token, id: v.json.user.id };
  };
  const stamp = Date.now();
  const ada = await signUp(`gift.ada+${stamp}@example.com`);
  const buyerEmail = `gift.buyer+${stamp}@example.com`;
  const buyer = await signUp(buyerEmail); // the buyer has a Sayd account too: the gift must not land on it
  const me = async (tk) => (await call("GET", "/v1/me", { token: tk })).json?.plan;
  sql(`DELETE FROM gifts WHERE id LIKE 'gtest%'`);
  sql(`DELETE FROM pass_orders WHERE order_id LIKE 'ord_g%'`);
  const make = (id, code, months, delivery, sendAt) =>
    sql(`INSERT INTO gifts (id, code, months, delivery, to_name, to_email, from_name, message, send_at, status, created_at) VALUES ('${id}', '${code}', ${months}, '${delivery}', 'Ada', ${delivery === "email" ? `'ada@example.com'` : "NULL"}, 'Tunde', 'Talk instead of type.', ${sendAt ?? "NULL"}, 'pending', ${t0})`);
  const pay = (id, order, product, extra = {}) => polarSend({ type: "order.paid", data: { id: order, status: "paid", product_id: product, net_amount: 1800, metadata: { gift_id: id, kind: "gift" }, customer: { email: buyerEmail, external_id: null }, ...extra } });
  const gift = (id) => sqlRows(`SELECT * FROM gifts WHERE id = '${id}'`)[0];

  // Starting a gift checks what it needs before going to Polar.
  const start = (b) => call("POST", "/v1/gift/checkout", { body: { months: 3, how: "email", toName: "Ada", toEmail: "ada@example.com", fromName: "Tunde", ...b } });
  check("gift: 3 or 12 months only", (await start({ months: 6 })).status === 400);
  check("gift: emailing them needs their email", (await start({ toEmail: "nope" })).json?.error === "bad_email");
  check("gift: needs the buyer's name", (await start({ fromName: " " })).json?.error === "bad_name");
  check("gift: a day in the past is refused", (await start({ sendOn: "2020-01-01" })).json?.error === "bad_date");
  check("gift: a day more than a year ahead is refused", (await start({ sendOn: "2099-01-01" })).json?.error === "bad_date");
  check("gift: a day that doesn't exist is refused", (await start({ sendOn: "2027-02-30" })).json?.error === "bad_date");
  check("gift: a good gift waits for Polar (opens soon without a token)", (await start({})).status === 503);
  check("gift: the website may call it (CORS)", (await fetch(`${BASE}/v1/gift/open`, { method: "POST", headers: { origin: "http://localhost:4321", "content-type": "application/json", "x-test-ip": "10.9.9.9" }, body: JSON.stringify({ code: "GIFT-AAAA-AAAA" }) })).headers.get("access-control-allow-origin") === "http://localhost:4321");

  // Emailed right after paying.
  make("gtestgift1", "GIFT-AAAA-BBBB", 3, "email", null);
  const p1 = await pay("gtestgift1", "ord_g1", PASS3);
  check("gift: paid and emailed to them straight away", p1.json?.outcome === "gift" && gift("gtestgift1")?.status === "sent" && gift("gtestgift1")?.buyer_email === buyerEmail, JSON.stringify([p1.json, gift("gtestgift1")]));
  check("gift: the buyer doesn't get Pro", (await me(buyer.token))?.plan === "free" && sqlRows(`SELECT COUNT(*) AS n FROM pass_orders WHERE order_id = 'ord_g1'`)[0]?.n === 0);
  check("gift: the same payment twice changes nothing", (await pay("gtestgift1", "ord_g1", PASS3)).json?.outcome?.startsWith("ignored"));
  const st = await call("POST", "/v1/gift/status", { body: { id: "gtestgift1" } });
  check("gift: the thank-you page sees it was sent, with the code", st.json?.status === "sent" && st.json?.code === "GIFT-AAAA-BBBB" && st.json?.toName === "Ada", JSON.stringify(st.json));
  const view = await call("POST", "/v1/gift/open", { body: { code: "gift-aaaa-bbbb" } });
  check("gift: the gift page shows who it's from and the message", view.json?.state === "ready" && view.json?.fromName === "Tunde" && view.json?.message === "Talk instead of type." && view.json?.months === 3, JSON.stringify(view.json));
  check("gift: an unknown code is not found", (await call("POST", "/v1/gift/open", { body: { code: "GIFT-ZZZZ-ZZZZ" } })).status === 404);
  check("gift: the old GET lookups are gone", (await call("GET", "/v1/gift/open/GIFT-AAAA-BBBB")).status === 404 && (await call("GET", "/v1/gift/status/gtestgift1")).status === 404);

  // Opening it in Sayd.
  const o1 = await call("POST", "/v1/gift/redeem", { token: ada.token, body: { code: "aaaabbbb" } });
  const a1 = await me(ada.token);
  check("gift: opening it starts a 3-month pass (any case, no dashes)", o1.status === 200 && o1.json?.opened?.months === 3 && o1.json?.opened?.fromName === "Tunde" && a1?.plan === "pro" && a1?.billing === "pass" && a1.endsAt - t0 > 88 * DAY && a1.endsAt - t0 < 93 * DAY, JSON.stringify([o1.json, a1]));
  check("gift: the reply carries the new account", o1.json?.account?.plan?.billing === "pass");
  check("gift: it can't be opened twice", (await call("POST", "/v1/gift/redeem", { token: ada.token, body: { code: "GIFT-AAAA-BBBB" } })).json?.error === "gift_opened");
  check("gift: the gift page says it's been opened, without the message", (await call("POST", "/v1/gift/open", { body: { code: "GIFT-AAAA-BBBB" } })).json?.state === "opened" && (await call("POST", "/v1/gift/open", { body: { code: "GIFT-AAAA-BBBB" } })).json?.message === null);
  check("gift: someone else can't open it either", (await call("POST", "/v1/gift/redeem", { token: buyer.token, body: { code: "GIFT-AAAA-BBBB" } })).json?.error === "gift_opened");
  check("gift: a code that can't be one is refused", (await call("POST", "/v1/gift/redeem", { token: ada.token, body: { code: "!!" } })).json?.error === "bad_code");
  check("gift: an unknown code is not found", (await call("POST", "/v1/gift/redeem", { token: ada.token, body: { code: "hello" } })).json?.error === "no_code");
  check("gift: opening needs sign-in", (await call("POST", "/v1/gift/redeem", { body: { code: "GIFT-AAAA-BBBB" } })).status === 401);

  // Given by the buyer: ready as soon as it's paid. A second gift adds its months on.
  make("gtestgift2", "GIFT-CCCC-DDDD", 12, "me", null);
  const p2 = await pay("gtestgift2", "ord_g2", PASS12, { net_amount: 5400 });
  check("gift: handed over by the buyer, ready straight away", p2.json?.outcome === "gift" && gift("gtestgift2")?.status === "sent", JSON.stringify(gift("gtestgift2")));
  const o2 = await call("POST", "/v1/gift/redeem", { token: ada.token, body: { code: "GIFT-CCCC-DDDD" } });
  const a2 = await me(ada.token);
  check("gift: a second gift adds 12 months after the first", o2.json?.opened?.extended === true && a2.endsAt - a1.endsAt > 360 * DAY && a2.endsAt - a1.endsAt < 370 * DAY, JSON.stringify([o2.json, a1.endsAt, a2.endsAt]));

  // On a date: waits, then goes out with the 15-minute job.
  make("gtestgift3", "GIFT-EEEE-FFFF", 3, "email", t0 + 5 * DAY);
  await pay("gtestgift3", "ord_g3", PASS3);
  check("gift: a dated gift waits after paying", gift("gtestgift3")?.status === "paid", JSON.stringify(gift("gtestgift3")));
  sql(`UPDATE gifts SET send_at = ${t0 - 60} WHERE id = 'gtestgift3'`);
  await fetch(`${BASE}/__scheduled?cron=*/15+*+*+*+*`);
  await new Promise((r) => setTimeout(r, 400));
  check("gift: its day comes and it goes out", gift("gtestgift3")?.status === "sent" && gift("gtestgift3")?.sent_at > 0, JSON.stringify(gift("gtestgift3")));

  // Who can't open one, and the code still works afterwards.
  sql(`UPDATE users SET plan = 'founder' WHERE id = '${buyer.id}'`);
  const f = await call("POST", "/v1/gift/redeem", { token: buyer.token, body: { code: "GIFT-EEEE-FFFF" } });
  check("gift: a founding member is told Pro is already theirs, and the code still works", f.json?.error === "already_pro" && gift("gtestgift3")?.status === "sent", JSON.stringify(f.json));
  sql(`UPDATE users SET plan = 'pro', billing = 'monthly', subscription_id = 'sub_g' WHERE id = '${buyer.id}'`);
  check("gift: someone on a Pro plan is told to wait or pass it on", (await call("POST", "/v1/gift/redeem", { token: buyer.token, body: { code: "GIFT-EEEE-FFFF" } })).json?.error === "already_pro");
  sql(`UPDATE users SET plan = 'free', billing = NULL, subscription_id = NULL WHERE id = '${buyer.id}'`);

  // Unpaid and refunded gifts.
  make("gtestgift4", "GIFT-GGGG-HHHH", 3, "me", null);
  check("gift: an unpaid gift can't be opened", (await call("POST", "/v1/gift/redeem", { token: buyer.token, body: { code: "GIFT-GGGG-HHHH" } })).json?.error === "no_gift");
  const r3 = await polarSend({ type: "order.refunded", data: { id: "ord_g3", status: "refunded", product_id: PASS3, metadata: { gift_id: "gtestgift3" }, customer: { email: buyerEmail } } });
  check("gift: refunding an unopened gift stops its code", r3.json?.outcome === "gift_refunded" && (await call("POST", "/v1/gift/redeem", { token: buyer.token, body: { code: "GIFT-EEEE-FFFF" } })).json?.error === "gift_refunded", JSON.stringify(r3.json));
  const r2 = await polarSend({ type: "order.refunded", data: { id: "ord_g2", status: "refunded", product_id: PASS12, metadata: { gift_id: "gtestgift2" }, customer: { email: buyerEmail } } });
  check("gift: refunding an opened gift takes its months back from the receiver", r2.json?.outcome === "pass_shortened" && (await me(ada.token))?.endsAt === a1.endsAt, JSON.stringify([r2.json, (await me(ada.token))?.endsAt, a1.endsAt]));
  check("gift: a partial refund changes nothing", (await polarSend({ type: "order.refunded", data: { id: "ord_g1", status: "partially_refunded", product_id: PASS3, metadata: { gift_id: "gtestgift1" } } })).json?.outcome?.startsWith("ignored"));

  // Privacy: their email and the message go 30 days after opening; unpaid checkouts go after 3 days.
  sql(`UPDATE gifts SET opened_at = ${t0 - 31 * DAY} WHERE id = 'gtestgift1'`);
  sql(`UPDATE gifts SET created_at = ${t0 - 4 * DAY} WHERE id = 'gtestgift4'`);
  await fetch(`${BASE}/__scheduled?cron=17+3+*+*+*`);
  await new Promise((r) => setTimeout(r, 600));
  check("gift: their email and the message are cleared 30 days after it's opened", gift("gtestgift1")?.to_email === null && gift("gtestgift1")?.message === null && gift("gtestgift1")?.code === "GIFT-AAAA-BBBB", JSON.stringify(gift("gtestgift1")));
  check("gift: unpaid checkouts are cleared after 3 days", !gift("gtestgift4"));
  sql(`DELETE FROM gifts WHERE id LIKE 'gtest%'`);
}

// Free Pro codes: made in the dashboard, entered in the app's "Have a code?" box, once per person.
{
  const DAY = 86400;
  const t0 = Math.floor(Date.now() / 1000);
  const stamp = Date.now();
  const signUp = async (e) => {
    const s = await call("POST", "/v1/auth/email/start", { body: { email: e } });
    const v = await call("POST", "/v1/auth/email/verify", { body: { email: e, code: s.json.devCode } });
    return { token: v.json.token, id: v.json.user.id };
  };
  const plan = async (tk) => (await call("GET", "/v1/me", { token: tk })).json?.plan;
  const open = (tk, code) => call("POST", "/v1/gift/redeem", { token: tk, body: { code } });
  sql(`DELETE FROM pro_code_uses WHERE code_id LIKE 'ptest%'`);
  sql(`DELETE FROM pro_codes WHERE id LIKE 'ptest%'`);
  const make = (id, code, months, maxUses, endsAt) =>
    sql(`INSERT INTO pro_codes (id, code, months, max_uses, used, ends_at, created_at) VALUES ('${id}', '${code}', ${months}, ${maxUses ?? "NULL"}, 0, ${endsAt ?? "NULL"}, ${t0})`);
  const row = (id) => sqlRows(`SELECT * FROM pro_codes WHERE id = '${id}'`)[0];
  const a = await signUp(`code.a+${stamp}@example.com`);
  const b = await signUp(`code.b+${stamp}@example.com`);
  const c = await signUp(`code.c+${stamp}@example.com`);

  make("ptest1", `TRIAL${stamp % 100000}`, 1, 2, null);
  const code1 = row("ptest1").code;
  const o = await open(a.token, code1.toLowerCase());
  const pa = await plan(a.token);
  check("pro code: one month of Pro, no card, any case", o.status === 200 && o.json?.opened?.months === 1 && o.json?.opened?.fromName === "Sayd" && pa?.plan === "pro" && pa?.billing === "pass" && pa.endsAt - t0 > 27 * DAY && pa.endsAt - t0 < 32 * DAY, JSON.stringify([o.json, pa]));
  check("pro code: the same person can't use it twice", (await open(a.token, code1)).json?.error === "code_used" && row("ptest1").used === 1);
  check("pro code: a second person can", (await open(b.token, code1)).status === 200 && row("ptest1").used === 2);
  check("pro code: when it's used up, the next person is told", (await open(c.token, code1)).json?.error === "code_used_up" && row("ptest1").used === 2);
  check("pro code: needs sign-in", (await open(null, code1)).status === 401);

  make("ptest2", `SIX${stamp % 100000}`, 6, null, null);
  const o2 = await open(a.token, row("ptest2").code);
  const pa2 = await plan(a.token);
  check("pro code: on a pass already, the months are added after it", o2.json?.opened?.extended === true && pa2.endsAt - pa.endsAt > 175 * DAY && pa2.endsAt - pa.endsAt < 190 * DAY, JSON.stringify([o2.json, pa.endsAt, pa2.endsAt]));

  sql(`UPDATE users SET plan = 'pro', billing = 'monthly', subscription_id = 'sub_pc' WHERE id = '${c.id}'`);
  const paying = await open(c.token, row("ptest2").code);
  check("pro code: someone paying for Pro is turned away with a clear message", paying.json?.error === "already_pro" && /already pay for Pro/.test(paying.json?.message ?? "") && row("ptest2").used === 1, JSON.stringify(paying.json));
  sql(`UPDATE users SET plan = 'founder', billing = NULL, subscription_id = NULL WHERE id = '${c.id}'`);
  check("pro code: a founding member is turned away too", (await open(c.token, row("ptest2").code)).json?.error === "already_pro");
  sql(`UPDATE users SET plan = 'free' WHERE id = '${c.id}'`);

  make("ptest3", `OLD${stamp % 100000}`, 3, null, t0 - 60);
  check("pro code: past its last day it's ended", (await open(c.token, row("ptest3").code)).json?.error === "code_ended");
  sql(`UPDATE pro_codes SET turned_off_at = ${t0} WHERE id = 'ptest2'`);
  check("pro code: turned off, it's ended, and nobody new gets it", (await open(c.token, row("ptest2").code)).json?.error === "code_ended" && (await plan(c.token))?.plan === "free");
  sql(`DELETE FROM pro_code_uses WHERE code_id LIKE 'ptest%'`);
  sql(`DELETE FROM pro_codes WHERE id LIKE 'ptest%'`);
}

// Sign in with Apple (web flow). A stand-in for appleid.apple.com on port 8798 serves the signing keys, swaps
// codes for refresh tokens (checking our ES256 client secret) and records revokes. wrangler dev runs with
// APPLE_KEYS_URL=http://127.0.0.1:8798/auth/keys and APPLE_AUTH_URL=http://127.0.0.1:8798, and .dev.vars holds
// APPLE_PRIVATE_KEY (made by `node test/apple-key.mjs`) and APPLE_KEY_ID=TESTKEY123.
{
  const { createHash, createPublicKey, createVerify, randomBytes } = await import("node:crypto");
  const fs = await import("node:fs");
  const SVC = "com.yveskwameh.sayd.signin";
  const apple = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const appleJwk = { ...apple.publicKey.export({ format: "jwk" }), kid: "apple-kid", alg: "RS256", use: "sig" };
  const esPub = createPublicKey(fs.readFileSync(new URL("./apple-test-key.pem", import.meta.url), "utf8"));
  const swaps = [];
  const revokes = [];
  const readForm = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(Object.fromEntries(new URLSearchParams(d)))); });
  function secretOK(secret) {
    const [h, p, s] = String(secret ?? "").split(".");
    if (!s) return false;
    const head = JSON.parse(Buffer.from(h, "base64url").toString());
    const body = JSON.parse(Buffer.from(p, "base64url").toString());
    const v = createVerify("SHA256");
    v.update(`${h}.${p}`);
    const ok = v.verify({ key: esPub, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
    return ok && head.alg === "ES256" && head.kid === "TESTKEY123" && body.iss === "L3QP7R7FMZ" && body.sub === SVC && body.aud === "https://appleid.apple.com" && body.exp > Date.now() / 1000;
  }
  // Google's stand-in again (closed above), for the same-email check.
  const certs2 = createServer((_req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ keys: [jwk] })); });
  await new Promise((r) => certs2.listen(8799, "127.0.0.1", r));
  const appleServer = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/auth/keys") return res.end(JSON.stringify({ keys: [appleJwk] }));
    if (req.url === "/auth/token") {
      const f = await readForm(req);
      swaps.push({ ok: secretOK(f.client_secret), code: f.code, client: f.client_id });
      if (!secretOK(f.client_secret)) { res.statusCode = 400; return res.end(JSON.stringify({ error: "invalid_client" })); }
      return res.end(JSON.stringify({ refresh_token: "rt-" + f.code, access_token: "at", id_token: "x" }));
    }
    if (req.url === "/auth/revoke") {
      const f = await readForm(req);
      revokes.push({ ok: secretOK(f.client_secret), token: f.token, hint: f.token_type_hint });
      return res.end("{}");
    }
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise((r) => appleServer.listen(8798, "127.0.0.1", r));

  const appleToken = (claims, { kid = "apple-kid", tamper = false } = {}) => {
    const head = Buffer.from(JSON.stringify({ alg: "RS256", kid })).toString("base64url");
    const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const signer = createSign("RSA-SHA256");
    signer.update(`${head}.${body}`);
    let sig = signer.sign(apple.privateKey).toString("base64url");
    if (tamper) sig = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
    return `${head}.${body}.${sig}`;
  };
  const verifierPair = () => {
    const verifier = randomBytes(32).toString("base64url");
    return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
  };
  const post = (path, form) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form) });

  /** Starts a sign-in and returns everything Apple would see. */
  async function begin() {
    const v = verifierPair();
    const s = await call("POST", "/v1/auth/apple/start", { body: { challenge: v.challenge } });
    const u = new URL(s.json.url);
    return { ...v, state: s.json.state, nonce: u.searchParams.get("nonce"), url: u };
  }
  const claimsFor = (b, extra = {}) => ({ iss: "https://appleid.apple.com", aud: SVC, exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), sub: "apple-sub-" + stamp, nonce: b.nonce, email: aEmail, email_verified: "true", ...extra });
  const stamp = Date.now();
  const aEmail = `apple.person+${stamp}@example.com`;
  // A sign-in link carries a one-time code; cancel and error pages only send the app an error.
  const linkFrom = (html) => (html.match(/href="(sayd:\/\/apple\?state=[^"]*code=[^"]+)"/) ?? [])[1]?.replace(/&amp;/g, "&");
  const errorLink = (html) => (html.match(/href="(sayd:\/\/apple\?error=[^"]+)"/) ?? [])[1];

  check("apple: start refuses a bad challenge", (await call("POST", "/v1/auth/apple/start", { body: { challenge: "short" } })).status === 400);
  const b1 = await begin();
  check("apple: start gives Apple's sign-in address", b1.url.pathname === "/auth/authorize" && b1.url.searchParams.get("client_id") === SVC && b1.url.searchParams.get("response_mode") === "form_post" && b1.url.searchParams.get("scope") === "name email" && b1.url.searchParams.get("redirect_uri") === "https://api.getsayd.xyz/v1/auth/apple/callback" && !!b1.nonce, b1.url.toString());

  const cb1 = await post("/v1/auth/apple/callback", { state: b1.state, code: "c1", id_token: appleToken(claimsFor(b1)), user: JSON.stringify({ name: { firstName: "Ada", lastName: "Eze" }, email: aEmail }) });
  const page1 = await cb1.text();
  const link1 = linkFrom(page1);
  check("apple: Apple's answer gives a page that opens Sayd", cb1.status === 200 && !!link1 && page1.includes("location.href="), page1.slice(0, 200));
  const l1 = new URL(link1 ?? "sayd://apple");
  check("apple: a wrong verifier can't finish", (await call("POST", "/v1/auth/apple/finish", { body: { state: l1.searchParams.get("state"), code: l1.searchParams.get("code"), verifier: verifierPair().verifier } })).status === 401);
  const f1 = await call("POST", "/v1/auth/apple/finish", { body: { state: l1.searchParams.get("state"), code: l1.searchParams.get("code"), verifier: b1.verifier } });
  check("apple: the app that started it finishes and gets a session", f1.status === 200 && typeof f1.json?.token === "string" && f1.json?.user?.email === aEmail.toLowerCase() && f1.json?.user?.method === "apple", JSON.stringify(f1.json));
  check("apple: the name comes from Apple's first answer", f1.json?.user?.name === "Ada Eze" && f1.json?.needsName === false, JSON.stringify(f1.json?.user));
  check("apple: the hand-back code works once", (await call("POST", "/v1/auth/apple/finish", { body: { state: l1.searchParams.get("state"), code: l1.searchParams.get("code"), verifier: b1.verifier } })).status === 401);
  await new Promise((r) => setTimeout(r, 400));
  const aRow = () => sqlRows(`SELECT id, apple_sub, apple_refresh FROM users WHERE email = '${aEmail.toLowerCase()}'`)[0] ?? {};
  check("apple: Apple's code is swapped with a valid client secret and the refresh token kept encrypted", swaps.at(-1)?.ok === true && swaps.at(-1)?.code === "c1" && typeof aRow().apple_refresh === "string" && !aRow().apple_refresh.includes("rt-c1"), JSON.stringify([swaps.at(-1), aRow().apple_refresh]));

  // Signing in again: Apple sends no name and may send no email; the Apple id finds the same account.
  const b2 = await begin();
  const c2 = claimsFor(b2);
  delete c2.email;
  const link2 = linkFrom(await (await post("/v1/auth/apple/callback", { state: b2.state, id_token: appleToken(c2) })).text());
  const l2 = new URL(link2 ?? "sayd://apple");
  const f2 = await call("POST", "/v1/auth/apple/finish", { body: { state: l2.searchParams.get("state"), code: l2.searchParams.get("code"), verifier: b2.verifier } });
  check("apple: signing in again finds the same account by Apple's id", f2.json?.user?.id === f1.json?.user?.id && f2.json?.user?.name === "Ada Eze", JSON.stringify(f2.json?.user));

  // Same email as a Google account = same account.
  const gmail = `apple.google+${stamp}@example.com`;
  const gAcc = await call("POST", "/v1/auth/google", { body: { idToken: googleToken({ ...good, email: gmail, name: "Bola Ade" }) } });
  const b3 = await begin();
  const link3 = linkFrom(await (await post("/v1/auth/apple/callback", { state: b3.state, id_token: appleToken(claimsFor(b3, { sub: "apple-sub-g-" + stamp, email: gmail })) })).text());
  const l3 = new URL(link3 ?? "sayd://apple");
  const f3 = await call("POST", "/v1/auth/apple/finish", { body: { state: l3.searchParams.get("state"), code: l3.searchParams.get("code"), verifier: b3.verifier } });
  check("apple: the same email as a Google account opens that account", gAcc.status === 200 && f3.json?.user?.id === gAcc.json?.user?.id && f3.json?.user?.method === "google", JSON.stringify([gAcc.json?.user, f3.json?.user]));

  // Anything off is refused with a page, never a session.
  const refused = async (name, claimsFn, opts = {}) => {
    const b = await begin();
    const r = await post("/v1/auth/apple/callback", { state: b.state, id_token: appleToken(claimsFn(b), opts) });
    const html = await r.text();
    check(`apple: refused, ${name}`, r.status === 400 && !linkFrom(html) && (errorLink(html) ?? "").startsWith("sayd://apple?error=failed"), `${r.status}`);
  };
  await refused("wrong audience", (b) => claimsFor(b, { aud: "someone.else" }));
  await refused("wrong issuer", (b) => claimsFor(b, { iss: "https://evil.example" }));
  await refused("expired token", (b) => claimsFor(b, { exp: Math.floor(Date.now() / 1000) - 10 }));
  await refused("wrong nonce", (b) => claimsFor(b, { nonce: "not-the-nonce" }));
  await refused("bad signature", (b) => claimsFor(b), { tamper: true });
  await refused("unknown key", (b) => claimsFor(b), { kid: "other" });
  await refused("email not verified on a new account", (b) => claimsFor(b, { sub: "apple-sub-nv-" + stamp, email: `nv+${stamp}@example.com`, email_verified: "false" }));
  {
    const r = await post("/v1/auth/apple/callback", { state: "made-up", id_token: appleToken(claimsFor({ nonce: "x" })) });
    check("apple: an unknown sign-in is refused", r.status === 400 && !linkFrom(await r.text()));
    const b = await begin();
    const c = await post("/v1/auth/apple/callback", { state: b.state, error: "user_cancelled_authorize" });
    const html = await c.text();
    check("apple: cancelling shows a calm page and tells the app, with no sign-in code", c.status === 200 && html.includes("cancelled") && !linkFrom(html) && (errorLink(html) ?? "").startsWith(`sayd://apple?error=cancelled&state=${encodeURIComponent(b.state)}`), errorLink(html));
  }

  // Apple's notifications: Sayd removed from the Apple Account signs them out and unlinks Apple.
  const note = (type, sub) => appleToken({ iss: "https://appleid.apple.com", aud: "com.yveskwameh.sayd", exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), sub: "", events: JSON.stringify({ type, sub, event_time: Date.now() }) });
  check("apple: a forged notification is refused", (await call("POST", "/v1/auth/apple/notifications", { body: { payload: appleToken({ iss: "https://appleid.apple.com", aud: "com.yveskwameh.sayd", exp: 0, sub: "x" }) } })).status === 400);
  const n = await call("POST", "/v1/auth/apple/notifications", { body: { payload: note("consent-revoked", "apple-sub-g-" + stamp) } });
  check("apple: consent revoked signs them out and unlinks Apple", n.status === 200 && (await call("GET", "/v1/me", { token: f3.json?.token })).status === 401 && !sqlRows(`SELECT apple_sub FROM users WHERE email = '${gmail}'`)[0]?.apple_sub, JSON.stringify(n.json));

  // Deleting the account tells Apple (revoke with the stored refresh token).
  const del = await call("DELETE", "/v1/me", { token: f2.json?.token });
  check("apple: deleting the account revokes Apple's token", del.status === 200 && revokes.at(-1)?.ok === true && revokes.at(-1)?.token === "rt-c1" && revokes.at(-1)?.hint === "refresh_token", JSON.stringify(revokes));
  check("apple: Apple's token isn't kept in the 30-day copy", !String(sqlRows(`SELECT user_json FROM deleted_users WHERE email = '${aEmail.toLowerCase()}'`)[0]?.user_json ?? "").includes('"apple_refresh":"'));

  // The iPhone app's built-in Sign in with Apple: the identity token's audience is the bundle id.
  {
    const nEmail = `apple.ios+${stamp}@example.com`;
    const iosClaims = (extra = {}) => ({ iss: "https://appleid.apple.com", aud: "com.yveskwameh.sayd", exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), sub: "apple-ios-" + stamp, email: nEmail, email_verified: true, ...extra });
    const n1 = await call("POST", "/v1/auth/apple/native", { body: { identityToken: appleToken(iosClaims()), name: "Chidi Obi" } });
    check("apple ios: a token for the bundle id signs in with the name", n1.status === 200 && typeof n1.json?.token === "string" && n1.json?.user?.email === nEmail && n1.json?.user?.name === "Chidi Obi" && n1.json?.user?.method === "apple", JSON.stringify(n1.json));
    const n2 = await call("POST", "/v1/auth/apple/native", { body: { identityToken: appleToken(iosClaims({ email: undefined })) } });
    check("apple ios: signing in again finds the same account by Apple's id", n2.status === 200 && n2.json?.user?.id === n1.json?.user?.id, JSON.stringify(n2.json?.user));
    check("apple ios: a token for the web Services ID is refused here", (await call("POST", "/v1/auth/apple/native", { body: { identityToken: appleToken(iosClaims({ aud: SVC, sub: "x-" + stamp })) } })).status === 401);
    check("apple ios: a tampered token is refused", (await call("POST", "/v1/auth/apple/native", { body: { identityToken: appleToken(iosClaims(), { tamper: true }) } })).status === 401);
    check("apple ios: an expired token is refused", (await call("POST", "/v1/auth/apple/native", { body: { identityToken: appleToken(iosClaims({ exp: Math.floor(Date.now() / 1000) - 10 })) } })).status === 401);
    check("apple ios: no token is refused", (await call("POST", "/v1/auth/apple/native", { body: {} })).status === 401);
  }
  appleServer.close();
  certs2.close();
}

// Limits kept by the server (11 Nov 2026): Free's weekly taste of Pro styles, and requests per account.
{
  const e = `limits+${Date.now()}@example.com`;
  const st = await call("POST", "/v1/auth/email/start", { body: { email: e } });
  const t = (await call("POST", "/v1/auth/email/verify", { body: { email: e, code: st.json?.devCode } })).json?.token;
  const who = await call("GET", "/v1/me", { token: t });
  const id = who.json?.user?.id, week = who.json?.usage?.week;
  check("taste: Free starts with 1,000 Pro words", who.json?.usage?.taste?.limit === 1000 && who.json?.usage?.taste?.left === 1000, JSON.stringify(who.json?.usage));
  const structure = "Rewrite it.\nThen lay it out to be easy to read:";
  const plainPidgin = "The speaker talks in Nigerian Pidgin English, often mixed with standard English.";
  const richPidgin = plainPidgin + "\nThen make it read like a well written message, the way the Structure style does.";
  const before = await call("POST", "/v1/chat", { token: t, body: { instructions: structure, prompt: "hello" } });
  check("taste: a Pro style with taste left reaches the provider", before.status === 502, String(before.status));
  sql(`INSERT INTO usage (user_id, week, words, taste_words) VALUES ('${id}', '${week}', 0, 1000) ON CONFLICT(user_id, week) DO UPDATE SET taste_words = 1000`);
  const used = await call("POST", "/v1/chat", { token: t, body: { instructions: structure, prompt: "hello", style: "structure" } });
  check("taste: a Pro style is refused once the taste is used (403)", used.status === 403 && used.json?.error === "taste_used" && used.json?.usage?.taste?.left === 0, JSON.stringify(used.json));
  const relabelled = await call("POST", "/v1/chat", { token: t, body: { instructions: structure, prompt: "hello", style: "pidgin" } });
  check("taste: calling a Pro style Pidgin doesn't get around it", relabelled.status === 403 && relabelled.json?.error === "taste_used");
  const unknown = await call("POST", "/v1/chat", { token: t, body: { instructions: "Answer my question.", prompt: "hello" } });
  check("taste: unknown instructions count as a Pro style", unknown.status === 403 && unknown.json?.error === "taste_used");
  const rich = await call("POST", "/v1/chat", { token: t, body: { instructions: richPidgin, prompt: "hello" } });
  check("taste: Pidgin laid out like Structure is a Pro style", rich.status === 403 && rich.json?.error === "taste_used");
  const pidgin = await call("POST", "/v1/chat", { token: t, body: { instructions: plainPidgin, prompt: "abeg" } });
  check("taste: plain Pidgin stays free after the taste is used", pidgin.status === 502, `${pidgin.status} ${JSON.stringify(pidgin.json)}`);
  sql(`UPDATE users SET plan = 'pro' WHERE id = '${id}'`);
  const pro = await call("GET", "/v1/me", { token: t });
  check("taste: Pro has no taste limit", pro.json?.usage?.taste?.limit === null && pro.json?.usage?.taste?.left === null, JSON.stringify(pro.json?.usage));
  const proChat = await call("POST", "/v1/chat", { token: t, body: { instructions: structure, prompt: "hello" } });
  check("taste: Pro styles are never refused on Pro", proChat.status === 502, String(proChat.status));

  // Requests per account: 30 a minute on each route.
  const minute = Math.floor(Date.now() / 60000);
  for (const m of [minute, minute + 1]) {
    sql(`INSERT INTO rate_counts (user_id, bucket, n, at) VALUES ('${id}', 'chat:m:${m}', 30, ${minute * 60}) ON CONFLICT(user_id, bucket) DO UPDATE SET n = 30`);
    sql(`INSERT INTO rate_counts (user_id, bucket, n, at) VALUES ('${id}', 'transcribe:m:${m}', 30, ${minute * 60}) ON CONFLICT(user_id, bucket) DO UPDATE SET n = 30`);
  }
  const fast = await call("POST", "/v1/chat", { token: t, body: { instructions: structure, prompt: "hello" } });
  check("rate: over 30 requests a minute is refused (429)", fast.status === 429 && fast.json?.error === "rate_limited", `${fast.status} ${JSON.stringify(fast.json)}`);
  const audio = new FormData();
  audio.append("file", new Blob([new Uint8Array(8000)], { type: "audio/wav" }), "audio.wav");
  const fastT = await fetch(BASE + "/v1/transcribe", { method: "POST", headers: { authorization: `Bearer ${t}` }, body: audio });
  check("rate: transcribe has the same limit", fastT.status === 429, String(fastT.status));
  check("rate: other requests are not limited", (await call("GET", "/v1/me", { token: t })).status === 200);
}

// One computer per account (11 Nov 2026): signing in again ends the earlier sign-in, and that computer is told why.
{
  const e = `one.computer+${Date.now()}@example.com`;
  const signIn = async () => {
    sql(`DELETE FROM email_codes WHERE email = '${e}'`);
    const st = await call("POST", "/v1/auth/email/start", { body: { email: e } });
    return (await call("POST", "/v1/auth/email/verify", { body: { email: e, code: st.json?.devCode } })).json?.token;
  };
  const first = await signIn();
  check("one computer: the first sign-in works", (await call("GET", "/v1/me", { token: first })).status === 200);
  const second = await signIn();
  const old = await call("GET", "/v1/me", { token: first });
  check("one computer: a new sign-in ends the earlier one, with the reason", old.status === 401 && old.json?.error === "signed_out" && old.json?.reason === "other_computer", JSON.stringify(old.json));
  check("one computer: the new sign-in works", (await call("GET", "/v1/me", { token: second })).status === 200);
  check("one computer: the ended sign-in is removed once told", sqlRows(`SELECT COUNT(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = '${e}'`)[0]?.n === 1);
  const again = await call("GET", "/v1/me", { token: first });
  check("one computer: the ended sign-in stays ended", again.status === 401 && again.json?.reason === undefined, JSON.stringify(again.json));
  // Admins test on several computers, so theirs are left alone.
  const a = "kvonsaata@gmail.com";
  const adminIn = async () => {
    sql(`DELETE FROM email_codes WHERE email = '${a}'`);
    const st = await call("POST", "/v1/auth/email/start", { body: { email: a } });
    return (await call("POST", "/v1/auth/email/verify", { body: { email: a, code: st.json?.devCode } })).json?.token;
  };
  const a1 = await adminIn();
  const a2 = await adminIn();
  check("one computer: admins keep every sign-in", (await call("GET", "/v1/me", { token: a1 })).status === 200 && (await call("GET", "/v1/me", { token: a2 })).status === 200);
}


// Security fixes (security plan, 11 Nov 2026)
{
  const e = `security+${Date.now()}@example.com`;
  const signIn = async (addr) => {
    sql(`DELETE FROM email_codes WHERE email = '${addr}'`);
    const st = await call("POST", "/v1/auth/email/start", { body: { email: addr } });
    return (await call("POST", "/v1/auth/email/verify", { body: { email: addr, code: st.json?.devCode } })).json;
  };
  const acct = await signIn(e);
  const t = acct.token, uid = acct.user.id;

  // Item 2: one dictation id counts once across Whisper and polishing, but never gives free words when reused.
  const count = (words, dictationId, route) => call("POST", "/__dev/count-words", { body: { userId: uid, words, dictationId, route } });
  check("words: a polished dictation counts its words", (await count(100, "dict-a", "chat")).json?.words === 100);
  check("words: Whisper for the same dictation adds nothing when it heard fewer words", (await count(90, "dict-a", "transcribe")).json?.words === 100);
  check("words: the same id sent again counts in full (no free words)", (await count(100, "dict-a", "chat")).json?.words === 200);
  check("words: and again for Whisper", (await count(80, "dict-a", "transcribe")).json?.words === 280);
  await count(50, "dict-b", "transcribe");
  check("words: polishing that writes more than was heard adds the difference", (await count(70, "dict-b", "chat")).json?.words === 350);
  check("words: without an id every request counts", (await count(10, undefined, "chat")).json?.words === 360);
  // A long recording sent to Whisper in three pieces under one id, then polished: counted once (3 Dec 2026).
  await count(600, "dict-c", "transcribe");
  await count(600, "dict-c", "transcribe");
  check("words: pieces of one long recording each count", (await count(500, "dict-c", "transcribe")).json?.words === 2060);
  check("words: its polish adds nothing beyond the pieces", (await count(1650, "dict-c", "chat")).json?.words === 2060);

  // Item 2: characters sent to the writing model, per day.
  const today = new Date().toISOString().slice(0, 10);
  sql(`INSERT INTO rate_counts (user_id, bucket, n, at) VALUES ('${uid}', 'chat:c:${today}', 299990, ${Math.floor(Date.now() / 1000)}) ON CONFLICT(user_id, bucket) DO UPDATE SET n = 299990`);
  const heavy = await call("POST", "/v1/chat", { token: t, body: { instructions: "Fix it.", prompt: "hello there, this is a test of the daily budget" } });
  check("budget: Free over 300,000 characters a day is refused (429)", heavy.status === 429 && heavy.json?.error === "rate_limited", `${heavy.status} ${JSON.stringify(heavy.json)}`);
  sql(`DELETE FROM rate_counts WHERE user_id = '${uid}' AND bucket = 'chat:c:${today}'`);
  const long = await call("POST", "/v1/chat", { token: t, body: { instructions: "Fix it.", prompt: "a".repeat(20_001), kind: "rewrite" } });
  check("budget: a rewrite over 20,000 characters is refused (400)", long.status === 400, String(long.status));

  // Item 13: only WAV recordings.
  const send = async (bytes) => {
    const f = new FormData();
    f.append("file", new Blob([bytes], { type: "audio/wav" }), "audio.wav");
    return fetch(BASE + "/v1/transcribe", { method: "POST", headers: { authorization: `Bearer ${t}` }, body: f });
  };
  const notWav = await send(new Uint8Array(8000));
  check("upload: a file that isn't WAV is refused (400)", notWav.status === 400 && (await notWav.json()).error === "bad_audio");
  const wav = new Uint8Array(8000);
  wav.set([..."RIFF"].map((ch) => ch.charCodeAt(0)), 0);
  wav.set([..."WAVE"].map((ch) => ch.charCodeAt(0)), 8);
  check("upload: a WAV file is accepted (reaches the speech step)", (await send(wav)).status !== 400);

  // Item 15: sign-in codes per email address per day.
  const capped = `codes+${Date.now()}@example.com`;
  let last;
  for (let i = 0; i < 11; i++) {
    sql(`DELETE FROM email_codes WHERE email = '${capped}'`);
    last = await call("POST", "/v1/auth/email/start", { body: { email: capped } });
  }
  check("codes: an 11th code to the same address in a day is refused", last.status === 429 && last.json?.error === "too_many_codes", `${last.status} ${JSON.stringify(last.json)}`);

  // Item 15: wrong codes per email address per day, across new codes.
  const guessed = `guess+${Date.now()}@example.com`;
  let code;
  for (let round = 0; round < 4; round++) {
    sql(`DELETE FROM email_codes WHERE email = '${guessed}'`);
    code = (await call("POST", "/v1/auth/email/start", { body: { email: guessed } })).json?.devCode;
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await call("POST", "/v1/auth/email/verify", { body: { email: guessed, code: wrong } });
  }
  sql(`DELETE FROM email_codes WHERE email = '${guessed}'`);
  code = (await call("POST", "/v1/auth/email/start", { body: { email: guessed } })).json?.devCode;
  const blocked = await call("POST", "/v1/auth/email/verify", { body: { email: guessed, code } });
  check("codes: after 20 wrong codes in a day even the right code waits until tomorrow", blocked.status === 429 && blocked.json?.error === "too_many_tries", `${blocked.status} ${JSON.stringify(blocked.json)}`);

  // Item 15: requests per address on sign-in routes.
  let limited = false;
  for (let i = 0; i < 25 && !limited; i++) {
    const r = await call("POST", "/v1/auth/email/start", { body: { email: "nope" }, headers: { "x-test-ip": "203.0.113.9" } });
    limited = r.status === 429 && r.json?.error === "rate_limited";
  }
  check("address limit: over 20 sign-in requests a minute from one address is refused", limited);
  check("address limit: another address is not affected", (await call("POST", "/v1/auth/email/start", { body: { email: "nope" } })).status === 400);

  // Item 15: wrong codes in Have a code?, per account per day.
  let redeem;
  for (let i = 0; i < 21; i++) redeem = await call("POST", "/v1/gift/redeem", { token: t, body: { code: `NOSUCH${i}X` } });
  check("redeem: after 20 wrong codes in a day the account waits until tomorrow", redeem.status === 429 && redeem.json?.error === "too_many_tries", `${redeem.status} ${JSON.stringify(redeem.json)}`);

  // Item 21: a payment message already handled is not handled again.
  const msg = JSON.stringify({ type: "checkout.updated", data: { id: "chk_replay" } });
  const h = polarHeaders(msg);
  const firstHook = await call("POST", "/v1/polar/webhook", { raw: msg, headers: h });
  const replay = await call("POST", "/v1/polar/webhook", { raw: msg, headers: h });
  check("webhook: a resent message is not handled twice", firstHook.status === 200 && firstHook.json?.outcome !== "duplicate" && replay.json?.outcome === "duplicate", `${JSON.stringify(firstHook.json)} ${JSON.stringify(replay.json)}`);
  const forged = await call("POST", "/v1/polar/webhook", { raw: msg.replace("checkout.updated", "order.paid"), headers: h });
  check("webhook: a changed message with a copied signature is refused", forged.status === 403);

  // Items 12 and 16: security headers.
  const page = await fetch(`${BASE}/open`);
  check("headers: pages can't be framed and have a content policy", page.headers.get("x-frame-options") === "DENY" && (page.headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"));
  const api = await fetch(`${BASE}/health`);
  check("headers: replies say nosniff and HTTPS only", api.headers.get("x-content-type-options") === "nosniff" && (api.headers.get("strict-transport-security") ?? "").includes("max-age"));

  // Item 9: gift lookups by POST, so codes stay out of request logs.
  check("gift: POST lookup of an unknown code is not found", (await call("POST", "/v1/gift/open", { body: { code: "GIFT-ZZZZ-ZZZZ" } })).status === 404);
  check("gift: POST lookup of an unknown gift is not found", (await call("POST", "/v1/gift/status", { body: { id: "nope" } })).status === 404);
  check("gift: a code that isn't text is refused", (await call("POST", "/v1/gift/open", { body: { code: { x: 1 } } })).status === 404);
}

// Feedback from the apps (feedback.ts) and where each person uses Sayd (platforms.ts), 20 Nov 2026.
{
  const e = `feedback+${Date.now()}@example.com`;
  const s = await call("POST", "/v1/auth/email/start", { body: { email: e } });
  const v = await call("POST", "/v1/auth/email/verify", { body: { email: e, code: s.json?.devCode } });
  const t = v.json?.token;
  const id = v.json?.user?.id;
  const android = { "X-Sayd-Version": "0.2.2 (22)", "X-Sayd-Device": "Android samsung SM-G970F" };
  await call("GET", "/v1/me", { token: t, headers: android });
  await new Promise((r) => setTimeout(r, 300));
  const u = sqlRows(`SELECT signup_platform, signup_device, signup_version FROM users WHERE id = '${id}'`)[0];
  check("platforms: the first app sign-in records how they signed up", u?.signup_platform === "android" && u?.signup_device === "Android samsung SM-G970F" && u?.signup_version === "0.2.2 (22)", JSON.stringify(u));
  await call("GET", "/v1/me", { token: t, headers: { "X-Sayd-Version": "1.0.2 (12)", "X-Sayd-Device": "Mac14,2, macOS 27.2" } });
  await new Promise((r) => setTimeout(r, 300));
  const p = sqlRows(`SELECT platform, app_version FROM user_platforms WHERE user_id = '${id}' ORDER BY platform`);
  check("platforms: each platform gets its own row", p.length === 2 && p[0].platform === "android" && p[1].platform === "mac" && p[1].app_version === "1.0.2 (12)", JSON.stringify(p));
  check("platforms: sign-up stays the first one", sqlRows(`SELECT signup_platform FROM users WHERE id = '${id}'`)[0]?.signup_platform === "android");

  const send = (body, headers = android) => call("POST", "/v1/feedback", { token: t, body, headers });
  check("feedback: needs a sign-in", (await call("POST", "/v1/feedback", { body: { answer: "great" } })).status === 401);
  check("feedback: an empty one is refused", (await send({ source: "sheet" })).status === 400);
  const great = await send({ source: "week", answer: "great", reviewed: true });
  check("feedback: Great is saved and needs no reading", great.status === 200 && sqlRows(`SELECT status, reviewed, platform FROM feedback WHERE id = '${great.json?.id}'`)[0]?.status === "done");
  const bad = await send({ source: "week", answer: "bad", reasons: ["words", "tab", "hack"], message: "  Structure dropped my last line.  ", lastError: "none" });
  const row = sqlRows(`SELECT status, reasons, message, device, app_version, last_error FROM feedback WHERE id = '${bad.json?.id}'`)[0];
  check("feedback: Not good with reasons and words is saved open", bad.status === 200 && row?.status === "open" && row?.reasons === "words,tab" && row?.message === "Structure dropped my last line.", JSON.stringify(row));
  check("feedback: app details are kept when allowed", row?.device === "Android samsung SM-G970F" && row?.app_version === "0.2.2 (22)" && row?.last_error === "none");
  const off = await send({ source: "sheet", message: "No details please", details: false });
  const r2 = sqlRows(`SELECT device, app_version, platform FROM feedback WHERE id = '${off.json?.id}'`)[0];
  check("feedback: with details off only the platform is kept", r2?.device === null && r2?.app_version === null && r2?.platform === "android", JSON.stringify(r2));
  const down = await send({ source: "thumbs", answer: "down", style: "Polish", app: "Gmail" });
  check("feedback: thumbs down keeps the style and app, never text", sqlRows(`SELECT style, app_name, message FROM feedback WHERE id = '${down.json?.id}'`)[0]?.app_name === "Gmail");
  const long = await send({ source: "sheet", message: "x".repeat(5000) });
  check("feedback: messages are cut at 2,000 characters", sqlRows(`SELECT length(message) n FROM feedback WHERE id = '${long.json?.id}'`)[0]?.n === 2000);
  sql(`INSERT INTO feedback (id, user_id, created_at, source, message) SELECT 'fill' || value, '${id}', strftime('%s','now'), 'sheet', 'x' FROM json_each('[${Array.from({ length: 30 }, (_, i) => i).join(",")}]')`);
  check("feedback: 30 a day per person at most", (await send({ source: "sheet", message: "one more" })).status === 429);
}

// Google Play billing (play.ts). A stand-in for Google on port 8797 hands out access tokens (checking the service
// account's RS256 JWT) and answers the Play Developer API for a few purchase tokens. .dev.vars holds the test service
// account and the stand-in's address (made by `node test/play-key.mjs`).
{
  const fs = await import("node:fs");
  const { createPublicKey, createVerify } = await import("node:crypto");
  const pub = createPublicKey(fs.readFileSync(new URL("./play-test-key.pem", import.meta.url), "utf8"));
  const acks = [];
  const cancels = [];
  const revokes = [];
  const defers = [];
  const refunds = [];
  const orderLookups = [];
  const orders = new Map();
  const subs = new Map();
  const products = new Map();
  const iso = (s) => new Date(Date.now() + s * 1000).toISOString();
  const readBody = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d)); });
  const google = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/token") {
      const f = Object.fromEntries(new URLSearchParams(await readBody(req)));
      const [h, p, sig] = String(f.assertion ?? "").split(".");
      const v = createVerify("RSA-SHA256");
      v.update(`${h}.${p}`);
      const claims = JSON.parse(Buffer.from(p ?? "", "base64url").toString() || "{}");
      const ok = sig && v.verify(pub, Buffer.from(sig, "base64url")) && claims.scope === "https://www.googleapis.com/auth/androidpublisher";
      if (!ok) { res.statusCode = 400; return res.end(JSON.stringify({ error: "invalid_grant" })); }
      return res.end(JSON.stringify({ access_token: "play-test-access", expires_in: 3600 }));
    }
    if (req.headers.authorization !== "Bearer play-test-access") { res.statusCode = 401; return res.end("{}"); }
    const base = "/androidpublisher/v3/applications/com.yveskwameh.sayd/purchases";
    let m;
    if ((m = url.pathname.match(new RegExp(`^${base}/subscriptionsv2/tokens/([^/:]+)$`)))) {
      const s = subs.get(decodeURIComponent(m[1]));
      if (!s) { res.statusCode = 404; return res.end("{}"); }
      return res.end(JSON.stringify(s));
    }
    if ((m = url.pathname.match(new RegExp(`^${base}/subscriptionsv2/tokens/([^/:]+):cancel$`)))) {
      cancels.push({ token: decodeURIComponent(m[1]), body: JSON.parse((await readBody(req)) || "{}") });
      return res.end("{}");
    }
    if ((m = url.pathname.match(new RegExp(`^${base}/subscriptionsv2/tokens/([^/:]+):revoke$`)))) {
      const token = decodeURIComponent(m[1]);
      revokes.push({ token, body: JSON.parse((await readBody(req)) || "{}") });
      const s = subs.get(token);
      if (s) s.subscriptionState = "SUBSCRIPTION_STATE_EXPIRED";
      return res.end("{}");
    }
    if ((m = url.pathname.match(new RegExp(`^${base}/subscriptionsv2/tokens/([^/:]+):defer$`)))) {
      const token = decodeURIComponent(m[1]);
      const body = JSON.parse((await readBody(req)) || "{}");
      const s = subs.get(token);
      if (!s || body.deferralContext?.etag !== s.etag) { res.statusCode = 400; return res.end("{}"); }
      const secs = parseInt(body.deferralContext.deferDuration, 10);
      const next = new Date(Date.parse(s.lineItems[0].expiryTime) + secs * 1000).toISOString();
      s.lineItems[0].expiryTime = next;
      s.etag = s.etag + "x";
      defers.push({ token, secs });
      return res.end(JSON.stringify({ itemExpiryTimeDetails: [{ productId: "sayd_pro", expiryTime: next }] }));
    }
    if (url.pathname === "/androidpublisher/v3/applications/com.yveskwameh.sayd/orders:batchGet") {
      const ids = url.searchParams.getAll("orderIds");
      orderLookups.push(ids);
      return res.end(JSON.stringify({ orders: ids.filter((id) => orders.has(id)).map((id) => orders.get(id)) }));
    }
    if ((m = url.pathname.match(/^\/androidpublisher\/v3\/applications\/com\.yveskwameh\.sayd\/orders\/([^/:]+):refund$/))) {
      refunds.push({ id: decodeURIComponent(m[1]), revoke: url.searchParams.get("revoke") });
      return res.end("");
    }
    if ((m = url.pathname.match(new RegExp(`^${base}/subscriptions/([^/]+)/tokens/([^/:]+):acknowledge$`)))) {
      acks.push({ kind: "sub", product: m[1], token: decodeURIComponent(m[2]) });
      return res.end("{}");
    }
    if ((m = url.pathname.match(new RegExp(`^${base}/products/([^/]+)/tokens/([^/:]+):acknowledge$`)))) {
      acks.push({ kind: "product", product: m[1], token: decodeURIComponent(m[2]) });
      return res.end("{}");
    }
    if ((m = url.pathname.match(new RegExp(`^${base}/products/([^/]+)/tokens/([^/:]+)$`)))) {
      const p = products.get(decodeURIComponent(m[2]));
      if (!p) { res.statusCode = 404; return res.end("{}"); }
      return res.end(JSON.stringify(p));
    }
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise((r) => google.listen(8797, "127.0.0.1", r));

  const signIn = async (who) => {
    const e = `play.${who}+${Date.now()}@example.com`;
    const s = await call("POST", "/v1/auth/email/start", { body: { email: e } });
    const v = await call("POST", "/v1/auth/email/verify", { body: { email: e, code: s.json?.devCode } });
    return { token: v.json?.token, id: v.json?.user?.id };
  };
  const a = await signIn("a");
  const b = await signIn("b");
  const sub = (account, state, { basePlan = "monthly", expires = 30 * 86400, autoRenew = true, ack = "ACKNOWLEDGEMENT_STATE_PENDING", linked } = {}) => ({
    subscriptionState: state, acknowledgementState: ack, linkedPurchaseToken: linked,
    externalAccountIdentifiers: { obfuscatedExternalAccountId: account },
    lineItems: [{ productId: "sayd_pro", expiryTime: iso(expires), autoRenewingPlan: { autoRenewEnabled: autoRenew }, offerDetails: { basePlanId: basePlan } }],
  });
  const buy = (t, token, productId = "sayd_pro") => call("POST", "/v1/billing/play", { token: t, body: { token, productId } });

  subs.set("tok-a1", sub(a.id, "SUBSCRIPTION_STATE_ACTIVE", { basePlan: "yearly" }));
  const r1 = await buy(a.token, "tok-a1");
  check("play: an active yearly subscription gives Pro, yearly", r1.status === 200 && r1.json?.result === "pro" && r1.json?.account?.plan?.plan === "pro" && r1.json?.account?.plan?.billing === "yearly" && !!r1.json?.account?.plan?.renewsAt, JSON.stringify(r1.json));
  check("play: the purchase is acknowledged once", acks.filter((x) => x.token === "tok-a1").length === 1, JSON.stringify(acks));
  const r1b = await buy(a.token, "tok-a1");
  check("play: sending the same purchase again is fine", r1b.status === 200 && r1b.json?.result === "pro");

  const stolen = await buy(b.token, "tok-a1");
  check("play: another account can't use the same purchase", stolen.status === 409 && stolen.json?.error === "other_account", JSON.stringify(stolen.json));
  subs.set("tok-a-for-b", sub(a.id, "SUBSCRIPTION_STATE_ACTIVE"));
  const wrongAcct = await buy(b.token, "tok-a-for-b");
  check("play: a purchase made for another account is refused", wrongAcct.status === 409);
  check("play: an unknown token is refused", (await buy(b.token, "tok-none")).status === 400);
  check("play: a product Sayd doesn't sell is refused", (await buy(b.token, "tok-new", "coins")).status === 400);

  const portal = await call("POST", "/v1/billing/portal", { token: a.token });
  check("play: Manage billing opens Google Play's subscriptions page", portal.status === 200 && String(portal.json?.url).startsWith("https://play.google.com/store/account/subscriptions"), JSON.stringify(portal.json));

  // Cancelled in Google Play: Pro until the paid time ends, then the 15-minute check ends it.
  subs.set("tok-a1", sub(a.id, "SUBSCRIPTION_STATE_CANCELED", { basePlan: "yearly", autoRenew: false, ack: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED" }));
  const r2 = await buy(a.token, "tok-a1");
  check("play: cancelled keeps Pro with an end date", r2.json?.result === "pro" && !!r2.json?.account?.plan?.endsAt && !r2.json?.account?.plan?.renewsAt, JSON.stringify(r2.json));
  const resume = await call("POST", "/v1/billing/resume", { token: a.token });
  check("play: Keep Pro points to Google Play", resume.status === 409 && resume.json?.error === "on_google_play");
  subs.set("tok-a1", sub(a.id, "SUBSCRIPTION_STATE_EXPIRED", { basePlan: "yearly", autoRenew: false, expires: -60, ack: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED" }));
  sql(`UPDATE play_purchases SET expires_at = ${Math.floor(Date.now() / 1000) - 60}, checked_at = 0 WHERE token = 'tok-a1'`);
  await fetch(`${BASE}/__scheduled?cron=*/15+*+*+*+*`);
  await new Promise((r) => setTimeout(r, 1500));
  const me = await call("GET", "/v1/me", { token: a.token });
  check("play: the 15-minute check ends Pro once Play says expired", me.json?.plan?.plan === "free", JSON.stringify(me.json?.plan));

  // Grace period keeps Pro; on hold ends it.
  subs.set("tok-b1", sub(b.id, "SUBSCRIPTION_STATE_IN_GRACE_PERIOD"));
  check("play: grace period keeps Pro", (await buy(b.token, "tok-b1")).json?.result === "pro");
  subs.set("tok-b1", sub(b.id, "SUBSCRIPTION_STATE_ON_HOLD", { expires: -60 }));
  check("play: account hold ends Pro", (await buy(b.token, "tok-b1")).json?.account?.plan?.plan === "free");

  // A plan change gives a new token that replaces the old one.
  subs.set("tok-b2", sub(b.id, "SUBSCRIPTION_STATE_ACTIVE", { basePlan: "yearly", linked: "tok-b1" }));
  const r3 = await buy(b.token, "tok-b2");
  check("play: a new token from a plan change gives Pro", r3.json?.account?.plan?.billing === "yearly" && r3.json?.account?.plan?.plan === "pro");
  check("play: the old token is marked replaced", sqlRows("SELECT state FROM play_purchases WHERE token = 'tok-b1'")[0]?.state === "REPLACED");

  // Pending payments don't give Pro yet.
  const c = await signIn("c");
  subs.set("tok-c1", sub(c.id, "SUBSCRIPTION_STATE_PENDING"));
  const pend = await buy(c.token, "tok-c1");
  check("play: a pending payment doesn't give Pro yet", pend.json?.result === "pending" && pend.json?.account?.plan?.plan === "free" && !acks.some((x) => x.token === "tok-c1"));

  // Founding member, bought once on Play.
  products.set("tok-f1", { purchaseState: 0, acknowledgementState: 0, orderId: "GPA.1234-5678", obfuscatedExternalAccountId: c.id, purchaseType: 0 });
  const f1 = await buy(c.token, "tok-f1", "sayd_founder");
  check("play: a Founding member purchase makes a founder with a seat", f1.json?.result === "founder" && f1.json?.account?.plan?.plan === "founder" && f1.json?.account?.plan?.founderSeat >= 1, JSON.stringify(f1.json));
  check("play: the founding purchase is acknowledged", acks.some((x) => x.kind === "product" && x.token === "tok-f1"));
  check("play: the founding order is kept as play:<order>", sqlRows(`SELECT founder_order_id FROM users WHERE id = '${c.id}'`)[0]?.founder_order_id === "play:GPA.1234-5678");

  // Deleting the account stops the Play subscription.
  const d = await signIn("d");
  subs.set("tok-d1", sub(d.id, "SUBSCRIPTION_STATE_ACTIVE"));
  await buy(d.token, "tok-d1");
  const del = await call("DELETE", "/v1/me", { token: d.token, body: {} });
  check("play: deleting the account cancels the Play subscription", del.status === 200 && cancels.some((x) => x.token === "tok-d1" && x.body?.cancellationContext?.cancellationType === "DEVELOPER_REQUESTED_STOP_PAYMENTS"), JSON.stringify(cancels));

  // The admin dashboard's Billing card and Orders table (storebilling.ts, 20 Nov 2026).
  {
    const e = await signIn("admin");
    const money = (u, n = 0) => ({ currencyCode: "NGN", units: String(u), nanos: n });
    subs.set("tok-e1", { ...sub(e.id, "SUBSCRIPTION_STATE_ACTIVE"), etag: "etag-1", lineItems: [{ ...sub(e.id, "SUBSCRIPTION_STATE_ACTIVE").lineItems[0], latestSuccessfulOrderId: "GPA.9000-1111..1" }] });
    await buy(e.token, "tok-e1");
    check("admin billing: the latest Play order is kept", sqlRows("SELECT order_id FROM play_purchases WHERE token = 'tok-e1'")[0]?.order_id === "GPA.9000-1111..1");
    const order = (id, state, extra = {}) => ({ orderId: id, state, createTime: new Date().toISOString(), buyerAddress: { buyerCountry: "NG" }, total: money(8970), tax: money(670), developerRevenueInBuyerCurrency: money(7055), lineItems: [{ productId: "sayd_pro", subscriptionDetails: { basePlanId: "monthly" } }], ...extra });
    orders.set("GPA.9000-1111", order("GPA.9000-1111", "PROCESSED"));
    orders.set("GPA.9000-1111..0", order("GPA.9000-1111..0", "PROCESSED"));
    orders.set("GPA.9000-1111..1", order("GPA.9000-1111..1", "REFUNDED", { orderHistory: { refundEvent: { refundDetails: { total: money(8970) } } } }));
    const ol = await call("GET", `/__dev/user-orders/${e.id}`);
    const list = ol.json?.orders ?? [];
    check("admin orders: every renewal is asked for (first, ..0 and ..1)", JSON.stringify(orderLookups.at(-1)) === JSON.stringify(["GPA.9000-1111", "GPA.9000-1111..0", "GPA.9000-1111..1"]), JSON.stringify(orderLookups.at(-1)));
    check("admin orders: three Play orders with price, tax and country", list.length === 3 && list.every((o) => o.store === "play" && o.currency === "NGN" && o.total === 8970 && o.tax === 670 && o.country === "NG"), JSON.stringify(list));
    check("admin orders: Google's fee is total minus tax minus what Sayd keeps", list.find((o) => o.id === "GPA.9000-1111")?.fee === 1245, JSON.stringify(list[0]));
    check("admin orders: a refunded order says refunded with the amount", list.find((o) => o.id === "GPA.9000-1111..1")?.status === "refunded" && list.find((o) => o.id === "GPA.9000-1111..1")?.refunded === 8970);
    check("admin orders: renewals are marked", list.filter((o) => o.renewal).length === 2);

    const act = (body) => call("POST", `/__dev/user-action/${e.id}`, { body });
    const ext = await act({ action: "billing_extend", days: 7 });
    check("admin billing: extra days move the Play renewal", ext.json?.ok === true && defers.some((x) => x.token === "tok-e1" && x.secs === 7 * 86400), JSON.stringify(ext.json));
    check("admin billing: a bad number of days is refused", !!(await act({ action: "billing_extend", days: 0 })).json?.error);
    const can = await act({ action: "billing_cancel" });
    check("admin billing: cancel stops renewal on Play", can.json?.ok === true && cancels.some((x) => x.token === "tok-e1"), JSON.stringify(can.json));
    subs.get("tok-e1").subscriptionState = "SUBSCRIPTION_STATE_ACTIVE";
    const ref = await act({ action: "billing_refund" });
    const meE = await call("GET", "/v1/me", { token: e.token });
    check("admin billing: refund revokes on Play with a full refund", ref.json?.ok === true && revokes.some((x) => x.token === "tok-e1" && x.body?.revocationContext?.fullRefund), JSON.stringify(ref.json));
    check("admin billing: refund ends Pro now", meE.json?.plan?.plan === "free", JSON.stringify(meE.json?.plan));
    check("admin billing: nothing to cancel once Free", !!(await act({ action: "billing_cancel" })).json?.error);

    // A founding place bought on Play is refunded through Play's Orders API and taken back.
    const f = await signIn("adminf");
    products.set("tok-f2", { purchaseState: 0, acknowledgementState: 1, orderId: "GPA.7777-0000", obfuscatedExternalAccountId: f.id, purchaseType: 0 });
    await buy(f.token, "tok-f2", "sayd_founder");
    const fr = await call("POST", `/__dev/user-action/${f.id}`, { body: { action: "billing_refund" } });
    const meF = await call("GET", "/v1/me", { token: f.token });
    check("admin billing: a Play founding place is refunded with revoke", fr.json?.ok === true && refunds.some((x) => x.id === "GPA.7777-0000" && x.revoke === "true"), JSON.stringify(fr.json));
    check("admin billing: the founding place is taken back", meF.json?.plan?.plan === "free");
  }
  google.close();
}

// App Store billing (appstore.ts). A stand-in for Apple's App Store Server API on port 8796 checks the ES256 token
// (made with the key from `node test/appstore-key.mjs`) and answers for a few transactions.
{
  const fs = await import("node:fs");
  const { createHash, createPublicKey, createVerify } = await import("node:crypto");
  const pub = createPublicKey(fs.readFileSync(new URL("./appstore-test-key.pem", import.meta.url), "utf8"));
  const txs = new Map();
  const statuses = new Map();
  const jws = (o) => `e30.${Buffer.from(JSON.stringify(o)).toString("base64url")}.sig`;
  const tokenOK = (auth) => {
    const [h, p, s] = String(auth ?? "").replace(/^Bearer /, "").split(".");
    if (!s) return false;
    const head = JSON.parse(Buffer.from(h, "base64url").toString());
    const body = JSON.parse(Buffer.from(p, "base64url").toString());
    const v = createVerify("SHA256");
    v.update(`${h}.${p}`);
    return v.verify({ key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")) && head.alg === "ES256" && head.kid === "ASCTEST123"
      && body.iss === "issuer-test" && body.aud === "appstoreconnect-v1" && body.bid === "com.yveskwameh.sayd";
  };
  const store = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (!tokenOK(req.headers.authorization)) { res.statusCode = 401; return res.end("{}"); }
    let m;
    if ((m = req.url.match(/^\/inApps\/v1\/transactions\/(\d+)$/))) {
      const t = txs.get(m[1]);
      if (!t) { res.statusCode = 404; return res.end("{}"); }
      return res.end(JSON.stringify({ signedTransactionInfo: jws(t) }));
    }
    if ((m = req.url.match(/^\/inApps\/v1\/subscriptions\/(\d+)$/))) {
      const st = statuses.get(m[1]);
      if (!st) { res.statusCode = 404; return res.end("{}"); }
      return res.end(JSON.stringify({ data: [{ lastTransactions: [{ originalTransactionId: m[1], status: st.status, signedTransactionInfo: jws(st.tx), signedRenewalInfo: jws({ autoRenewStatus: st.autoRenew ? 1 : 0 }) }] }] }));
    }
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise((r) => store.listen(8796, "127.0.0.1", r));

  const uuidFor = (id) => {
    const h = createHash("sha256").update("sayd-account:" + id).digest("hex").slice(0, 32);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  const signIn = async (who) => {
    const e = `appstore.${who}+${Date.now()}@example.com`;
    const s = await call("POST", "/v1/auth/email/start", { body: { email: e } });
    const v = await call("POST", "/v1/auth/email/verify", { body: { email: e, code: s.json?.devCode } });
    return { token: v.json?.token, id: v.json?.user?.id };
  };
  const later = (days) => Date.now() + days * 86400000;
  const buy = (t, transactionId) => call("POST", "/v1/billing/appstore", { token: t, body: { transactionId } });

  const a = await signIn("a");
  txs.set("1001", { transactionId: "1001", originalTransactionId: "5001", productId: "sayd_pro_yearly", bundleId: "com.yveskwameh.sayd", appAccountToken: uuidFor(a.id), expiresDate: later(365), environment: "Sandbox" });
  statuses.set("5001", { status: 1, autoRenew: true, tx: txs.get("1001") });
  const r1 = await buy(a.token, "1001");
  check("appstore: an active yearly subscription gives Pro, yearly", r1.status === 200 && r1.json?.result === "pro" && r1.json?.account?.plan?.billing === "yearly" && !!r1.json?.account?.plan?.renewsAt, JSON.stringify(r1.json));
  check("appstore: the account's subscription is appstore:<original id>", sqlRows(`SELECT subscription_id FROM users WHERE id = '${a.id}'`)[0]?.subscription_id === "appstore:5001");
  check("appstore: sending it again is fine", (await buy(a.token, "1001")).json?.result === "pro");
  check("appstore: a sandbox purchase is marked as a test", sqlRows("SELECT is_test FROM appstore_purchases WHERE original_id = '5001'")[0]?.is_test === 1);

  const b = await signIn("b");
  check("appstore: another account can't use the same purchase", (await buy(b.token, "1001")).status === 409);
  txs.set("1002", { transactionId: "1002", originalTransactionId: "5002", productId: "sayd_pro_monthly", bundleId: "com.yveskwameh.sayd", appAccountToken: uuidFor(a.id), expiresDate: later(30) });
  check("appstore: a purchase made for another account is refused", (await buy(b.token, "1002")).status === 409);
  check("appstore: an unknown transaction is refused", (await buy(b.token, "9999")).status === 400);
  check("appstore: a transaction id that isn't a number is refused", (await buy(b.token, "abc")).status === 400);
  txs.set("1003", { transactionId: "1003", originalTransactionId: "5003", productId: "coins", bundleId: "com.yveskwameh.sayd", appAccountToken: uuidFor(b.id) });
  check("appstore: a product Sayd doesn't sell is refused", (await buy(b.token, "1003")).status === 400);
  txs.set("1004", { transactionId: "1004", originalTransactionId: "5004", productId: "sayd_pro_monthly", bundleId: "com.other.app", appAccountToken: uuidFor(b.id) });
  check("appstore: another app's purchase is refused", (await buy(b.token, "1004")).status === 400);

  // Renewal turned off: Pro stays until the paid time ends.
  txs.set("1005", { transactionId: "1005", originalTransactionId: "5005", productId: "sayd_pro_monthly", bundleId: "com.yveskwameh.sayd", appAccountToken: uuidFor(b.id), expiresDate: later(20) });
  statuses.set("5005", { status: 1, autoRenew: false, tx: txs.get("1005") });
  const r5 = await buy(b.token, "1005");
  check("appstore: renewal off keeps Pro with an end date", r5.json?.result === "pro" && r5.json?.account?.plan?.billing === "monthly" && !!r5.json?.account?.plan?.endsAt && !r5.json?.account?.plan?.renewsAt, JSON.stringify(r5.json?.account?.plan));
  const portal = await call("POST", "/v1/billing/portal", { token: b.token });
  check("appstore: Manage billing opens the App Store's subscriptions page", portal.json?.url === "https://apps.apple.com/account/subscriptions", JSON.stringify(portal.json));
  const resume = await call("POST", "/v1/billing/resume", { token: b.token });
  check("appstore: Keep Pro points to the App Store", resume.status === 409 && resume.json?.error === "on_app_store", JSON.stringify(resume.json));

  // Refunded (revoked) ends Pro.
  statuses.set("5005", { status: 5, autoRenew: false, tx: { ...txs.get("1005"), revocationDate: Date.now() } });
  const r6 = await buy(b.token, "1005");
  check("appstore: a refunded subscription ends Pro", r6.json?.result === "free" && r6.json?.account?.plan?.plan === "free", JSON.stringify(r6.json));

  // Founding member, bought once.
  const c = await signIn("c");
  txs.set("1006", { transactionId: "1006", originalTransactionId: "5006", productId: "sayd_founder", bundleId: "com.yveskwameh.sayd", appAccountToken: uuidFor(c.id) });
  const f = await buy(c.token, "1006");
  check("appstore: a Founding member purchase makes a founder with a seat", f.json?.result === "founder" && f.json?.account?.plan?.plan === "founder" && f.json?.account?.plan?.founderSeat >= 1, JSON.stringify(f.json));
  check("appstore: the founding order is kept as appstore:<id>", sqlRows(`SELECT founder_order_id FROM users WHERE id = '${c.id}'`)[0]?.founder_order_id === "appstore:5006");
  txs.set("1006", { ...txs.get("1006"), revocationDate: Date.now() });
  check("appstore: a refunded Founding member purchase ends it", (await buy(c.token, "1006")).json?.account?.plan?.plan === "free");
  store.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
