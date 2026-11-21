// Sign in with Apple, for the Mac and Windows apps (10 Nov 2026).
//
// Apple doesn't allow its built-in Sign in with Apple in apps signed with Developer ID (outside the Mac App
// Store), so both apps use Apple's web sign-in, like Google:
//   1. The app makes a secret verifier, sends only its SHA-256 (the challenge) to POST /v1/auth/apple/start,
//      and opens the address it gets back in the person's browser.
//   2. The person signs in on appleid.apple.com. Apple posts the result to POST /v1/auth/apple/callback
//      (form_post): a signed id_token, a one-time code and, the very first time only, their name.
//   3. We check Apple's signature, our Services ID, the expiry and the nonce, find or make the account, and
//      answer with a page that opens sayd://apple?state=...&code=... (a one-time hand-back code).
//   4. The app sends that code with its verifier to POST /v1/auth/apple/finish and gets its session.
//      Only the app that started the sign-in knows the verifier, so a copied link is useless to anyone else.
//
// Same email = same account: Apple verifies the email, so an Apple sign-in with the email of an existing
// Google or email-code account opens that account. "Hide my email" gives a relay address, so a new account.

import type { Env, User } from "./env";
import { AuthError, createSession, findOrCreateUser, nameFromEmail } from "./auth";
import { base64url, fromBase64url, hmac, now, randomToken, safeEqual } from "./util";

const APPLE = "https://appleid.apple.com";
const LOGIN_MINUTES = 10;

type JWK = JsonWebKey & { kid: string };
let appleKeys: { keys: JWK[]; fetchedAt: number } | null = null;

function servicesId(env: Env): string {
  if (!env.APPLE_SERVICES_ID) throw new AuthError(503, "apple_not_set_up", "Sign in with Apple isn't set up yet. Use Google or email for now.");
  return env.APPLE_SERVICES_ID;
}

function callbackUrl(env: Env): string {
  return `${env.PUBLIC_URL || "https://api.getsayd.xyz"}/v1/auth/apple/callback`;
}

async function sha256b64(text: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

// MARK: 1. Start

/** Returns the address of Apple's sign-in page for this attempt. `challenge` is base64url SHA-256 of the app's verifier. */
export async function appleStart(env: Env, challenge: string): Promise<{ url: string; state: string }> {
  const clientId = servicesId(env);
  if (!/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw new AuthError(400, "bad_request", "Sign in with Apple didn't start. Try again.");
  const t = now();
  const state = randomToken(18);
  const nonce = randomToken(18);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM apple_logins WHERE expires_at < ?").bind(t),
    env.DB.prepare("INSERT INTO apple_logins (state, challenge, nonce, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").bind(
      state, challenge, nonce, t, t + LOGIN_MINUTES * 60
    ),
  ]);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl(env),
    response_type: "code id_token",
    response_mode: "form_post",
    scope: "name email",
    state,
    nonce,
  });
  return { url: `${env.APPLE_AUTH_URL || APPLE}/auth/authorize?${params}`, state };
}

// MARK: 2 and 3. Apple's answer

export type AppleForm = { state?: string; id_token?: string; code?: string; user?: string; error?: string };
export type CallbackResult = { ok: true; link: string } | { ok: false; reason: "cancelled" | "expired" | "failed" };

