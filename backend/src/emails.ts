// Every email Sayd sends uses one layout (approved by Yves, 5 Nov 2026):
// the logo above a card, a soft green art panel where filler words sit faded and the words
// that matter are set in white blocks, a serif heading, a short line, an optional button,
// then "Happy talking, Yves Kwameh, maker of Sayd". Real email HTML (tables, inline styles),
// dark mode for mail apps that support it, and a plain-text version of everything.
// Images and fonts are served by this Worker from public/email (see wrangler.toml [assets]).

import type { Env } from "./env";
import { dollars } from "./util";

export type Email = { subject: string; html: string; text: string; replyTo?: string };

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

/** Where people can write to Sayd; shown in every email's footer. */
const CONTACT = "hello@getsayd.xyz";

/** Links in every email's footer. The pages live on the website (web/src/data/links.ts uses the same paths). */
const LEGAL: [string, string][] = [
  ["getsayd.xyz", SITE],
  ["Privacy", `${SITE}/privacy`],
  ["Terms", `${SITE}/terms`],
  ["Refunds", `${SITE}/refunds`],
];

/** Why someone gets Sayd's emails, under the links (every email except the sign-in code, which has its own note). */
const WHY = "You're getting this because you have a Sayd account.";

/** Invisible characters after the preview line, so inbox previews stop there
 *  instead of running on into the panel's words ("um so like 4 8 2"). */
const PREVIEW_STOP = "&#847;&zwnj;&nbsp;".repeat(90);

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
  why?: string; // small line at the very bottom; WHY unless set ("" hides it)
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
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(l.preheader)}${PREVIEW_STOP}</div>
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
<tr><td class="t-muted" align="center" style="padding:${l.note ? 14 : 28}px 28px 0;font-family:${SANS};font-size:12.5px;line-height:1.6;color:${MUTED}">Questions? Write to ${link(CONTACT, `mailto:${CONTACT}`)}</td></tr>
<tr><td class="t-muted" align="center" style="padding:10px 28px 0;font-family:${SANS};font-size:12.5px;line-height:1.6;color:${MUTED}">${LEGAL.map(([label, url]) => link(label, url)).join(" &nbsp;·&nbsp; ")}</td></tr>
${(l.why ?? WHY) ? `<tr><td class="t-muted" align="center" style="padding:10px 28px 0;font-family:${SANS};font-size:11.5px;line-height:1.6;color:${MUTED}">${escapeHtml(l.why ?? WHY)}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

/** Plain-text version: same words, same sign-off. */
function plain(lines: string[]): string {
  return [...lines, "", SIGN_OFF[0], SIGN_OFF[1], "", `Questions? Write to ${CONTACT}`, "", ...LEGAL.map(([label, url]) => `${label}: ${url}`)].join("\n");
}

// MARK: The emails

// Sent 11 Nov 2026 only (the code was briefly kept out of the subject). Still matched by the bounce alert.
export const SIGN_IN_SUBJECT = "Your Sayd sign-in code";

export function signInEmail(env: Env, code: string, minutes: number): Email {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const note = "Didn't ask for this? Someone may have typed your email by mistake. You can ignore it, because nobody can sign in without this code.";
  return {
    // The code is in the subject so it can be read from the phone's notification (Yves, 11 Nov 2026). The dashboard
    // never shows it: subjects are masked by the backend (admin.ts maskCodes) and the Emails screen is owner-only.
    subject: `${spaced} is your Sayd code`,
    html: layout(env, {
      title: `${spaced} is your Sayd code`,
      preheader: `Enter it in Sayd to finish signing in. It works for ${minutes} minutes.`,
      fillers: [["um", -8, 6], ["so", 6, 10], ["like", -4, 6]],
      art: blocks(code.split(""), { width: 46, wideGapAfter: [2] }),
      heading: "Your sign-in code",
      body: `Enter it in Sayd to finish signing in.<br>It works for ${minutes} minutes.`,
      note,
      why: "",
    }),
    text: plain([`Your Sayd sign-in code is ${spaced}.`, "", `Enter it in Sayd to finish signing in. It works for ${minutes} minutes.`, "", note]),
  };
}

// MARK: Emails Sayd sends on its own (approved by Yves, 5 Nov 2026). Sent from notify.ts.

// Gmail removes app links from emails, so buttons go to the Worker's /open page,
// which hands over to the app.
const openUrl = (env: Env) => `${base(env)}/open`;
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
      button: { label: "Open Sayd", url: openUrl(env) },
    }),
    text: plain([`You're all set, ${f}.`, "", "Hold your talk key and talk in any app. Let go, and Sayd writes it the way you meant it.", "", "Free gives you unlimited private dictation on your Mac and 4,000 cloud words every week."]),
  };
}

