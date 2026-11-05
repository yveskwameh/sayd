// Every email Sayd sends uses one layout (approved by Yves, 5 Nov 2026):
// the logo above a card, a soft green art panel where filler words sit faded and the words
// that matter are set in white blocks, a serif heading, a short line, an optional button,
// then "Happy talking, Yves Kwameh, maker of Sayd". Real email HTML (tables, inline styles),
// dark mode for mail apps that support it, and a plain-text version of everything.
// Images and fonts are served by this Worker from public/email (see wrangler.toml [assets]).

import type { Env } from "./env";

export type Email = { subject: string; html: string; text: string };

const SANS = "'Geist',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const SERIF = "'Geist Serif',Georgia,'Times New Roman',serif";
const INK = "#0F1A14";
const MUTED = "#4F5F56";
const LINE = "#DFE8E1";

const SITE = "https://getsayd.xyz";
const SIGN_OFF = ["Happy talking,", "Yves Kwameh, maker of Sayd"];

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function base(env: Env): string {
  return (env.PUBLIC_URL || "").replace(/\/+$/, "");
}

/** A faded, tilted filler word ("um", "so") in the art panel. */
type Filler = [word: string, tilt: number, gap: number];

function filler([word, tilt, gap]: Filler): string {
  return `<span class="fill" style="display:inline-block;transform:rotate(${tilt}deg);margin:0 ${gap}px;padding:4px 10px;border:1px dashed #9CCFB0;border-radius:9px;font-family:${SANS};font-size:13px;color:#5C9A73">${escapeHtml(word)}</span>`;
}