/** Handles Apple's form post. Never throws: the browser always gets a page. */
export async function appleCallback(env: Env, form: AppleForm, waitUntil: (p: Promise<unknown>) => void): Promise<CallbackResult> {
  const state = String(form.state ?? "");
  const row = state
    ? await env.DB.prepare("SELECT * FROM apple_logins WHERE state = ?").bind(state).first<{ nonce: string; expires_at: number; handoff_hash: string | null }>()
    : null;
  if (form.error) {
    if (row) await env.DB.prepare("DELETE FROM apple_logins WHERE state = ?").bind(state).run();
    return { ok: false, reason: form.error === "user_cancelled_authorize" ? "cancelled" : "failed" };
  }
  if (!row || row.expires_at < now() || row.handoff_hash) return { ok: false, reason: "expired" };

  let claims: AppleClaims;
  try {
    claims = await verifyAppleToken(env, String(form.id_token ?? ""), [servicesId(env)]);
  } catch (e) {
    console.log(JSON.stringify({ event: "apple_token_refused", why: String((e as Error).message ?? e) }));
    return { ok: false, reason: "failed" };
  }
  if (!claims.nonce || claims.nonce !== row.nonce) {
    console.log(JSON.stringify({ event: "apple_token_refused", why: "nonce" }));
    return { ok: false, reason: "failed" };
  }

  // Apple sends the name only the very first time someone signs in to Sayd with Apple.
  let name = "";
  try {
    const u = JSON.parse(String(form.user ?? "{}")) as { name?: { firstName?: string; lastName?: string } };
    name = [u.name?.firstName, u.name?.lastName].map((x) => (x ?? "").trim()).filter(Boolean).join(" ").slice(0, 80);
  } catch {}

  let user: User;
  try {
    user = await findOrCreateAppleUser(env, claims, name);
  } catch (e) {
    console.log(JSON.stringify({ event: "apple_user_failed", why: String((e as Error).message ?? e) }));
    return { ok: false, reason: "failed" };
  }

  const handoff = randomToken(24);
  await env.DB.prepare("UPDATE apple_logins SET handoff_hash = ?, user_id = ? WHERE state = ?")
    .bind(await hmac(env.AUTH_SECRET, "apple-handoff:" + handoff), user.id, state)
    .run();

  // Keep Apple's refresh token (encrypted) so deleting the account can tell Apple. Best effort, off the hot path.
  if (form.code && env.APPLE_PRIVATE_KEY && env.APPLE_KEY_ID && env.APPLE_TEAM_ID) waitUntil(saveRefreshToken(env, user.id, String(form.code)));

  return { ok: true, link: `sayd://apple?state=${encodeURIComponent(state)}&code=${encodeURIComponent(handoff)}` };
}

async function findOrCreateAppleUser(env: Env, claims: AppleClaims, name: string): Promise<User> {
  const sub = claims.sub!;
  const bySub = await env.DB.prepare("SELECT * FROM users WHERE apple_sub = ?").bind(sub).first<User>();
  const email = (claims.email ?? "").toLowerCase();
  const verified = claims.email_verified === true || claims.email_verified === "true";
  if (bySub) {
    if (name && (!bySub.name || bySub.name === nameFromEmail(bySub.email))) {
      await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, bySub.id).run();
      bySub.name = name;
    }
    return bySub;
  }
  if (!email || !verified) throw new Error("no verified email from Apple");
  const user = await findOrCreateUser(env, email, name || nameFromEmail(email), "apple");
  await env.DB.prepare("UPDATE users SET apple_sub = ? WHERE id = ?").bind(sub, user.id).run();
  return user;
}

// MARK: The iPhone app's built-in Sign in with Apple (20 Nov 2026)

/**
 * The iPhone app uses Apple's own Sign in with Apple sheet, which App Review expects on iOS. The app sends the
 * identity token Apple gave it (audience: the app's bundle id, APPLE_APP_ID) and, the first time only, the name.
 * Same account rules as the web flow. No refresh token is kept for these, so deleting the account doesn't revoke
 * the Apple link; the person can remove Sayd in their Apple Account's settings.
 */
export async function appleNative(env: Env, identityToken: string, name: string): Promise<{ token: string; user: User }> {
  const bad = new AuthError(401, "bad_apple_token", "Sign in with Apple didn't work. Try again, or use your email.");
  if (!env.APPLE_APP_ID) throw new AuthError(503, "apple_not_set_up", "Sign in with Apple isn't set up yet. Use Google or email for now.");
  if (!identityToken || identityToken.length > 5000) throw bad;
  let claims: AppleClaims;
  try {
    claims = await verifyAppleToken(env, identityToken, [env.APPLE_APP_ID]);
  } catch (e) {
    console.log(JSON.stringify({ event: "apple_token_refused", why: String((e as Error).message ?? e), from: "ios" }));
    throw bad;
  }
  const user = await findOrCreateAppleUser(env, claims, name.trim().slice(0, 80)).catch(() => {
    throw bad;
  });
  return { token: await createSession(env, user.id), user };
}