/** Sent when a Pro subscription starts (monthly or yearly). Polar sends the receipt itself. */
export function proStartedEmail(env: Env, name: string, billing: "monthly" | "yearly", renewsAt: number, cents: number, afterPass = false): Email {
  const f = first(name);
  const price = `${dollars(cents)} ${billing === "yearly" ? "a year" : "a month"}`;
  if (afterPass) {
    // Started while a pass was running: a free trial until the pass ends, so nothing is charged until then.
    const line = `Your plan takes over when your pass ends on ${date(renewsAt)}. The first payment of ${price.replace(" a ", " for the ").replace("for the month", "for the first month").replace("for the year", "for the first year")} is taken then, and nothing before.`;
    return {
      subject: "Your Sayd Pro plan is set",
      html: layout(env, {
        title: "Your Sayd Pro plan is set",
        preheader: `Pro carries on after your pass, from ${date(renewsAt)}.`,
        fillers: [["uh", -7, 6], ["like", 5, 8], ["so", -4, 6]],
        art: blocks(["Pro", "carries", "on"], { size: 22 }),
        heading: `Pro carries on, ${f}`,
        body: `${line}<br><br>You can change or cancel any time in Plan and account.`,
        button: { label: "Open Sayd", url: openUrl(env) },
        note: GUARANTEE,
      }),
      text: plain([`Pro carries on, ${f}.`, "", line, "", "You can change or cancel any time in Plan and account.", "", GUARANTEE]),
    };
  }
  return {
    subject: "You're on Sayd Pro",
    html: layout(env, {
      title: "You're on Sayd Pro",
      preheader: "Unlimited cloud words and every style are on.",
      fillers: [["uh", -7, 6], ["like", 5, 8], ["so", -4, 6]],
      art: blocks(["You're", "on", "Pro"], { size: 22 }),
      heading: `Thanks for going Pro, ${f}`,
      body: `Unlimited cloud words, Polish, Structure, your own styles, your week in brief and the fastest models are all on now.<br><br>${price}, renews on ${date(renewsAt)}. You can change or cancel any time in Plan and account.`,
      button: { label: "Open Sayd", url: openUrl(env) },
      note: GUARANTEE,
    }),
    text: plain([`Thanks for going Pro, ${f}.`, "", "Unlimited cloud words, Polish, Structure, your own styles, your week in brief and the fastest models are all on now.", "", `${price}, renews on ${date(renewsAt)}. You can change or cancel any time in Plan and account.`, "", GUARANTEE]),
  };
}

/** Sent when a Pro pass is paid: a new pass, or more months on one already running. Polar sends the receipt itself. */
export function passStartedEmail(env: Env, name: string, months: number, endsAt: number, extended: boolean, giftFrom?: string): Email {
  if (giftFrom !== undefined) return giftPassStartedEmail(env, name, months, endsAt, extended, giftFrom);
  const f = first(name);
  const length = months === 12 ? "12 months" : `${months} months`;
  const body = extended
    ? `${months} more months of Pro are on your pass. It now runs until ${date(endsAt)}.`
    : `Unlimited cloud words, Polish, Structure, your own styles, your week in brief and the fastest models are all on now, until ${date(endsAt)}.`;
  const after = "Nothing renews and you won't be charged again. A week before it ends, I'll send you a reminder.";
  return {
    subject: extended ? "More time on your Sayd Pro pass" : `You're on Sayd Pro until ${date(endsAt)}`,
    html: layout(env, {
      title: extended ? "More time on your Pro pass" : "Your Sayd Pro pass",
      preheader: `Pro until ${date(endsAt)}. Nothing renews.`,
      fillers: [["uh", -7, 6], ["so", 5, 8], ["like", -4, 6]],
      art: blocks([length.split(" ")[0], "months", "of", "Pro"], { size: 22 }),
      heading: extended ? `More Pro for you, ${f}` : `Thanks for getting Pro, ${f}`,
      body: `${body}<br><br>${after}`,
      button: { label: "Open Sayd", url: openUrl(env) },
      note: GUARANTEE,
    }),
    text: plain([extended ? `More Pro for you, ${f}.` : `Thanks for getting Pro, ${f}.`, "", body, "", after, "", GUARANTEE]),
  };
}

