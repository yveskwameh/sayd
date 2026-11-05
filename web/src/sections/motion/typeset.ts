// Shared motion for the whole site: words as blocks that drop in, filler that falls out, and lines
// that set, then re-set in place when a style changes (words that stay keep their spot, new ones drop
// in green). See web/DESIGN-RULES.md.
//
// Rule for every section: a card whose content changes is only as tall as its content needs, and its
// height always animates (use smoothHeight below). It never runs past the screen, never leaves a big
// empty area and never jumps.

export type Tok = string; // a word, or '\n' for a line break

/** Result text (with [[marks]] and \n) as tokens. */
export const toks = (t: string): Tok[] =>
  t.replace(/\[\[|\]\]/g, '').split(/(\n)/).flatMap((p) => (p === '\n' ? ['\n'] : p.split(/\s+/).filter(Boolean)));

/** Spoken line ("{um} so we...") as words with a filler flag. */
export const spoken = (s: string) => s.split(/\s+/).map((w) => ({ w: w.replace(/[{}]/g, ''), f: /^\{.*\}$/.test(w) }));

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A cancellable timeline, so a section can stop, restart or hand over to the visitor at any moment. */
export function timeline() {
  let ids: number[] = [];
  return {
    later(ms: number, fn: () => void) { ids.push(window.setTimeout(fn, ms)); },
    clear() { ids.forEach(clearTimeout); ids = []; },
  };
}

const EASE = 'cubic-bezier(.2,.8,.2,1)';

export class Line {
  el: HTMLElement;
  cur: Tok[] = [];
  nodes: HTMLElement[] = [];
  constructor(el: HTMLElement) { this.el = el; }

  private make(t: Tok) {
    const s = document.createElement('span');
    if (t === '\n') s.className = 'brk';
    else { s.className = 'wd'; s.textContent = t; }
    return s;
  }

  /** Show tokens straight away, already set. */
  show(next: Tok[]) {
    this.el.dataset.mode = 'set';
    this.nodes = next.map((t) => this.make(t));
    this.el.replaceChildren(...this.nodes);
    this.cur = next.slice();
  }

  /** Spoken words drop in as blocks, filler falls out, the rest close up and set. Returns ms taken. */
  dictate(words: { w: string; f: boolean }[], later: (ms: number, fn: () => void) => void, step = 85) {
    this.el.dataset.mode = 'blocks';
    this.el.replaceChildren();
    this.nodes = [];
    words.forEach((x, i) => later(i * step, () => {
      const s = this.make(x.w);
      s.classList.add('drop');
      if (x.f) s.classList.add('f');
      s.style.setProperty('--r', `${((i * 37) % 7) - 3}deg`);
      this.el.append(s);
      this.nodes.push(s);
    }));
    const spoke = words.length * step + 450;
    later(spoke, () => this.nodes.filter((n) => n.classList.contains('f')).forEach((n, k) => setTimeout(() => n.classList.add('fall'), k * 70)));
    const fell = spoke + words.filter((x) => x.f).length * 70 + 520;
    later(fell, () => this.flip(() => {
      this.nodes.filter((n) => n.classList.contains('f')).forEach((n) => n.remove());
      this.nodes = this.nodes.filter((n) => n.isConnected);
      this.nodes.forEach((n) => n.classList.remove('drop'));
    }));
    later(fell + 560, () => this.flip(() => { this.el.dataset.mode = 'set'; }));
    later(fell + 600, () => { this.cur = this.nodes.map((n) => n.textContent!); });
    return fell + 1100;
  }

  /** Move kept nodes smoothly to where they land after `change`. */
  private flip(change: () => void, keep: HTMLElement[] = this.nodes) {
    const before = new Map(keep.map((n) => [n, n.getBoundingClientRect()]));
    change();
    keep.forEach((n) => {
      const a = before.get(n);
      if (!a || !n.isConnected) return;
      const b = n.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < .5 && Math.abs(dy) < .5) return;
      // Words that stay on their line slide along it. Words that move to another line would cross
      // over the others, so they fade into their new place instead.
      if (Math.abs(dy) > 4) n.animate([{ opacity: 0, translate: '0 -.25em' }, { opacity: 1, translate: '0 0' }], { duration: 260, delay: 300, easing: EASE, fill: 'backwards' }); // waits for the slides, so it never lands on a moving word
      else n.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], { duration: 520, easing: EASE });
    });
  }

  /** Re-set the line to `next` in three beats: words that change fade out where they are, the words
   *  that stay slide into their new places, then the new words drop in green. Nothing overlaps. */
  reset(next: Tok[], instant = false) {
    if (instant || reduced() || !this.nodes.length) { this.show(next); return; }
    this.el.dataset.mode = 'set';
    const prev = this.cur, n = prev.length, m = next.length;
    const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let a = n - 1; a >= 0; a--) for (let b = m - 1; b >= 0; b--) L[a][b] = prev[a] === next[b] ? L[a + 1][b + 1] + 1 : Math.max(L[a + 1][b], L[a][b + 1]);
    const map = new Map<number, number>(); // next index -> prev index
    for (let a = 0, b = 0; a < n && b < m;) { if (prev[a] === next[b]) { map.set(b, a); a++; b++; } else if (L[a + 1][b] >= L[a][b + 1]) a++; else b++; }
    const kept = new Set(map.values());
    const old = this.nodes;
    const gone = old.filter((_, i) => !kept.has(i));
    gone.forEach((g) => g.classList.add('gone'));
    let k = 0;
    const nodes = next.map((t, j) => {
      if (map.has(j)) return old[map.get(j)!];
      const s = this.make(t);
      if (t !== '\n') {
        s.classList.add('in', 'new');
        s.style.animationDelay = `${170 + (k++) * 30}ms`;
        setTimeout(() => s.classList.remove('new'), 1900);
      }
      return s;
    });
    this.nodes = nodes;
    this.cur = next.slice();
    const keptNodes = nodes.filter((x) => !x.classList.contains('in'));
    setTimeout(() => {
      if (this.nodes !== nodes) return; // a newer reset took over
      this.flip(() => this.el.replaceChildren(...nodes), keptNodes);
    }, 150);
  }
}

/** A card that is always exactly as tall as its content, with every height change animated.
 *  `outer` clips and animates; `inner` holds the content and sets the size. */
export function smoothHeight(outer: HTMLElement, inner: HTMLElement, ms = 450) {
  outer.style.overflow = 'hidden';
  const set = (animate: boolean) => {
    outer.style.transition = animate && !reduced() ? `height ${ms}ms cubic-bezier(.2, .8, .2, 1)` : 'none';
    outer.style.height = `${inner.offsetHeight}px`;
  };
  set(false);
  new ResizeObserver(() => set(true)).observe(inner);
  document.fonts?.ready.then(() => set(false));
}