// MARK: 4. Finish

export async function appleFinish(env: Env, state: string, code: string, verifier: string): Promise<{ token: string; user: User }> {
  const bad = new AuthError(401, "bad_apple_code", "Sign in with Apple didn't finish. Try again.");
  if (!state || !code || verifier.length < 43) throw bad;
  const row = await env.DB.prepare("SELECT * FROM apple_logins WHERE state = ?")
    .bind(state)
    .first<{ challenge: string; handoff_hash: string | null; user_id: string | null; expires_at: number }>();
  if (!row || !row.handoff_hash || !row.user_id || row.expires_at < now()) throw bad;
  const codeOK = safeEqual(await hmac(env.AUTH_SECRET, "apple-handoff:" + code), row.handoff_hash);
  const verifierOK = safeEqual(await sha256b64(verifier), row.challenge);
  if (!codeOK || !verifierOK) throw bad;
  // One use only.
  await env.DB.prepare("DELETE FROM apple_logins WHERE state = ?").bind(state).run();
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(row.user_id).first<User>();
  if (!user) throw bad;
  return { token: await createSession(env, user.id), user };
}

// MARK: Apple's signed tokens

type AppleClaims = {
  iss: string;
  aud: string;
  exp: number;
  sub?: string;
  nonce?: string;
  email?: string;
  email_verified?: boolean | string;
  is_private_email?: boolean | string;
  events?: string;
};

async function appleKey(env: Env, kid: string): Promise<JWK | undefined> {
  const fresh = appleKeys && Date.now() - appleKeys.fetchedAt < 3_600_000;
  if (!fresh || !appleKeys!.keys.some((k) => k.kid === kid)) {
    const res = await fetch(env.APPLE_KEYS_URL || `${APPLE}/auth/keys`);
    if (!res.ok) throw new Error("apple keys " + res.status);
    appleKeys = { keys: ((await res.json()) as { keys: JWK[] }).keys, fetchedAt: Date.now() };
  }
  return appleKeys!.keys.find((k) => k.kid === kid);
}

/** Checks Apple's RS256 signature, issuer, audience and expiry. Throws if anything is off. */
async function verifyAppleToken(env: Env, jwt: string, audiences: string[], { needSub = true } = {}): Promise<AppleClaims> {
  const parts = jwt.split(".");
  if (parts.length !== 3) throw new Error("shape");
  const [h, p, s] = parts as [string, string, string];
  const header = JSON.parse(new TextDecoder().decode(fromBase64url(h))) as { alg: string; kid: string };
  const claims = JSON.parse(new TextDecoder().decode(fromBase64url(p))) as AppleClaims;
  if (header.alg !== "RS256") throw new Error("alg");
  const jwk = await appleKey(env, header.kid);
  if (!jwk) throw new Error("kid");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromBase64url(s), new TextEncoder().encode(`${h}.${p}`));
  if (!valid) throw new Error("signature");
  if (claims.iss !== APPLE) throw new Error("issuer");
  if (!audiences.includes(claims.aud)) throw new Error("audience");
  if (!claims.exp || claims.exp < now()) throw new Error("expired");
  // Sign-in tokens name the person in "sub"; notifications name them inside "events" instead.
  if (needSub && !claims.sub) throw new Error("sub");
  return claims;
}

// MARK: Apple's notifications (email forwarding changed, Sayd removed, Apple Account deleted)

/**
 * Apple posts { payload: <signed JWT> } to /v1/auth/apple/notifications. When someone removes Sayd from their
 * Apple Account (consent-revoked) or deletes their Apple Account (account-delete), they're signed out of Sayd
 * and the Apple link is removed. Their Sayd account stays (it may also use Google or an email code); an account
 * made with Apple can still be reached by an email code to its address, or deleted in the app.
 */