/** Sent 7 days before a Pro pass ends (once per end date). */
// MARK: Gift passes (Yves, 9 Nov 2026)

type GiftInfo = { code: string; months: number; to_name: string; from_name: string; message: string | null; send_at: number | null; delivery: "email" | "me" };
// The code goes after #, which browsers never send to a server, so it stays out of request logs (the page reads both).
const giftOpenUrl = (code: string) => `${SITE}/gift/open#c=${encodeURIComponent(code)}`;
const giftMessage = (m: string | null) =>
  m ? `<br><br><span class="t-ink" style="color:${INK};font-family:${SERIF};font-size:18px;line-height:1.5">&ldquo;${escapeHtml(m).replace(/\n/g, "<br>")}&rdquo;</span>` : "";
const giftCodeLine = (code: string) =>
  `<br><br>Your gift code: <span class="t-ink" style="color:${INK};font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:600;letter-spacing:1px">${escapeHtml(code)}</span>`;
const htmlToText = (h: string) =>
  h.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&ldquo;|&rdquo;/g, '"').replace(/&amp;/g, "&");
const NEW_TO_SAYD = "New to Sayd? Download it free from getsayd.xyz, sign in, then press Open my gift. Pro starts when you open it.";
const length = (months: number) => `${months} months`;

/** To the person receiving the gift. */
export function giftEmail(env: Env, g: GiftInfo): Email {
  const from = g.from_name.trim() || "Someone";
  const to = g.to_name.trim().split(/\s+/)[0];
  const heading = to ? `A gift for you, ${to}` : "A gift for you";
  const body = `${escapeHtml(from)} gave you ${length(g.months)} of Sayd Pro: unlimited cloud words, every writing style and the fastest models. Nothing to pay, and nothing renews.${giftMessage(g.message)}${giftCodeLine(g.code)}`;
  return {
    subject: `${from} gave you ${length(g.months)} of Sayd Pro`,
    html: layout(env, {
      title: `${from} gave you ${length(g.months)} of Sayd Pro`,
      preheader: g.message ? g.message.slice(0, 90) : "Open it in Sayd whenever you're ready.",
      fillers: [["um", -6, 6], ["so", 5, 8], ["like", -4, 6]],
      art: blocks(["A", "gift", "for", "you"], { size: 22 }),
      heading,
      body,
      button: { label: "Open my gift", url: giftOpenUrl(g.code) },
      note: NEW_TO_SAYD,
      why: `You're getting this because ${from} bought you a Sayd gift.`,
    }),
    text: plain([`${heading}.`, "", `${from} gave you ${length(g.months)} of Sayd Pro. Nothing to pay, and nothing renews.`, ...(g.message ? ["", `"${g.message}"`] : []), "", `Open my gift: ${giftOpenUrl(g.code)}`, `Your gift code: ${g.code}`, "", NEW_TO_SAYD]),
  };
}

