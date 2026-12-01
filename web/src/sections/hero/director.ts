// Final hero engine (copied from the lab's hero2/director.ts when option 2C was chosen, 4 Nov 2026).
// Demo director for the second round of hero directions.
// It owns timing and input; each hero owns how the words look.
// The demo plays by itself once on screen. Visitors can pick an app, pause, or hold the
// talk control (mouse or finger). No keyboard is ever needed; Space or Enter on a focused
// control is only there for accessibility.
//
// Markup hooks inside the root: [data-hold], [data-pick="id"], [data-autoplay], [data-hint],
// [data-app], [data-send]. State goes to root.dataset.state: idle, listening, editing, done.

export type Del = 'filler' | 'repeat' | 'correction' | 'translate';
export interface Tok { w: string; del?: Del; to?: string; ins?: string; br?: boolean }
export interface Scene { id: string; app: string; toks: Tok[] }

// Mini syntax: {um so} filler, (the the) restart, [Friday no wait] correction, <dey> Pidgin word dropped in translation,
// word=Word replacement, word+, adds punctuation, a trailing | starts a new paragraph.
function parse(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\{([^}]+)\}|\(([^)]+)\)|\[([^\]]+)\]|<([^>]+)>|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const group = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (group) {
      const del: Del = m[1] ? 'filler' : m[2] ? 'repeat' : m[3] ? 'correction' : 'translate';
      group.split(/\s+/).forEach((w) => out.push({ w, del }));
      continue;
    }
    let raw = m[5];
    const t: Tok = { w: raw };
    if (raw.endsWith('|')) { t.br = true; raw = raw.slice(0, -1); }
    const plus = raw.match(/^(.*?)\+(.+)$/);
    if (plus) { raw = plus[1]; t.ins = plus[2]; }
    const eq = raw.match(/^(.*?)=(.+)$/);
    if (eq) { raw = eq[1]; t.to = eq[2]; }
    t.w = raw;
    out.push(t);
  }
  return out;
}

export const SCENES: Scene[] = [
  { id: 'email', app: 'Gmail', toks: parse("{um} hi=Hi Tolu+,| {so uh} just=Just checking we're still on for [Friday no wait] Thursday at 2+. {and um} can=Can you bring the signed contract+?") },
  { id: 'slack', app: 'Slack', toks: parse("{so} the=The build is {uh} failing on main+. (I think it's the um the) I think it's the auth test+, can someone take a look+?") },
  { id: 'cursor', app: 'Cursor', toks: parse("{okay so} make=Make the (the) pricing toggle remember the yearly choice {like} after a refresh+.") },
];

// Pidgin or mixed speech in, standard English out (Translate mode).
export const PIDGIN: Scene = { id: 'whatsapp', app: 'WhatsApp', toks: parse("abeg=Please tell the team <say> the launch go=will shift=move to Monday+. {ehn} we=We're still <dey> wait=waiting for legal+.") };

const SCENE_LIST = SCENES;
export const REASON: Record<string, string> = {
  filler: 'Filler word, taken out.',
  repeat: 'You restarted the sentence, so the first try is dropped.',
  correction: 'You corrected yourself, so Sayd keeps what you meant.',
  translate: 'Translated from Pidgin into standard English.',
  cap: 'Start of a sentence, so it gets a capital.',
  ins: 'Punctuation you would have typed.',
  to: 'Written the way it should be spelled.',
};

export const isCap = (t: Tok) => !!t.to && t.to.toLowerCase() === t.w.toLowerCase();

export function cleanText(s: Scene) {
  let out = '';
  s.toks.forEach((t) => {
    if (t.del) return;
    out += (t.to ?? t.w) + (t.ins ?? '');
    out += t.br ? '\n\n' : ' ';
  });
  return out.trim();
}

// Types text into elements. Returns how long it takes, in ms.
export function typeInto(els: HTMLElement[], text: string, fast: boolean, later: (ms: number, fn: () => void) => void) {
  if (fast) { els.forEach((e) => (e.textContent = text)); return 0; }
  const step = Math.max(10, Math.min(24, 900 / text.length));
  let i = 0;
  const tick = () => {
    i = Math.min(text.length, i + 2);
    els.forEach((e) => (e.textContent = text.slice(0, i)));
    if (i < text.length) later(step, tick);
  };
  tick();
  return Math.ceil(text.length / 2) * step;
}

export interface Ctx { fast: boolean; later: (ms: number, fn: () => void) => void; by: 'auto' | 'user' }
export interface Hooks {
  reset(scene: Scene, ctx: Ctx): void;
  word(t: Tok, i: number, scene: Scene, ctx: Ctx): void;
  edit(scene: Scene, ctx: Ctx): number; // ms until the result is finished
  rest?(scene: Scene, ctx: Ctx): void;  // called when the finished result has been shown for a while
}