/** The words that matter, each set in a white block. Fixed width for code digits, padded for words. */
function blocks(items: string[], opts: { size?: number; width?: number; wideGapAfter?: number[] } = {}): string {
  const size = opts.size ?? 28;
  const cells: string[] = [];
  items.forEach((t, i) => {
    const w = opts.width ? `width:${opts.width}px;` : "padding:0 16px;";
    cells.push(
      `<td class="blk" align="center" valign="middle" style="${w}height:58px;background:#FFFFFF;border:1px solid #BFE3CC;border-radius:12px;font-family:${SANS};font-size:${size}px;font-weight:600;color:${INK};white-space:nowrap">${escapeHtml(t)}</td>`,
    );
    if (i < items.length - 1) cells.push(`<td style="width:${opts.wideGapAfter?.includes(i) ? 18 : 8}px"></td>`);
  });
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${cells.join("")}</tr></table>`;
}

type Layout = {
  title: string; // the <title> and subject line
  preheader: string; // the grey preview line in the inbox
  fillers: Filler[];
  art: string; // blocks(...)
  heading: string; // plain text
  body: string; // HTML, already escaped
  button?: { label: string; url: string };
  note?: string; // plain text under the card
};

function layout(env: Env, l: Layout): string {
  const b = base(env);
  const fonts = [
    ["Geist", "Geist-Regular.woff2", 400],
    ["Geist", "Geist-SemiBold.woff2", 600],
    ["Geist Serif", "GeistSerif-Regular.woff2", 400],
  ]
    .map(([f, file, w]) => `@font-face{font-family:'${f}';src:url(${b}/email/${file}) format('woff2');font-weight:${w};}`)
    .join("");
  const dark =
    "body,.bg{background:#09100C!important}.light-only{display:none!important}.dark-only{display:block!important}" +
    ".card{background:#101913!important;border-color:#223127!important}.t-ink{color:#EEF6F0!important}" +
    ".t-muted{color:#9DB1A4!important}.rule{border-color:#223127!important}.art{background:#13301F!important}" +
    ".blk{background:#101913!important;color:#EEF6F0!important;border-color:#2A3B30!important}" +
    ".fill{color:#4F7A5E!important;border-color:#2A5A3C!important}.btn{background:#4ADE80!important;color:#08130C!important}";
  const link = (label: string, url: string) =>
    `<a href="${url}" class="t-muted" style="color:${MUTED};text-decoration:underline">${label}</a>`;
  const button = l.button
    ? `<tr><td align="center" style="padding:0 36px 32px"><a href="${l.button.url}" class="btn" style="display:inline-block;background:#14804A;color:#FFFFFF;font-family:${SANS};font-size:15px;font-weight:600;text-decoration:none;padding:13px 26px;border-radius:999px">${escapeHtml(l.button.label)}</a></td></tr>`
    : "";
  const note = l.note
    ? `<tr><td class="t-muted" align="center" style="padding:28px 28px 0;font-family:${SANS};font-size:12.5px;line-height:1.6;color:${MUTED}">${escapeHtml(l.note)}</td></tr>`
    : "";

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(l.title)}</title>
<style>${fonts}
body{margin:0;padding:0;background:#F7FAF7;-webkit-text-size-adjust:100%}
img{border:0;display:block}
.dark-only{display:none!important}
@media (prefers-color-scheme:dark){${dark}}
@media (max-width:520px){.pad{padding-left:24px!important;padding-right:24px!important}.h1{font-size:28px!important}}
</style></head><body>
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(l.preheader)}</div>
<table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" style="background:#F7FAF7">
<tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%">
<tr><td align="center" style="padding:0 0 24px">
<img class="light-only" src="${b}/email/logo-ink.png" width="66" height="26" alt="Sayd">
<img class="dark-only" src="${b}/email/logo-light.png" width="66" height="26" alt="Sayd" style="display:none">
</td></tr>
<tr><td class="card" style="background:#FFFFFF;border:1px solid ${LINE};border-radius:24px;padding:12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td class="art" align="center" style="background:#DDF3E5;border-radius:16px;padding:22px 12px 30px">
<div style="padding:0 0 16px;line-height:30px">${l.fillers.map(filler).join("")}</div>${l.art}
</td></tr>
<tr><td class="pad h1 t-ink" align="center" style="padding:32px 32px 10px;font-family:${SERIF};font-size:30px;line-height:1.2;letter-spacing:-0.5px;color:${INK}">${escapeHtml(l.heading)}</td></tr>
<tr><td class="pad t-muted" align="center" style="padding:0 36px 28px;font-family:${SANS};font-size:15px;line-height:1.6;color:${MUTED}">${l.body}</td></tr>
${button}
<tr><td style="padding:0 32px"><div class="rule" style="border-top:1px solid ${LINE};height:1px;line-height:1px">&nbsp;</div></td></tr>
<tr><td class="pad" align="center" style="padding:22px 32px 26px;font-family:${SANS};font-size:15px;line-height:1.55">
<span class="t-ink" style="color:${INK}">${SIGN_OFF[0]}</span><br>
<span class="t-muted" style="color:${MUTED}">${SIGN_OFF[1]}</span>
</td></tr>
</table></td></tr>
${note}
<tr><td class="t-muted" align="center" style="padding:14px 28px 0;font-family:${SANS};font-size:12.5px;line-height:1.6;color:${MUTED}">${link("getsayd.xyz", SITE)} &nbsp;·&nbsp; ${link("Help", `${SITE}/help`)} &nbsp;·&nbsp; ${link("Privacy", `${SITE}/privacy`)}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Plain-text version: same words, same sign-off. */
function plain(lines: string[]): string {
  return [...lines, "", SIGN_OFF[0], SIGN_OFF[1], "", "getsayd.xyz"].join("\n");
}

// MARK: The emails

export function signInEmail(env: Env, code: string, minutes: number): Email {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const note = "Didn't ask for this? Someone may have typed your email by mistake. You can ignore it, because nobody can sign in without this code.";
  return {
    subject: `${spaced} is your Sayd code`,
    html: layout(env, {
      title: `${spaced} is your Sayd code`,
      preheader: `Enter it in Sayd to finish signing in. It works for ${minutes} minutes.`,
      fillers: [["um", -8, 6], ["so", 6, 10], ["like", -4, 6]],
      art: blocks(code.split(""), { width: 46, wideGapAfter: [2] }),
      heading: "Your sign-in code",
      body: `Enter it in Sayd to finish signing in.<br>It works for ${minutes} minutes.`,
      note,
    }),
    text: plain([`Your Sayd sign-in code is ${spaced}.`, "", `Enter it in Sayd to finish signing in. It works for ${minutes} minutes.`, "", note]),
  };
}

// MARK: Emails Sayd sends on its own (approved by Yves, 5 Nov 2026). Sent from notify.ts.

const OPEN = { label: "Open Sayd", url: "sayd://open" };
const first = (name: string) => escapeHtml((name.trim().split(/\s+/)[0] || "there"));
const date = (unix: number) => new Date(unix * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const GUARANTEE = "Not happy in the first 30 days? Reply to this email and you'll get every cent back.";

/** Sent once, after someone's first sign-in. */
export function welcomeEmail(env: Env, name: string): Email {
  const f = first(name);
  return {
    subject: "Welcome to Sayd",
    html: layout(env, {
      title: "Welcome to Sayd",
      preheader: "Hold your talk key, talk, let go.",
      fillers: [["um", -6, 6], ["so", 7, 8], ["basically", -3, 6]],
      art: blocks(["Welcome", "to", "Sayd"], { size: 22 }),
      heading: `You're all set, ${f}`,
      body: "Hold your talk key and talk in any app. Let go, and Sayd writes it the way you meant it.<br><br>Free gives you unlimited private dictation on your Mac and 4,000 cloud words every week.",
      button: OPEN,
    }),
    text: plain([`You're all set, ${f}.`, "", "Hold your talk key and talk in any app. Let go, and Sayd writes it the way you meant it.", "", "Free gives you unlimited private dictation on your Mac and 4,000 cloud words every week."]),
  };
}