/** To the buyer at payment: the gift to hand over ("yours"), sent now ("sent"), or going out on a date ("scheduled"). */
export function giftBuyerEmail(env: Env, g: GiftInfo, kind: "yours" | "sent" | "scheduled"): Email {
  const to = g.to_name.trim() || "them";
  const when = g.send_at ? date(g.send_at) : "";
  const copy = {
    yours: {
      subject: `Your Sayd gift is ready to give`,
      heading: "Your gift is ready to give",
      body: `${length(g.months)} of Sayd Pro for ${escapeHtml(to)}. Forward this email, or send them the link or the code below. Pro starts when they open it in Sayd.${giftCodeLine(g.code)}<br>Gift link: <a href="${giftOpenUrl(g.code)}" style="color:#14804A">${escapeHtml(giftOpenUrl(g.code).replace("https://", ""))}</a>`,
      button: { label: "See the gift", url: giftOpenUrl(g.code) },
    },
    sent: {
      subject: `Your gift is on its way to ${to}`,
      heading: "Your gift is on its way",
      body: `We've emailed ${escapeHtml(to)} their ${length(g.months)} of Sayd Pro. When they open it, I'll let you know. If it lands in spam, send them the code below.${giftCodeLine(g.code)}`,
      button: undefined,
    },
    scheduled: {
      subject: `Your gift for ${to} goes out on ${when}`,
      heading: "Your gift is all set",
      body: `We'll email ${escapeHtml(to)} their ${length(g.months)} of Sayd Pro on ${when}, at 9am your time. When they open it, I'll let you know. Here's the code too, in case you'd rather hand it over yourself.${giftCodeLine(g.code)}`,
      button: undefined,
    },
  }[kind];
  return {
    subject: copy.subject,
    html: layout(env, {
      title: copy.subject,
      preheader: kind === "scheduled" ? `It goes out on ${when}.` : `${length(g.months)} of Sayd Pro for ${to}.`,
      fillers: [["uh", -7, 6], ["so", 5, 8], ["like", -4, 6]],
      art: blocks(["Thank", "you"], { size: 22 }),
      heading: copy.heading,
      body: copy.body,
      button: copy.button,
      note: "Your receipt comes from our payment partner. If the gift is never opened, ask within 30 days and you'll get every cent back.",
      why: "You're getting this because you bought a Sayd gift.",
    }),
    text: plain([`${copy.heading}.`, "", htmlToText(copy.body), "", `Gift link: ${giftOpenUrl(g.code)}`]),
  };
}

/** To the buyer when the gift is opened. */
export function giftOpenedEmail(env: Env, g: GiftInfo): Email {
  const to = g.to_name.trim() || "Your friend";
  return {
    subject: `${to} opened your Sayd gift`,
    html: layout(env, {
      title: `${to} opened your Sayd gift`,
      preheader: `Their ${length(g.months)} of Pro start today.`,
      fillers: [["um", -6, 6], ["so", 5, 8], ["like", -4, 6]],
      art: blocks(["Gift", "opened"], { size: 22 }),
      heading: `${to} opened your gift`,
      body: `Their ${length(g.months)} of Sayd Pro start today. Thank you for sharing Sayd.`,
      why: "You're getting this because you bought a Sayd gift.",
    }),
    text: plain([`${to} opened your gift.`, "", `Their ${length(g.months)} of Sayd Pro start today. Thank you for sharing Sayd.`]),
  };
}

/** To the person who opened a gift: the pass, with who it's from. */
function giftPassStartedEmail(env: Env, name: string, months: number, endsAt: number, extended: boolean, giftFrom: string): Email {
  const f = first(name);
  const from = giftFrom.trim() || "Someone";
  const body = extended
    ? `${escapeHtml(from)}'s gift added ${months} months to your pass. It now runs until ${date(endsAt)}.`
    : `${escapeHtml(from)}'s gift is open. Unlimited cloud words, Polish, Structure, your own styles, your week in brief and the fastest models are all on now, until ${date(endsAt)}.`;
  const after = "Nothing renews and nobody is charged. A week before it ends, I'll send you a reminder.";
  return {
    subject: `Your gift: Sayd Pro until ${date(endsAt)}`,
    html: layout(env, {
      title: `Your gift: Sayd Pro until ${date(endsAt)}`,
      preheader: `Pro until ${date(endsAt)}, from ${from}.`,
      fillers: [["uh", -7, 6], ["so", 5, 8], ["like", -4, 6]],
      art: blocks([String(months), "months", "of", "Pro"], { size: 22 }),
      heading: `Enjoy your gift, ${f}`,
      body: `${body}<br><br>${after}`,
      button: { label: "Open Sayd", url: openUrl(env) },
    }),
    text: plain([`Enjoy your gift, ${f}.`, "", body, "", after]),
  };
}