const isTouch = () =>
  new URLSearchParams(location.search).get('touch') === '1' ||
  matchMedia('(hover: none) and (pointer: coarse)').matches;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function direct(root: HTMLElement, hooks: Hooks, opts: { wordMs?: number; scenes?: Scene[]; restMs?: number } = {}) {
  const SCENES = opts.scenes ?? SCENE_LIST;
  const restMs = opts.restMs ?? 2600;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => [...root.querySelectorAll<T>(s)];
  const wordMs = opts.wordMs ?? 150;
  let timers: number[] = [];
  let idx = -1;
  let scene = SCENES[0];
  let shown = 0;
  let by: 'auto' | 'user' = 'auto';
  let startedAt = 0;
  let playing = !reduced();
  let onScreen = false;
  let loop = 0;
  let resume = 0;

  const later = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, ms)); };
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const ctx = (fast = false): Ctx => ({ fast, later, by });
  const set = (s: string) => (root.dataset.state = s);
  const state = () => root.dataset.state;
  const hint = (t: string) => $('[data-hint]').forEach((h) => (h.textContent = t));
  const touch = () => root.dataset.touch === '1';
  const idleHint = () => hint(touch() ? 'Tap an app to see another example.' : 'Click an app to see another example.');
  root.dataset.touch = isTouch() ? '1' : '0';
  addEventListener('touchstart', () => { root.dataset.touch = '1'; }, { once: true, passive: true });

  function pick(s: Scene) {
    scene = s;
    idx = SCENES.indexOf(s);
    root.dataset.scene = s.id;
    $('[data-app]').forEach((n) => (n.textContent = s.app));
    $('[data-pick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === s.id)));
  }

  function start(who: 'auto' | 'user', s?: Scene) {
    clear();
    window.clearTimeout(loop);
    by = who;
    root.dataset.pressed = who === 'user' ? '1' : '0';
    pick(s ?? SCENES[(idx + 1) % SCENES.length]);
    set('listening');
    startedAt = performance.now();
    shown = 0;
    hooks.reset(scene, ctx());
    hint(who === 'user' ? 'Listening. Let go when you finish.' : `Listening in ${scene.app}.`);
    const next = () => {
      if (state() !== 'listening') return;
      if (shown >= scene.toks.length) { if (by === 'auto') later(450, finish); else later(1600, finish); return; }
      hooks.word(scene.toks[shown], shown, scene, ctx());
      shown++;
      later(wordMs, next);
    };
    next();
  }

  function release() {
    if (root.dataset.pressed !== '1') return;
    root.dataset.pressed = '0';
    if (state() !== 'listening' || by !== 'user') return;
    if (performance.now() - startedAt < 450 && shown < 4) {
      clear();
      set('idle');
      hooks.reset(scene, ctx());
      hint('Keep holding while you talk.');
      later(1800, () => { idleHint(); scheduleResume(); });
      return;
    }
    finish();
  }

  function finish() {
    if (state() !== 'listening') return;
    clear();
    root.dataset.pressed = '0';
    while (shown < scene.toks.length) { hooks.word(scene.toks[shown], shown, scene, ctx(true)); shown++; }
    set('editing');
    hint('Editing what you said.');
    const ms = hooks.edit(scene, ctx(reduced()));
    later(ms, () => {
      set('done');
      hint(`Pasted into ${scene.app}.`);
      later(restMs, () => {
        hooks.rest?.(scene, ctx());
        if (by === 'auto') queue(1400); else { idleHint(); scheduleResume(); }
      });
    });
  }

  function queue(ms: number) {
    window.clearTimeout(loop);
    if (!playing || !onScreen) return;
    loop = window.setTimeout(() => {
      if (playing && onScreen && state() !== 'listening' && state() !== 'editing') start('auto');
    }, ms);
  }
  function scheduleResume() {
    window.clearTimeout(resume);
    resume = window.setTimeout(() => { by = 'auto'; queue(0); }, 6000);
  }

  // Play and pause
  const paint = () => {
    root.dataset.auto = playing ? 'playing' : 'paused';
    $('[data-autoplay]').forEach((b) => {
      b.setAttribute('aria-pressed', String(!playing));
      b.setAttribute('aria-label', playing ? 'Pause the demo' : 'Play the demo');
      const l = b.querySelector('[data-label]');
      if (l) l.textContent = playing ? 'Pause' : 'Play';
    });
  };
  $('[data-autoplay]').forEach((b) => b.addEventListener('click', () => {
    playing = !playing; paint();
    if (playing) queue(150); else window.clearTimeout(loop);
  }));

  // Apps
  $('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    const s = SCENES.find((x) => x.id === b.dataset.pick);
    if (!s) return;
    window.clearTimeout(resume);
    start('auto', s);
  }));

  // Hold to talk, with a mouse or a finger
  $('[data-hold]').forEach((h) => {
    h.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      window.clearTimeout(resume);
      start('user');
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => h.addEventListener(ev, release));
    h.addEventListener('contextmenu', (e) => e.preventDefault());
    h.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start('user'); } });
    h.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') release(); });
  });
  addEventListener('blur', release);

  // Phones: send the download link to the visitor's computer
  $('[data-send]').forEach((b) => b.addEventListener('click', async () => {
    const url = 'https://getsayd.xyz/download';
    try { if (navigator.share) { await navigator.share({ title: 'Sayd for Mac, Windows and iPhone', url }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(url); const was = b.innerHTML; b.textContent = 'Link copied'; setTimeout(() => (b.innerHTML = was), 1800); } catch {}
  }));

  new IntersectionObserver((es) => {
    onScreen = es.some((e) => e.isIntersecting);
    if (onScreen && by === 'auto' && state() !== 'listening' && state() !== 'editing') queue(state() === 'idle' ? 600 : 1200);
    if (!onScreen) window.clearTimeout(loop);
  }, { threshold: 0.3 }).observe(root);

  paint();
  pick(SCENES[0]);
  idx = -1;
  set('idle');
  idleHint();
  hooks.reset(SCENES[0], ctx(true));
  if (reduced()) {
    // Show the first example finished; it plays only when asked.
    SCENES[0].toks.forEach((t, i) => hooks.word(t, i, SCENES[0], ctx(true)));
    hooks.edit(SCENES[0], ctx(true));
    set('done');
  }
}
