// Feedback from the apps (Yves, 20 Nov 2026, build 22): the week question ("How was this week with Sayd?"), thumbs
// on dictations and the feedback sheet. Saved for the admin dashboard's Feedback page and the user page's Feedback
// tab; anything with words or ticked reasons is also emailed to hello@getsayd.xyz, with the person's email as
// reply-to, so a reply goes straight to them. Never stores a dictation's text: thumbs send only its style and app.

import { AuthError } from "./auth";
import { alertEmail, sendEmail } from "./emails";
import type { Env, User } from "./env";
import { platformOf } from "./platforms";
import { clientValue } from "./stats";
import { now, randomId } from "./util";

const SOURCES = ["week", "thumbs", "sheet", "failed", "pro", "settings"] as const;
const ANSWERS = ["great", "okay", "bad", "up", "down"] as const;
/** The feedback sheet's tick chips (F2), in the order the app shows them. */
export const REASONS: Record<string, string> = {
  words: "Words came out wrong",
  slow: "Too slow",
  tab: "The talk tab",
  key: "The talk key", // Mac and Windows (22 Nov 2026)
  pidgin: "Pidgin",
  price: "Price of Pro",
  other: "Something else",
};
const ANSWER_WORDS: Record<string, string> = { great: "Great", okay: "Okay", bad: "Not good", up: "Thumbs up", down: "Thumbs down" };
const PER_DAY = 30;

export type FeedbackInput = {
  source?: string;
  answer?: string | null;
  reasons?: string[];
  message?: string;
  style?: string;
  app?: string;
  lastError?: string;
  details?: boolean;  // "Include app details" (on by default in the app)
  reviewed?: boolean; // Great opened Google's review card
};

const short = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n) : "");

export async function saveFeedback(env: Env, user: User, input: FeedbackInput, version: string | null, device: string | null): Promise<{ id: string }> {
  const source = SOURCES.includes(input.source as never) ? input.source! : "sheet";
  const answer = ANSWERS.includes(input.answer as never) ? input.answer! : null;
  const reasons = [...new Set((Array.isArray(input.reasons) ? input.reasons : []).filter((r) => typeof r === "string" && r in REASONS))];
  const message = typeof input.message === "string" ? input.message.replace(/\r\n/g, "\n").trim().slice(0, 2000) : "";
  if (!answer && !reasons.length && !message) throw new AuthError(400, "empty", "Write a few words or pick an answer first.");

  const t = now();
  const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND created_at > ?").bind(user.id, t - 86_400).first<{ n: number }>();
  if ((today?.n ?? 0) >= PER_DAY) throw new AuthError(429, "too_much", "Thanks, we have plenty from you today. Try again tomorrow.");

  const details = input.details !== false;
  const v = clientValue(version ?? undefined);
  const d = clientValue(device ?? undefined);
  const platform = platformOf(v, d);
  // Great and thumbs up are counted, not read, so they don't wait in the open list.
  const quiet = (answer === "great" || answer === "up") && !message && !reasons.length;
  const id = randomId();
  await env.DB.prepare(
    `INSERT INTO feedback (id, user_id, created_at, source, answer, reasons, message, platform, app_version, device, style, app_name, last_error, reviewed, status)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`
  )
    .bind(
      id, user.id, t, source, answer, reasons.join(","), message, platform,
      details ? v : null, details ? d : null,
      short(input.style, 40) || null, short(input.app, 60) || null, details ? short(input.lastError, 80) || null : null,
      input.reviewed ? 1 : 0, quiet ? "done" : "open"
    )
    .run();

  if (message || reasons.length) {
    const lines = [
      `${user.name || user.email} (${user.email}) on ${platform ?? "an unknown app"}${details && v ? `, Sayd ${v}` : ""}${answer ? `, answered ${ANSWER_WORDS[answer]}` : ""}.`,
      ...(reasons.length ? [`Ticked: ${reasons.map((r) => REASONS[r]).join(", ")}.`] : []),
      ...(message ? [message] : []),
      ...(input.style || input.app ? [`Dictation: ${[short(input.style, 40), short(input.app, 60)].filter(Boolean).join(" in ")}.`] : []),
      "Reply to this email to answer them directly.",
    ];
    const mail = alertEmail(env, {
      title: `Feedback from ${user.name || user.email}`,
      lines,
      url: `https://admin.getsayd.xyz/feedback?open=${id}`,
      button: "Open in the dashboard",
      tag: answer ? ANSWER_WORDS[answer] : "Feedback",
      why: "You're getting this because someone sent feedback from a Sayd app.",
    });
    const to = env.FEEDBACK_TO || env.REPLY_TO || "hello@getsayd.xyz";
    await sendEmail(env, to, { ...mail, replyTo: user.email });
  }
  console.log(JSON.stringify({ event: "feedback", source, answer, reasons: reasons.length, words: message ? message.split(/\s+/).length : 0 }));
  return { id };
}