export function passEndingEmail(env: Env, name: string, endsAt: number): Email {
  const f = first(name);
  const line = `Hi ${f}, your Sayd Pro pass ends on ${date(endsAt)}. After that you're back on Free, with private dictation and 4,000 cloud words a week.`;
  const keep = "To keep Pro, open Plan and account in Sayd. You can add another pass, or start a monthly or yearly plan that only charges once your pass ends.";
  return {
    subject: "Your Sayd Pro pass ends in 7 days",
    html: layout(env, {
      title: "Your Sayd Pro pass ends soon",
      preheader: `Pro until ${date(endsAt)}.`,
      fillers: [["er", -6, 6], ["so", 6, 8], ["anyway", -3, 6]],
      art: blocks(["7", "days"], { size: 22 }),
      heading: "Your pass ends soon",
      body: `${line}<br><br>${keep}`,
      button: { label: "Keep Pro", url: openUrl(env) },
    }),
    text: plain([line, "", keep]),
  };
}

/** Sent when someone becomes a founding member. `seat` is their number, `places` how many founding places there are. */
export function founderEmail(env: Env, name: string, seat: number, cents: number, places: number): Email {
  const of = places.toLocaleString("en-US");
  const f = first(name);
  const paid = dollars(cents);
  return {
    subject: `You're Sayd founding member No. ${seat}`,
    html: layout(env, {
      title: `Founding member No. ${seat}`,
      preheader: "Pro is yours for life.",
      fillers: [["um", -6, 6], ["you know", 6, 8], ["so", -4, 6]],
      art: blocks(["No.", String(seat)], { size: 26 }),
      heading: `Thank you, ${f}`,
      body: `You're founding member No. ${seat} of ${of}. Pro is yours for life, for the one-time ${paid}, and every new Pro feature comes to you too.<br><br>You're one of the people who made Sayd possible. I won't forget it.`,
      button: { label: "Open Sayd", url: openUrl(env) },
      note: GUARANTEE,
    }),
    text: plain([`Thank you, ${f}.`, "", `You're founding member No. ${seat} of ${of}. Pro is yours for life, for the one-time ${paid}, and every new Pro feature comes to you too.`, "", "You're one of the people who made Sayd possible. I won't forget it.", "", GUARANTEE]),
  };
}

/** Sent 7 days before a yearly plan renews. */
export function renewalSoonEmail(env: Env, name: string, renewsAt: number, cents: number): Email {
  const f = first(name);
  const amount = dollars(cents);
  return {
    subject: "Your Sayd Pro year renews in 7 days",
    html: layout(env, {
      title: "Your Sayd Pro year renews soon",
      preheader: `Renews on ${date(renewsAt)} for ${amount}.`,
      fillers: [["er", -6, 6], ["so", 6, 8], ["anyway", -3, 6]],
      art: blocks(["7", "days"], { size: 22 }),
      heading: "Your Pro year renews soon",
      body: `Hi ${f}, Sayd Pro renews on ${date(renewsAt)} for ${amount}. If you'd like to keep it, there's nothing to do.<br><br>To change or cancel, open Plan and account in Sayd and click Manage billing.`,
      button: { label: "Open Sayd", url: openUrl(env) },
    }),
    text: plain([`Hi ${f}, Sayd Pro renews on ${date(renewsAt)} for ${amount}. If you'd like to keep it, there's nothing to do.`, "", "To change or cancel, open Plan and account in Sayd and click Manage billing."]),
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
      button: { label: "See Pro", url: openUrl(env) },
    }),
    text: plain([`You're on Free now, ${f}.`, "", "You still have unlimited private dictation on your Mac and 4,000 cloud words a week. Your history, Dictionary and settings are all still there.", "", "If Sayd missed something you needed, reply and tell me. I read every email."]),
  };
}

/**
 * Sent to people already paying when Yves changes their Pro price in the admin dashboard.
 * A rise applies from their first renewal after `from` (30 days' notice, as the Terms promise); a drop from their next renewal.
 */
