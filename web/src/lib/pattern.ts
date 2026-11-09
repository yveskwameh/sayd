// The Sayd pattern, "Spoken rings" (Yves picked it, 9 Nov 2026): sound rings drawn as lines of words.
// Square tiles each hold three quarter rings from two opposite corners; the tiles are turned at random
// so the rings flow into each other. Every quarter ring is filled with whole words that stop half a gap
// short of the tile edge, so where two tiles meet the line of words carries straight on. The tiles repeat
// every `period` tiles, so the pattern also works as a repeating background with no seam.
// The same segments feed the canvas (the gift image) and SVG (the site), so both look identical.

export const PATTERN = {
  bg: '#13301F',
  word: 'rgba(238,246,240,.12)',
  lit: '#4ADE80',
};

export interface Word { cx: number; cy: number; r: number; a1: number; a2: number; lit: boolean }

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** A number from any text, so the same gift always draws the same pattern. */
export function seedFrom(text: string) { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

export interface PatternOptions { size?: number; stroke?: number; period?: number; seed?: number; litShare?: number }

/** The words that cover a w x h area, as arcs (angles in radians, clockwise from +x). */
export function spokenRings(w: number, h: number, o: PatternOptions = {}): { words: Word[]; stroke: number } {
  const s = o.size ?? 168, sw = o.stroke ?? 9, period = o.period ?? 8, seed = o.seed ?? 11, litShare = o.litShare ?? 0.07;
  const r0 = rng(seed);
  const flips = Array.from({ length: period * period }, () => r0() < 0.5);
  const r = rng(seed * 7 + 1);
  // Whole words for one quarter ring of length L, with half a gap at each end.
  const lay = (L: number) => {
    const gap = sw * 1.5, lens: number[] = []; let t = 0;
    while (lens.length < 40) { const wl = sw * (1.4 + Math.floor(r() * 4) * 1.3); if (t + wl + gap > L && lens.length) break; lens.push(wl); t += wl + gap; }
    const k = L / t; let p = (gap * k) / 2; const out: [number, number][] = [];
    for (const wl of lens) { out.push([p, p + wl * k]); p += (wl + gap) * k; }
    return out;
  };
  const cache = new Map<string, [[number, number], boolean][]>();
  const words: Word[] = [];
  // Radii 0.34 to 0.66 of the tile, so the rings from a tile's two corners never touch.
  const radii = [0.34, 0.5, 0.66];
  for (let ty = 0, j = 0; ty < h; ty += s, j++) for (let tx = 0, i = 0; tx < w; tx += s, i++) {
    const pi = i % period, pj = j % period, flip = flips[pj * period + pi];
    const corners: [number, number, number][] = flip ? [[tx, ty, 0], [tx + s, ty + s, 180]] : [[tx + s, ty, 90], [tx, ty + s, 270]];
    corners.forEach(([cx, cy, deg], ci) => radii.forEach((k, ki) => {
      const rad = s * k, L = (Math.PI / 2) * rad, key = `${pi},${pj},${ci},${ki}`;
      if (!cache.has(key)) cache.set(key, lay(L).map((seg) => [seg, r() < litShare]));
      const a0 = (deg * Math.PI) / 180;
      // Round caps add half the stroke at each end, so the arc itself is that much shorter.
      for (const [[p1, p2], lit] of cache.get(key)!) {
        const a1 = a0 + p1 / rad + sw / 2 / rad, a2 = a0 + p2 / rad - sw / 2 / rad;
        words.push({ cx, cy, r: rad, a1, a2: Math.max(a1, a2), lit });
      }
    }));
  }
  return { words, stroke: sw };
}

/** Paints the pattern on a canvas (fills the background too). */
export function paintPattern(ctx: CanvasRenderingContext2D, w: number, h: number, o: PatternOptions = {}) {
  const { words, stroke } = spokenRings(w, h, o);
  ctx.fillStyle = PATTERN.bg; ctx.fillRect(0, 0, w, h);
  ctx.lineWidth = stroke; ctx.lineCap = 'round';
  for (const lit of [false, true]) {
    ctx.strokeStyle = lit ? PATTERN.lit : PATTERN.word;
    ctx.beginPath();
    for (const wd of words) if (wd.lit === lit) { ctx.moveTo(wd.cx + wd.r * Math.cos(wd.a1), wd.cy + wd.r * Math.sin(wd.a1)); ctx.arc(wd.cx, wd.cy, wd.r, wd.a1, wd.a2); }
    ctx.stroke();
  }
}

/** The pattern as SVG markup, for pages and brand files. */
export function patternSvg(w: number, h: number, o: PatternOptions = {}) {
  const { words, stroke } = spokenRings(w, h, o);
  const path = (lit: boolean) => words.filter((wd) => wd.lit === lit).map((wd) => {
    const x1 = wd.cx + wd.r * Math.cos(wd.a1), y1 = wd.cy + wd.r * Math.sin(wd.a1);
    const x2 = wd.cx + wd.r * Math.cos(wd.a2), y2 = wd.cy + wd.r * Math.sin(wd.a2);
    return `M${x1.toFixed(1)} ${y1.toFixed(1)}A${wd.r.toFixed(1)} ${wd.r.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${PATTERN.bg}"/><g fill="none" stroke-linecap="round" stroke-width="${stroke}"><path stroke="${PATTERN.word}" d="${path(false)}"/><path stroke="${PATTERN.lit}" d="${path(true)}"/></g></svg>`;
}
