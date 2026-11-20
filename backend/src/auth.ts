// Sign-in: a 6-digit email code, Google or Apple (src/apple.ts), then a long-lived session token.

import { touchPlatform } from "./platforms";
import type { Context, Next } from "hono";
import type { Env, User, Variables } from "./env";
import { signInEmail } from "./emails";
import { clientValue } from "./stats";
import { fromBase64url, hmac, looksLikeEmail, now, randomId, randomToken, safeEqual, sixDigitCode } from "./util";
import { addToday, countToday } from "./rate";

type C = Context<{ Bindings: Env; Variables: Variables }>;

const SESSION_DAYS = 180;
const CODE_MINUTES = 10;
const CODE_RESEND_SECONDS = 45;
const CODE_MAX_ATTEMPTS = 5;
// A day's limits per email address (security plan item 15, 11 Nov 2026): asking for a new code resets the 5 tries,
// so without a daily cap a code could be guessed slowly, and anyone's inbox could be flooded with codes.
const CODES_PER_DAY = 10;
const FAILED_TRIES_PER_DAY = 20;
const emailKey = (env: Env, email: string) => hmac(env.AUTH_SECRET, "limit-email:" + email);

export class AuthError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 429 | 500 | 502 | 503, public code: string, message: string) {
    super(message);
  }
}

// MARK: Sessions

export async function createSession(env: Env, userId: string): Promise<string> {
  const token = randomToken(32);
  const t = now();
  const tokenHash = await hmac(env.AUTH_SECRET, "session:" + token);
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, created_at, last_used_at, expires_at) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(tokenHash, userId, t, t, t + SESSION_DAYS * 86_400)
    .run();
  // One computer per account (Yves, 11 Nov 2026): signing in ends the account's other sign-ins. They are kept,
  // marked, until that computer next asks, so it can be told why it was signed out. Sayd's admins are left alone,
  // because they test on several computers.
  const owner = await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(userId).first<{ email: string }>();
  if (!owner || !isAdminEmail(env, owner.email)) {
    await env.DB.prepare("UPDATE sessions SET replaced_at = ? WHERE user_id = ? AND token_hash <> ? AND replaced_at IS NULL")
      .bind(t, userId, tokenHash)
      .run();
  }
  return token;
}

