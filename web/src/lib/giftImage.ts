// The gift image people save or share (Yves, 9 Nov 2026): 1080 x 1350, the shape Instagram, WhatsApp and
// Messages show best. The Sayd pattern is the wrapping paper; the card on top is the gift. Drawn in the
// browser, so nothing about the gift leaves the page.
import { paintPattern, seedFrom } from './pattern';

export interface GiftImageData { to: string; from: string; months: number; message?: string; code?: string | null }

const W = 1080, H = 1350;
const C = { paper: '#F4F8F5', ink: '#0B110D', body: '#1B2A20', muted: '#5B6760', pill: '#DDF3E5', pillInk: '#126B3E', line: '#CFDAD3', tagBg: '#13301F', tagInk: '#6EE7A0' };

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
}

// Breaks text into lines that fit, at most `max` lines; the last one ends with an ellipsis if it had to stop.
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const words = text.split(/\s+/).filter(Boolean), lines: string[] = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width <= width || !line) { line = test; continue; }
    lines.push(line); line = words[i];
    if (lines.length === max) { line = ''; break; }
  }
  if (line && lines.length < max) lines.push(line);
  const cut = lines.join(' ').split(/\s+/).length < words.length;
  if (cut && lines.length) {
    let last = lines[lines.length - 1];
    while (last && ctx.measureText(`${last}…`).width > width) last = last.replace(/\s*\S+$/, '');
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

// Draws a word with a long name made smaller until it fits.
function fitFont(ctx: CanvasRenderingContext2D, text: string, family: string, start: number, min: number, width: number) {
  let size = start;
  do { ctx.font = `400 ${size}px ${family}`; } while (ctx.measureText(text).width > width && (size -= 4) >= min);
  return size;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
}

export async function drawGiftImage(g: GiftImageData): Promise<HTMLCanvasElement> {
  await Promise.all(['400 40px Geist', '500 40px Geist', '600 40px Geist', '400 40px "Geist Serif"'].map((f) => document.fonts.load(f)));
  const logo = await loadImage('/brand/sayd-logo-light.svg').catch(() => null);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  paintPattern(ctx, W, H, { seed: seedFrom(g.code || `${g.to}${g.from}`) % 997 + 1 });

  const sans = 'Geist, ui-sans-serif, system-ui, sans-serif', serif = '"Geist Serif", Georgia, serif';
  const X = 100, CW = W - 200, PAD = 76, IW = CW - PAD * 2;
  const named = !!g.to.trim(), to = g.to.trim() || 'For you', from = g.from.trim(), message = (g.message ?? '').trim();

  // Measure the card first, so it sits in the middle whatever is on it.
  ctx.font = `400 44px ${serif}`;
  const msgLines = message ? wrap(ctx, `“${message}”`, IW, 4) : [];
  // Long names get smaller, then take two lines.
  const nameSize = fitFont(ctx, to, serif, 132, 76, IW);
  ctx.font = `400 ${nameSize}px ${serif}`;
  const nameLines = wrap(ctx, to, IW, 2);
  const nameH = nameSize + (nameLines.length - 1) * Math.round(nameSize * 1.05);
  const blocks = [46, 92, 34, 14, nameH, 30, 70, msgLines.length ? 56 + msgLines.length * 55 : 0, from ? (message ? 30 : 56) + 32 : 0, g.code ? 64 + 40 + 72 : 0];
  const CH = PAD + blocks.reduce((a, b) => a + b, 0) + 64;
  const Y = Math.round((H - CH) / 2);

  // The card, with a soft shadow so it lifts off the paper.
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
  ctx.fillStyle = C.paper; roundRect(ctx, X, Y, CW, CH, 44); ctx.fill(); ctx.restore();

  let y = Y + 72;
  const L = X + PAD, R = X + CW - PAD;
  ctx.textBaseline = 'top';
  if (logo) { const lh = 46, lw = (logo.width / logo.height) * lh; ctx.drawImage(logo, L, y, lw, lh); }
  ctx.font = `600 26px ${sans}`; const tw = ctx.measureText('Gift').width + 44;
  ctx.fillStyle = C.tagBg; roundRect(ctx, R - tw, y - 4, tw, 54, 27); ctx.fill();
  ctx.fillStyle = C.tagInk; ctx.textBaseline = 'middle'; ctx.fillText('Gift', R - tw + 22, y + 24); ctx.textBaseline = 'top';
  y += 46 + 92;

  ctx.fillStyle = C.muted; ctx.font = `500 34px ${sans}`; ctx.fillText(named ? 'A gift for' : 'A gift', L, y); y += 34 + 14;
  ctx.fillStyle = C.ink; ctx.font = `400 ${nameSize}px ${serif}`;
  nameLines.forEach((line, i) => ctx.fillText(line, L - 4, y + i * Math.round(nameSize * 1.05)));
  y += nameH + 30;

  const pill = `${g.months} months of Sayd Pro`;
  ctx.font = `600 34px ${sans}`; const pw = ctx.measureText(pill).width + 52;
  ctx.fillStyle = C.pill; roundRect(ctx, L, y, pw, 70, 35); ctx.fill();
  ctx.fillStyle = C.pillInk; ctx.textBaseline = 'middle'; ctx.fillText(pill, L + 26, y + 36); ctx.textBaseline = 'top';
  y += 70;

  if (msgLines.length) {
    y += 56; ctx.fillStyle = C.body; ctx.font = `400 44px ${serif}`;
    msgLines.forEach((line, i) => ctx.fillText(line, L, y + i * 55));
    y += msgLines.length * 55;
  }
  if (from) {
    y += message ? 30 : 56;
    ctx.font = `500 32px ${sans}`; ctx.fillStyle = C.muted; ctx.fillText('From ', L, y);
    const fw = ctx.measureText('From ').width; ctx.font = `600 32px ${sans}`; ctx.fillStyle = C.ink;
    ctx.fillText(wrap(ctx, from, IW - fw, 1)[0] ?? from, L + fw, y);
    y += 32;
  }
  if (g.code) {
    y += 64;
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke(); ctx.setLineDash([]);
    y += 40;
    ctx.fillStyle = C.ink; ctx.font = `600 28px ${sans}`; ctx.fillText('Open it in Sayd', L, y + 6);
    ctx.fillStyle = C.muted; ctx.font = `400 26px ${sans}`; ctx.fillText('getsayd.xyz/gift/open', L, y + 44);
    ctx.font = `600 30px ${sans}`; ctx.letterSpacing = '2px';
    const cw = ctx.measureText(g.code).width + 52;
    ctx.fillStyle = '#FFFFFF'; roundRect(ctx, R - cw, y, cw, 72, 18); ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; roundRect(ctx, R - cw + 1, y + 1, cw - 2, 70, 17); ctx.stroke();
    ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.fillText(g.code, R - cw + 26, y + 37); ctx.textBaseline = 'top';
    ctx.letterSpacing = '0px';
  }
  return cv;
}

export const toBlob = (cv: HTMLCanvasElement) => new Promise<Blob>((ok, bad) => cv.toBlob((b) => (b ? ok(b) : bad(new Error('no image'))), 'image/png'));