/** Sent when a Pro subscription starts (monthly or yearly). Paddle sends the receipt itself. */
export function proStartedEmail(env: Env, name: string, billing: "monthly" | "yearly", renewsAt: number): Email {
  const f = first(name);
  const price = billing === "yearly" ? "$54 a year" : "$6 a month";
  return {
    subject: "You're on Sayd Pro",
    html: layout(env, {
      title: "You're on Sayd Pro",
      preheader: "Unlimited cloud words and every style are on.",
      fillers: [["uh", -7, 6], ["like", 5, 8], ["so", -4, 6]],
      art: blocks(["You're", "on", "Pro"], { size: 22 }),
      heading: `Thanks for going Pro, ${f}`,
      body: `Unlimited cloud words, Polish, Structure, your own styles, your week in brief and the fastest models are all on now.<br><br>${price}, renews on ${date(renewsAt)}. You can change or cancel any time in Plan and account.`,
      button: OPEN,
      note: GUARANTEE,
    }),
    text: plain([`Thanks for going Pro, ${f}.`, "", "Unlimited cloud words, Polish, Structure, your own styles, your week in brief and the fastest models are all on now.", "", `${price}, renews on ${date(renewsAt)}. You can change or cancel any time in Plan and account.`, "", GUARANTEE]),
  };
}

/** Sent when someone becomes a founding member. `seat` is their number, 1 to 500. */
export function founderEmail(env: Env, name: string, seat: number): Email {
  const f = first(name);
  return {
    subject: `You're Sayd founding member No. ${seat}`,
    html: layout(env, {
      title: `Founding member No. ${seat}`,
      preheader: "Pro is yours for life.",
      fillers: [["um", -6, 6], ["you know", 6, 8], ["so", -4, 6]],
      art: blocks(["No.", String(seat)], { size: 26 }),
      heading: `Thank you, ${f}`,
      body: `You're founding member No. ${seat} of 500. Pro is yours for life, for the one-time $79, and every new Pro feature comes to you too.<br><br>You're one of the people who made Sayd possible. I won't forget it.`,
      button: OPEN,
      note: GUARANTEE,
    }),
    text: plain([`Thank you, ${f}.`, "", `You're founding member No. ${seat} of 500. Pro is yours for life, for the one-time $79, and every new Pro feature comes to you too.`, "", "You're one of the people who made Sayd possible. I won't forget it.", "", GUARANTEE]),
  };
}

/** Sent 7 days before a yearly plan renews. */
export function renewalSoonEmail(env: Env, name: string, renewsAt: number): Email {
  const f = first(name);
  return {
    subject: "Your Sayd Pro year renews in 7 days",
    html: layout(env, {
      title: "Your Sayd Pro year renews soon",
      preheader: `Renews on ${date(renewsAt)} for $54.`,
      fillers: [["er", -6, 6], ["so", 6, 8], ["anyway", -3, 6]],
      art: blocks(["7", "days"], { size: 22 }),
      heading: "Your Pro year renews soon",
      body: `Hi ${f}, Sayd Pro renews on ${date(renewsAt)} for $54. If you'd like to keep it, there's nothing to do.<br><br>To change or cancel, open Plan and account in Sayd and click Manage billing.`,
      button: OPEN,
    }),
    text: plain([`Hi ${f}, Sayd Pro renews on ${date(renewsAt)} for $54. If you'd like to keep it, there's nothing to do.`, "", "To change or cancel, open Plan and account in Sayd and click Manage billing."]),
  };
}

/** Sent when Pro ends (cancelled and the paid time ran out, or a refund). */
export function proEndedEmail(env: Env, name: string): Email {
  const f = first(name);
  return {
    subject: "Your Sayd Pro plan has ended",
    html: layout(env, {
      title: "Your Sayd Pro plan has ended",
      preheader: "You're on Free now. Everything you saved is still there.",
      fillers: [["hmm", -6, 6], ["so", 6, 8], ["well", -4, 6]],
      art: blocks(["Back", "to", "Free"], { size: 22 }),
      heading: `You're on Free now, ${f}`,
      body: "You still have unlimited private dictation on your Mac and 4,000 cloud words a week. Your history, Dictionary and settings are all still there.<br><br>If Sayd missed something you needed, reply and tell me. I read every email.",
      button: { label: "See Pro", url: "sayd://open" },
    }),
    text: plain([`You're on Free now, ${f}.`, "", "You still have unlimited private dictation on your Mac and 4,000 cloud words a week. Your history, Dictionary and settings are all still there.", "", "If Sayd missed something you needed, reply and tell me. I read every email."]),
  };
}

/**
 * Sends one email through Resend. Replies go to REPLY_TO (hello@getsayd.xyz).
 * Returns false instead of throwing, so a failed email never breaks sign-in or a payment.
 * Without RESEND_API_KEY (local testing) nothing is sent.
 */
export async function sendEmail(env: Env, to: string, mail: Email): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [to],
        ...(env.REPLY_TO ? { reply_to: env.REPLY_TO } : {}),
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
    });
    if (!res.ok) console.log(JSON.stringify({ event: "email_failed", status: res.status, subject: mail.subject }));
    return res.ok;
  } catch {
    console.log(JSON.stringify({ event: "email_failed", subject: mail.subject }));
    return false;
  }
}