/** True for the accounts listed in ADMIN_EMAILS (wrangler.toml). */
export function isAdminEmail(env: Env, email: string): boolean {
  const admins = (env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return admins.includes(email.toLowerCase());
}

const otherComputerReply = {
  error: "signed_out",
  reason: "other_computer",
  message: "Your Sayd account was signed in on another computer, so this one was signed out. An account works on one computer at a time.",
};

/** Middleware: needs `Authorization: Bearer <session token>`. Puts the user on the context. */
export async function requireUser(c: C, next: Next) {
  const header = c.req.header("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return c.json({ error: "signed_out", message: "Sign in to Sayd again." }, 401);

  const tokenHash = await hmac(c.env.AUTH_SECRET, "session:" + token);
  const row = await c.env.DB.prepare(
    `SELECT u.*, s.expires_at AS session_expires, s.last_used_at AS session_used, s.app_version AS session_version, s.device AS session_device, s.replaced_at AS session_replaced
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
  )
    .bind(tokenHash)
    .first<User & { session_expires: number; session_used: number; session_version: string | null; session_device: string | null; session_replaced: number | null }>();

  const t = now();
  // The account has since been signed in on another computer: this sign-in is over, and the app is told why.
  if (row?.session_replaced) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return c.json(otherComputerReply, 401);
  }
  if (!row || row.session_expires < t) {
    return c.json({ error: "signed_out", message: "Sign in to Sayd again." }, 401);
  }
  // Keep active sessions alive, but only write once an hour.
  if (t - row.session_used > 3600) {
    await c.env.DB.prepare("UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE token_hash = ?")
      .bind(t, t + SESSION_DAYS * 86_400, tokenHash)
      .run();
  }
  // Which Sayd version and which Mac this sign-in uses (for the admin dashboard). Written only when it changes.
  const version = clientValue(c.req.header("X-Sayd-Version"));
  const device = clientValue(c.req.header("X-Sayd-Device"));
  const changed = (version && version !== row.session_version) || (device && device !== row.session_device);
  // Where this person uses Sayd and how they signed up (platforms.ts): hourly, with the session's own write.
  if (changed || t - row.session_used > 3600) {
    const touch = touchPlatform(c.env, row as User, version ?? row.session_version, device ?? row.session_device, t).catch(() => {});
    try {
      c.executionCtx.waitUntil(touch);
    } catch {
      await touch;
    }
  }
  if (changed) {
    const write = c.env.DB.prepare("UPDATE sessions SET app_version = coalesce(?, app_version), device = coalesce(?, device) WHERE token_hash = ?")
      .bind(version, device, tokenHash)
      .run()
      .catch(() => {});
    try {
      c.executionCtx.waitUntil(write);
    } catch {
      await write;
    }
  }
  const { session_expires: _a, session_used: _b, session_version: _c, session_device: _d, session_replaced: _e, ...user } = row;
  c.set("user", user as User);
  c.set("tokenHash", tokenHash);
  await next();
}

export async function signOut(env: Env, tokenHash: string) {
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
}

// MARK: Users

export async function findOrCreateUser(env: Env, email: string, name: string, method: User["method"]): Promise<User> {
  const existing = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<User>();
  if (existing) {
    // Google and Apple know the person's real name. Use it when all we had was a guess from the email address.
    if ((method === "google" || method === "apple") && name && (!existing.name || existing.name === nameFromEmail(email))) {
      await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, existing.id).run();
      existing.name = name;
    }
    return existing;
  }
  const user: User = {
    id: randomId(),
    email,
    name,
    method,
    plan: "free",
    billing: null,
    renews_at: null,
    created_at: now(),
  };
  await env.DB.prepare("INSERT INTO users (id, email, name, method, plan, created_at) VALUES (?, ?, ?, ?, 'free', ?)")
    .bind(user.id, user.email, user.name, user.method, user.created_at)
    .run();
  return user;
}

/** True when we only have a name guessed from the email address, so the app should ask for the real one. */
export function needsName(user: User): boolean {
  return !user.name.trim() || user.name === nameFromEmail(user.email);
}

/** Sets the name the person typed in the app. */
export async function setName(env: Env, user: User, raw: string): Promise<User> {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name || name.length > 80) throw new AuthError(400, "bad_name", "Enter a name up to 80 characters.");
  await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, user.id).run();
  return { ...user, name };
}

/** "yves.kwameh@x.com" becomes "Yves Kwameh" until we know better. */
export function nameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "").split("+")[0] ?? "";
  return local
    .split(/[._-]+/)
    .filter((part) => part && !/^\d+$/.test(part))
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(" ");
}

// MARK: Email codes

/** The fixed code for the store review account, or undefined for everyone else. */
function reviewCode(env: Env, email: string): string | undefined {
  const reviewEmail = (env.REVIEW_EMAIL ?? "").trim().toLowerCase();
  const code = (env.REVIEW_CODE ?? "").replace(/\D/g, "");
  return reviewEmail && email === reviewEmail && code.length === 6 ? code : undefined;
}

export async function sendEmailCode(env: Env, rawEmail: string): Promise<{ devCode?: string }> {
  const email = rawEmail.trim().toLowerCase();
  if (!looksLikeEmail(email)) throw new AuthError(400, "bad_email", "That doesn't look like an email address.");

  const t = now();
  const pending = await env.DB.prepare("SELECT sent_at FROM email_codes WHERE email = ?").bind(email).first<{ sent_at: number }>();
  if (pending && t - pending.sent_at < CODE_RESEND_SECONDS) {
    throw new AuthError(429, "too_soon", "A code was just sent. Wait a few seconds before asking for another.");
  }
  // Google Play's reviewers (18 Nov 2026): one account whose code never changes and is never emailed, because
  // reviewers can't read an inbox. Only when both REVIEW_EMAIL and the REVIEW_CODE secret are set.
  const review = reviewCode(env, email);
  if (!review && (await addToday(env, "code:" + (await emailKey(env, email)))) > CODES_PER_DAY) {
    throw new AuthError(429, "too_many_codes", "Too many codes were sent to this address today. Try again tomorrow, or sign in with Google or Apple.");
  }

  const code = review ?? sixDigitCode();
  await env.DB.prepare(
    `INSERT INTO email_codes (email, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, 0, ?)
     ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at`
  )
    .bind(email, await hmac(env.AUTH_SECRET, `code:${email}:${code}`), t + CODE_MINUTES * 60, t)
    .run();

  if (review) return {};

  // Local testing without an email service: hand the code back instead of sending it.
  // Never in production: it only applies while no email service is set up.
  if (env.DEV_RETURN_CODES === "1" && !env.RESEND_API_KEY) return { devCode: code };

  if (!env.RESEND_API_KEY) throw new AuthError(500, "email_not_set_up", "Sign-in emails aren't set up yet.");
  const mail = signInEmail(env, code, CODE_MINUTES);
  const failed = new AuthError(502, "email_failed", "Couldn't send the email. Try again in a moment.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [email],
      ...(env.REPLY_TO ? { reply_to: env.REPLY_TO } : {}),
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    }),
  }).catch(() => {
    throw failed;
  });
  if (!res.ok) {
    console.log(JSON.stringify({ event: "email_failed", status: res.status }));
    throw failed;
  }
  return {};
}

export async function verifyEmailCode(env: Env, rawEmail: string, rawCode: string): Promise<{ token: string; user: User }> {
  const email = rawEmail.trim().toLowerCase();
  const code = rawCode.replace(/\D/g, "");
  const row = await env.DB.prepare("SELECT * FROM email_codes WHERE email = ?")
    .bind(email)
    .first<{ code_hash: string; expires_at: number; attempts: number }>();
  const t = now();
  if (!row || row.expires_at < t) throw new AuthError(400, "code_expired", "That code has expired. Ask for a new one.");
  if (row.attempts >= CODE_MAX_ATTEMPTS) throw new AuthError(429, "too_many_tries", "Too many tries. Ask for a new code.");
  const triesKey = "tries:" + (await emailKey(env, email));
  if ((await countToday(env, triesKey)) >= FAILED_TRIES_PER_DAY) {
    throw new AuthError(429, "too_many_tries", "Too many wrong codes today. Try again tomorrow, or sign in with Google or Apple.");
  }

  const expected = await hmac(env.AUTH_SECRET, `code:${email}:${code}`);
  if (code.length !== 6 || !safeEqual(expected, row.code_hash)) {
    await env.DB.prepare("UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?").bind(email).run();
    await addToday(env, triesKey);
    throw new AuthError(400, "bad_code", "That code didn't work. Check it and try again.");
  }

  await env.DB.prepare("DELETE FROM email_codes WHERE email = ?").bind(email).run();
  const user = await findOrCreateUser(env, email, nameFromEmail(email), "email");
  return { token: await createSession(env, user.id), user };
}

// MARK: Google

type JWK = JsonWebKey & { kid: string };
let googleKeys: { keys: JWK[]; fetchedAt: number } | null = null;

async function googleKey(env: Env, kid: string): Promise<JWK | undefined> {
  const fresh = googleKeys && Date.now() - googleKeys.fetchedAt < 3_600_000;
  if (!fresh || !googleKeys!.keys.some((k) => k.kid === kid)) {
    const unavailable = new AuthError(502, "google_unavailable", "Couldn't reach Google. Try again in a moment.");
    const res = await fetch(env.GOOGLE_CERTS_URL || "https://www.googleapis.com/oauth2/v3/certs").catch(() => {
      throw unavailable;
    });
    if (!res.ok) throw unavailable;
    googleKeys = { keys: ((await res.json()) as { keys: JWK[] }).keys, fetchedAt: Date.now() };
  }
  return googleKeys!.keys.find((k) => k.kid === kid);
}

/**
 * The Mac app signs in with Google itself (PKCE, no secret) and sends us the ID token.
 * We check Google's signature, the audience and the expiry before trusting the email in it.
 */
export async function signInWithGoogle(env: Env, idToken: string): Promise<{ token: string; user: User }> {
  const bad = () => new AuthError(401, "bad_google_token", "Google sign-in didn't work. Try again.");
  const parts = idToken.split(".");
  if (parts.length !== 3) throw bad();
  const [h, p, s] = parts as [string, string, string];

  let header: { alg: string; kid: string };
  let claims: { iss: string; aud: string; exp: number; email?: string; email_verified?: boolean | string; name?: string };
  try {
    header = JSON.parse(new TextDecoder().decode(fromBase64url(h)));
    claims = JSON.parse(new TextDecoder().decode(fromBase64url(p)));
  } catch {
    throw bad();
  }
  if (header.alg !== "RS256") throw bad();

  const jwk = await googleKey(env, header.kid);
  if (!jwk) throw bad();
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromBase64url(s), new TextEncoder().encode(`${h}.${p}`));
  if (!valid) throw bad();

  const allowed = env.GOOGLE_CLIENT_IDS.split(",").map((x) => x.trim()).filter(Boolean);
  const issuerOK = claims.iss === "accounts.google.com" || claims.iss === "https://accounts.google.com";
  const verified = claims.email_verified === true || claims.email_verified === "true";
  if (!issuerOK || !allowed.includes(claims.aud) || claims.exp < now() || !claims.email || !verified) throw bad();

  const email = claims.email.toLowerCase();
  const user = await findOrCreateUser(env, email, (claims.name ?? "").trim() || nameFromEmail(email), "google");
  return { token: await createSession(env, user.id), user };
}

/**
 * The Windows app signs in with Google in the default browser (PKCE, loopback address http://127.0.0.1:<port>/).
 * Google's Desktop app clients need the client secret to swap the code, so the swap happens here, where the secret
 * stays a Worker secret and never ships in the app. The ID token Google returns is then checked as above.
 */
export async function signInWithGoogleCode(
  env: Env,
  code: string,
  verifier: string,
  redirectUri: string
): Promise<{ token: string; user: User }> {
  const bad = new AuthError(401, "bad_google_code", "Google sign-in didn't work. Try again.");
  if (!env.GOOGLE_DESKTOP_CLIENT_ID || !env.GOOGLE_DESKTOP_SECRET) {
    throw new AuthError(503, "google_not_set_up", "Google sign-in on Windows isn't set up yet. Use email for now.");
  }
  // Only Sayd's own loopback address, so the endpoint can't be used to swap codes meant for anything else.
  if (!/^http:\/\/127\.0\.0\.1:\d{2,5}\/$/.test(redirectUri) || !code || verifier.length < 43) throw bad;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_DESKTOP_CLIENT_ID,
      client_secret: env.GOOGLE_DESKTOP_SECRET,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  }).catch(() => {
    throw new AuthError(502, "google_unavailable", "Couldn't reach Google. Try again in a moment.");
  });
  const reply = (await res.json().catch(() => ({}))) as { id_token?: string };
  if (!res.ok || !reply.id_token) throw bad;
  return signInWithGoogle(env, reply.id_token);
}