export function priceChangeEmail(env: Env, name: string, billing: "monthly" | "yearly", fromCents: number, toCents: number, rise: boolean, from: number): Email {
  const f = first(name);
  const per = billing === "yearly" ? "a year" : "a month";
  const was = `${dollars(fromCents)} ${per}`;
  const will = `${dollars(toCents)} ${per}`;
  const when = rise ? `from your first renewal on or after ${date(from)}` : "from your next renewal";
  const subject = rise ? "Your Sayd Pro price is changing" : "Your Sayd Pro price is going down";
  const lines = rise
    ? [`Hi ${f}, Sayd Pro will be ${will} instead of ${was}, ${when}. Until then you keep paying ${was}.`, "If you'd like to keep Pro, there's nothing to do. To cancel before then, open Plan and account in Sayd and click Manage billing."]
    : [`Hi ${f}, good news: Sayd Pro will be ${will} instead of ${was}, ${when}.`, "There's nothing to do. Everything in Pro stays the same."];
  return {
    subject,
    html: layout(env, {
      title: subject,
      preheader: `${will} ${when}.`,
      fillers: [["um", -6, 6], ["so", 6, 8], ["actually", -3, 6]],
      art: blocks([dollars(toCents), billing === "yearly" ? "a year" : "a month"], { size: 22 }),
      heading: rise ? "Your Pro price is changing" : "Your Pro price is going down",
      body: lines.join("<br><br>"),
      button: { label: "Open Sayd", url: openUrl(env) },
    }),
    text: plain([lines[0], "", lines[1]]),
  };
}