export async function appleNotification(env: Env, body: unknown): Promise<void> {
  const payload = (body as { payload?: string } | null)?.payload ?? "";
  const audiences = [env.APPLE_APP_ID, env.APPLE_SERVICES_ID].filter(Boolean) as string[];
  const claims = await verifyAppleToken(env, payload, audiences, { needSub: false }).catch(() => {
    throw new AuthError(400, "bad_notification", "Not a valid Apple notification.");
  });
  let event: { type?: string; sub?: string } = {};
  try {
    event = JSON.parse(claims.events ?? "{}");
  } catch {}
  console.log(JSON.stringify({ event: "apple_notification", type: event.type }));
  if (!event.sub || (event.type !== "consent-revoked" && event.type !== "account-delete")) return;
  const user = await env.DB.prepare("SELECT id FROM users WHERE apple_sub = ?").bind(event.sub).first<{ id: string }>();
  if (!user) return;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
    env.DB.prepare("UPDATE users SET apple_sub = NULL, apple_refresh = NULL WHERE id = ?").bind(user.id),
  ]);
}

// MARK: Telling Apple when an account is deleted

/** The short-lived client secret Apple asks for: an ES256 JWT signed with Sayd's Sign in with Apple key. */
async function clientSecret(env: Env): Promise<string> {
  const pem = (env.APPLE_PRIVATE_KEY ?? "").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const t = now();
  const enc = (o: object) => base64url(new TextEncoder().encode(JSON.stringify(o)));
  const signing = `${enc({ alg: "ES256", kid: env.APPLE_KEY_ID })}.${enc({ iss: env.APPLE_TEAM_ID, iat: t, exp: t + 300, aud: APPLE, sub: servicesId(env) })}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(signing)));
  return `${signing}.${base64url(sig)}`;
}

async function refreshKey(env: Env): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("apple-refresh:" + env.AUTH_SECRET));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function saveRefreshToken(env: Env, userId: string, code: string): Promise<void> {
  try {
    const res = await fetch(`${env.APPLE_AUTH_URL || APPLE}/auth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: servicesId(env), client_secret: await clientSecret(env), code, grant_type: "authorization_code", redirect_uri: callbackUrl(env) }),
    });
    const reply = (await res.json().catch(() => ({}))) as { refresh_token?: string };
    if (!res.ok || !reply.refresh_token) {
      console.log(JSON.stringify({ event: "apple_token_swap_failed", status: res.status }));
      return;
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await refreshKey(env), new TextEncoder().encode(reply.refresh_token)));
    await env.DB.prepare("UPDATE users SET apple_refresh = ? WHERE id = ?").bind(`${base64url(iv)}.${base64url(sealed)}`, userId).run();
  } catch (e) {
    console.log(JSON.stringify({ event: "apple_token_swap_failed", why: String((e as Error).message ?? e) }));
  }
}

/** Called when a Sayd account is deleted: Apple removes Sayd from the person's Apple Account. Never throws. */
export async function revokeApple(env: Env, user: User & { apple_refresh?: string | null }): Promise<void> {
  if (!user.apple_refresh || !env.APPLE_PRIVATE_KEY || !env.APPLE_KEY_ID || !env.APPLE_TEAM_ID || !env.APPLE_SERVICES_ID) return;
  try {
    const [iv, sealed] = user.apple_refresh.split(".") as [string, string];
    const token = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64url(iv) }, await refreshKey(env), fromBase64url(sealed)));
    const res = await fetch(`${env.APPLE_AUTH_URL || APPLE}/auth/revoke`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: env.APPLE_SERVICES_ID, client_secret: await clientSecret(env), token, token_type_hint: "refresh_token" }),
    });
    console.log(JSON.stringify({ event: "apple_revoke", status: res.status }));
  } catch (e) {
    console.log(JSON.stringify({ event: "apple_revoke_failed", why: String((e as Error).message ?? e) }));
  }
}