/** To the owner (ALERTS_TO): this month's AI cost passed 80% or 100% of the budget set in the admin dashboard. */
export function budgetAlertEmail(
  env: Env,
  a: { level: number; spent: number; budgetCents: number; projected: number; basis: "paid" | "actual"; month: string }
): Email {
  const usd = (d: number) => "$" + d.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const budget = dollars(a.budgetCents);
  const monthName = new Date(`${a.month}-15T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  const over = a.level >= 100;
  const subject = over ? `Sayd's AI cost passed the ${budget} budget` : `Sayd's AI cost is at ${a.level}% of the ${budget} budget`;
  const what = a.basis === "paid" ? "at paid-plan prices" : "of what Sayd pays today";
  const lines = [
    `The AI has cost ${usd(a.spent)} so far in ${monthName}, ${what}. The budget is ${budget}.`,
    `At this pace the month ends at about ${usd(a.projected)}. The Finance tab shows which models and which people the cost comes from.`,
  ];
  const url = "https://admin.getsayd.xyz/money/costs";
  return {
    subject,
    html: layout(env, {
      title: subject,
      preheader: `${usd(a.spent)} of ${budget} in ${monthName}.`,
      fillers: [["hmm", -6, 6], ["so", 6, 8], ["okay", -3, 6]],
      art: blocks([`${Math.min(999, Math.round((a.spent * 10000) / a.budgetCents))}%`, "of", "budget"], { size: 22 }),
      heading: over ? "AI cost passed the budget" : `AI cost is at ${a.level}% of the budget`,
      body: lines.join("<br><br>"),
      button: { label: "Open Finance", url },
    }),
    text: plain([lines[0], "", lines[1], "", url]),
  };
}

/** To the owner (ALERTS_TO): something needs a look (AI capacity, errors, a payment webhook, bounces, a refund). */
export function alertEmail(env: Env, a: { title: string; lines: string[]; url?: string; button?: string; tag: string; why?: string }): Email {
  const url = a.url ?? "https://admin.getsayd.xyz/alerts";
  return {
    subject: a.title,
    html: layout(env, {
      title: a.title,
      preheader: a.lines[0] ?? a.title,
      fillers: [["hmm", -6, 6], ["wait", 5, 8], ["so", -3, 6]],
      art: blocks([a.tag], { size: 22 }),
      heading: a.title,
      body: a.lines.map(escapeHtml).join("<br><br>"),
      button: { label: a.button ?? "Open the dashboard", url },
      why: a.why ?? "You're getting this because you turned on this alert in Sayd's admin dashboard.",
    }),
    text: plain([...a.lines.flatMap((l) => [l, ""]), url]),
  };
}

/** The morning digest to the owner: yesterday's numbers in one email. */
export function digestEmail(env: Env, d: { day: string; headline: string; rows: [string, string][]; note?: string }): Email {
  const dayName = new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const subject = `Sayd yesterday: ${d.headline}`;
  const table =
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="text-align:left">` +
    d.rows
      .map(
        ([k, v]) =>
          `<tr><td class="t-muted" style="padding:7px 0;border-bottom:1px solid ${LINE};font-family:${SANS};font-size:14px;color:${MUTED}">${escapeHtml(k)}</td>` +
          `<td class="t-ink" align="right" style="padding:7px 0;border-bottom:1px solid ${LINE};font-family:${SANS};font-size:14px;font-weight:600;color:${INK}">${escapeHtml(v)}</td></tr>`
      )
      .join("") +
    `</table>` +
    (d.note ? `<div style="padding-top:14px">${escapeHtml(d.note)}</div>` : "");
  const url = "https://admin.getsayd.xyz/";
  return {
    subject,
    html: layout(env, {
      title: subject,
      preheader: d.headline,
      fillers: [["morning", -5, 6], ["so", 6, 8], ["um", -3, 6]],
      art: blocks(["Yesterday", "at", "Sayd"], { size: 20 }),
      heading: dayName,
      body: table,
      button: { label: "Open the dashboard", url },
      why: "You're getting this because the daily digest is on in Sayd's admin dashboard.",
    }),
    text: plain([dayName, "", ...d.rows.map(([k, v]) => `${k}: ${v}`), ...(d.note ? ["", d.note] : []), "", url]),
  };
}

/** To the person, when Sayd's team changed their sign-in email (sent to the new address and the old one). */
export function emailChangedEmail(env: Env, name: string, to: string, from: string, isNew: boolean): Email {
  const hi = name ? `Hi ${escapeHtml(name.split(" ")[0])},` : "Hi,";
  const lines = isNew
    ? [`Your Sayd account now uses ${to} instead of ${from}, as you asked.`, "Sayd signed you out, so sign in again with this email. Your plan and history are just as they were."]
    : [`Your Sayd account's email was changed to ${to}, as you asked.`, "If you didn't ask for this, reply to this email and we'll put it back."];
  return {
    subject: "Your Sayd email has changed",
    html: layout(env, {
      title: "Your Sayd email has changed",
      preheader: lines[0],
      fillers: [["so", -6, 6], ["um", 5, 8], ["okay", -3, 6]],
      art: blocks(["New", "email"], { size: 22 }),
      heading: "Your email has changed",
      body: `${hi}<br><br>${lines.map(escapeHtml).join("<br><br>")}`,
      ...(isNew ? { button: { label: "Open Sayd", url: `${base(env)}/open` } } : {}),
    }),
    text: plain([hi.replace(/&#39;/g, "'"), "", lines[0], "", lines[1]]),
  };
}

/** Up to 100 emails in one call to Resend's batch endpoint. Returns false if Resend refused them. */
export async function sendBatch(env: Env, items: { to: string; mail: Email }[]): Promise<boolean> {
  if (!env.RESEND_API_KEY || items.length === 0) return false;
  try {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(
        items.map(({ to, mail }) => ({
          from: env.EMAIL_FROM,
          to: [to],
          ...(env.REPLY_TO ? { reply_to: env.REPLY_TO } : {}),
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        }))
      ),
    });
    if (!res.ok) console.log(JSON.stringify({ event: "email_batch_failed", status: res.status, count: items.length }));
    return res.ok;
  } catch {
    console.log(JSON.stringify({ event: "email_batch_failed", count: items.length }));
    return false;
  }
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
        ...(mail.replyTo || env.REPLY_TO ? { reply_to: mail.replyTo || env.REPLY_TO } : {}),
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

/** Invitation to the admin dashboard, with a temporary password. Sent through AdminMail (index.ts). */
export function adminInviteEmail(env: Env, i: { name: string; inviter: string; password: string; link: string; expiresAt: number }): Email {
  const f = first(i.name);
  const who = escapeHtml(i.inviter.trim().split(/\s+/)[0] || "Sayd");
  const until = date(i.expiresAt);
  const pass = `<span style="display:inline-block;margin-top:14px;padding:10px 16px;border:1px solid ${LINE};border-radius:12px;font-family:'SF Mono',Menlo,Consolas,monospace;font-size:17px;letter-spacing:1px;color:${INK}" class="t-ink">${escapeHtml(i.password)}</span>`;
  const note = `Didn't expect this? You can ignore it. The password stops working on ${until}.`;
  return {
    subject: `${i.inviter.trim().split(/\s+/)[0] || "Sayd"} invited you to Sayd Admin`,
    html: layout(env, {
      title: "You're invited to Sayd Admin",
      preheader: "Sign in with the temporary password inside, then choose your own.",
      fillers: [["um", -6, 6], ["so", 7, 8], ["like", -3, 6]],
      art: blocks(["Sayd", "Admin"], { size: 22 }),
      heading: `${f === "there" ? "Hi" : `Hi ${f}`}, you're invited`,
      body: `${who} invited you to the Sayd admin dashboard. Sign in with your email and this temporary password, then choose your own.<br>${pass}<br><br>It works until ${until}.`,
      button: { label: "Accept invitation", url: i.link },
      note,
      why: "",
    }),
    text: plain([
      `${f === "there" ? "Hi" : `Hi ${f}`}, you're invited.`,
      "",
      `${i.inviter.trim().split(/\s+/)[0] || "Sayd"} invited you to the Sayd admin dashboard. Sign in with your email and this temporary password, then choose your own.`,
      "",
      `Temporary password: ${i.password}`,
      `Accept the invitation: ${i.link}`,
      "",
      `It works until ${until}.`,
      "",
      note,
    ]),
  };
}

/** The page every email button opens (/open). Gmail strips sayd:// links, so the page hands over to the app. */
/** The page that hands over to the app. Email buttons use the defaults; Sign in with Apple passes its own words and link. */
export function openPage(env: Env, o: { title?: string; text?: string; link?: string | null; button?: string } = {}): string {
  const b = base(env);
  const title = o.title ?? "Opening Sayd";
  const text = o.text ?? "If your browser asks, choose Open Sayd.<br>Nothing happened? Click the button.";
  const link = o.link === undefined ? "sayd://open" : o.link;
  const button = o.button ?? "Open Sayd";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${title}</title>
<style>
@font-face{font-family:'Geist';src:url(${b}/email/Geist-Regular.woff2) format('woff2');font-weight:400}
@font-face{font-family:'Geist';src:url(${b}/email/Geist-SemiBold.woff2) format('woff2');font-weight:600}
@font-face{font-family:'Geist Serif';src:url(${b}/email/GeistSerif-Regular.woff2) format('woff2');font-weight:400}
:root{--bg:#F7FAF7;--surface:#FFFFFF;--ink:#0F1A14;--muted:#4F5F56;--line:#DFE8E1;--btn:#14804A;--btn-ink:#FFFFFF}
@media (prefers-color-scheme:dark){:root{--bg:#09100C;--surface:#101913;--ink:#EEF6F0;--muted:#9DB1A4;--line:#223127;--btn:#4ADE80;--btn-ink:#08130C}
.light{display:none}.dark{display:inline-block!important}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;background:var(--bg);color:var(--ink);font-family:'Geist',-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif}
.wrap{width:100%;max-width:420px;text-align:center}.logo{margin:0 auto 24px;height:26px}.dark{display:none}
.card{background:var(--surface);border:1px solid var(--line);border-radius:24px;padding:36px 28px}
h1{font-family:'Geist Serif',Georgia,serif;font-weight:400;font-size:30px;letter-spacing:-.5px;margin:0 0 10px}
p{margin:0;color:var(--muted);font-size:15px;line-height:1.6}
a.btn{display:inline-block;margin-top:24px;background:var(--btn);color:var(--btn-ink);text-decoration:none;font-weight:600;font-size:15px;padding:13px 26px;border-radius:999px}
.foot{margin-top:24px;font-size:13px}.foot a{color:var(--muted)}
</style></head><body><div class="wrap">
<img class="logo light" src="${b}/email/logo-ink.png" alt="Sayd" width="66" height="26"><img class="logo dark" src="${b}/email/logo-light.png" alt="Sayd" width="66" height="26">
<div class="card"><h1>${title}</h1><p>${text}</p>${link ? `<a class="btn" href="${link}">${button}</a>` : ""}</div>
<p class="foot">Don't have Sayd yet? Get it at <a href="${SITE}">getsayd.xyz</a>.</p>
</div>${link ? `<script>location.href=${JSON.stringify(link)}</script>` : ""}</body></html>`;
}
