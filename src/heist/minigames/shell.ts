import type { GameContext } from '../../core/context';
import type { MinigameKind } from '../../core/types';
import './minigames.css';

export type Outcome = 'success' | 'fail' | 'cancel';
export interface Hint { keys: string[]; text: string }
export interface Minigame {
  readonly kind: MinigameKind;
  readonly title: string; readonly subtitle: string;
  readonly hints: Hint[];
  update(dt: number, io: Io): void;
  draw(g: CanvasRenderingContext2D, w: number, h: number, t: number): void;
}
export type Tone = 'info' | 'good' | 'warn' | 'bad';
/** Input and feedback for a running minigame. Pointer coordinates are canvas pixels in the 760 x 430 design space. */
export interface Io {
  key(code: string): boolean; hit(code: string): boolean;
  readonly mouse: { x: number; y: number; down: boolean; pressed: boolean; moved: boolean; wheel: number; inside: boolean };
  say(text: string, tone?: Tone): void;
  finish(o: Outcome, delay?: number): void;
  shake(px: number): void;
}
export const W = 760, HGT = 430;
export const FONT = "'Roboto Condensed', 'Arial Narrow', sans-serif";
const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
export const THEME = { select: '#a9dcf0', text: '#e9eef2', muted: '#9fb0bd', good: '#8fd694', warn: '#f0c45c', danger: '#f0574a', line: 'rgba(190,208,224,.22)' };
const loadTheme = () => { THEME.select = css('--select', THEME.select); THEME.text = css('--text', THEME.text); THEME.muted = css('--muted', THEME.muted); THEME.good = css('--cash', THEME.good); THEME.warn = css('--warn', THEME.warn); THEME.danger = css('--danger', THEME.danger); };

export interface Runner { readonly kind: MinigameKind | null; start(g: Minigame, tier: number, done: (o: Outcome) => void): void; update(dt: number): void; abort(): void }

/** Mounts one minigame at a time in `ui.overlay`, captures input for it and releases everything when it ends. */
export function createRunner(ctx: GameContext): Runner {
  let game: Minigame | null = null, done: ((o: Outcome) => void) | null = null, root: HTMLElement | null = null, g: CanvasRenderingContext2D | null = null, msg: HTMLElement, panel: HTMLElement, canvas: HTMLCanvasElement;
  let t = 0, ending: { o: Outcome; in: number } | null = null, jolt = 0, off: (() => void)[] = [];
  const held = new Set<string>(), hits = new Set<string>(), mouse = { x: W / 2, y: HGT / 2, down: false, pressed: false, moved: false, wheel: 0, inside: false };
  const io: Io = {
    key: (c) => held.has(c), hit: (c) => hits.has(c), mouse,
    say(text, tone = 'info') { if (msg.textContent !== text || msg.dataset.tone !== tone) { msg.textContent = text; msg.dataset.tone = tone; msg.classList.remove('pop'); void msg.offsetWidth; msg.classList.add('pop'); } },
    finish(o, delay = 0) { if (!ending) ending = { o, in: delay }; },
    shake(px) { jolt = Math.max(jolt, px); },
  };
  const close = (o: Outcome) => {
    const cb = done; off.forEach((f) => f()); off = []; root?.remove(); root = null; game = null; done = null; g = null; ending = null; held.clear(); hits.clear();
    ctx.input.captured = false; ctx.state.player.busy = false; cb?.(o);
  };
  const el = (tag: string, cls: string, text?: string) => { const e = document.createElement(tag); e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  return {
    get kind() { return game?.kind ?? null; },
    start(next, tier, cb) {
      if (game) close('cancel');
      loadTheme(); game = next; done = cb; t = 0; jolt = 0; mouse.down = mouse.pressed = false;
      ctx.input.captured = true; ctx.state.player.busy = true;
      root = el('div', 'hm-root'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', next.title); panel = el('div', 'hm-panel glass');
      const head = el('header', 'hm-head'), pips = el('span', 'hm-pips'); pips.title = `Difficulty ${tier} of 3`; for (let i = 0; i < 3; i++) pips.append(el('i', i < tier ? 'on' : ''));
      head.append(el('h2', '', next.title), el('span', 'hm-sub', next.subtitle), pips);
      canvas = el('canvas', 'hm-canvas') as HTMLCanvasElement; const dpr = Math.min(2, devicePixelRatio || 1); canvas.width = W * dpr; canvas.height = HGT * dpr; g = canvas.getContext('2d')!; g.scale(dpr, dpr);
      msg = el('div', 'hm-msg'); msg.setAttribute('role', 'status');
      const foot = el('footer', 'hm-foot'); for (const h of [...next.hints, { keys: ['Esc'], text: 'Leave' }]) { const s = el('span', 'hm-hint'); for (const k of h.keys) s.append(el('kbd', '', k)); s.append(h.text); if (h.keys[0] === 'Esc') { s.classList.add('hm-exit'); s.addEventListener('click', () => io.finish('cancel')); } foot.append(s); }
      panel.append(head, canvas, msg, foot); root.append(panel); ctx.ui.overlay.append(root);
      const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void, o: AddEventListenerOptions = {}) => { addEventListener(k, f, o); off.push(() => removeEventListener(k, f, o)); };
      // Capture phase: while a lock is being worked, no other panel or shortcut reacts to key presses. Releases still go through.
      on('keydown', (e) => { if (e.metaKey || e.altKey) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { held.add(e.code); hits.add(e.code); } }, { capture: true });
      on('keyup', (e) => held.delete(e.code), { capture: true }); on('blur', () => { held.clear(); mouse.down = false; });
      const track = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); mouse.x = ((e.clientX - r.left) / r.width) * W; mouse.y = ((e.clientY - r.top) / r.height) * HGT; mouse.inside = mouse.x >= 0 && mouse.y >= 0 && mouse.x <= W && mouse.y <= HGT; };
      on('pointermove', (e) => { track(e); mouse.moved = true; }); on('pointerup', (e) => { if (e.button === 0) mouse.down = false; });
      canvas.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; track(e); mouse.down = true; mouse.pressed = true; mouse.moved = true; e.preventDefault(); });
      canvas.addEventListener('wheel', (e) => { mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    },
    update(dt) {
      if (!game || !g || !root) return;
      if (!root.isConnected) ctx.ui.overlay.append(root);
      t += dt;
      if (hits.has('Escape')) io.finish('cancel');
      if (!ending) game.update(dt, io);
      hits.clear(); mouse.pressed = false; mouse.moved = false; mouse.wheel = 0;
      g.clearRect(0, 0, W, HGT); game.draw(g, W, HGT, t);
      jolt *= Math.exp(-dt * 9); panel.style.transform = jolt > 0.2 ? `translate(${(Math.sin(t * 91) * jolt).toFixed(1)}px, ${(Math.cos(t * 77) * jolt * 0.6).toFixed(1)}px)` : '';
      if (ending) { panel.dataset.end = ending.o; ending.in -= dt; if (ending.in <= 0) close(ending.o); }
    },
    abort() { if (game) close('cancel'); },
  };
}

// ---------------------------------------------------------------- drawing helpers

type G = CanvasRenderingContext2D;
export function round(g: G, x: number, y: number, w: number, h: number, r: number) { g.beginPath(); g.roundRect(x, y, w, h, r); }
/** Brushed or turned metal: a multi-stop gradient across the given axis. */
export function metal(g: G, x0: number, y0: number, x1: number, y1: number, tone: 'steel' | 'brass' | 'dark' | 'copper' = 'steel') {
  const s = { steel: ['#59636b', '#c9d2d8', '#8b969e', '#e6edf1', '#6c767e', '#3e464d'], brass: ['#5f4318', '#d9a84a', '#a67628', '#f4d58a', '#8a6120', '#4b3411'], dark: ['#12171c', '#323b43', '#1d242a', '#3e4851', '#151a1f', '#0b0e11'], copper: ['#5a2c14', '#c9764a', '#9a4e28', '#eba883', '#7c3f20', '#42200f'] }[tone];
  const a = g.createLinearGradient(x0, y0, x1, y1); [0, 0.18, 0.42, 0.56, 0.82, 1].forEach((p, i) => a.addColorStop(p, s[i])); return a;
}
export function bar(g: G, x: number, y: number, w: number, h: number, v: number, color: string, label: string) {
  g.fillStyle = 'rgba(8,12,16,.7)'; round(g, x, y, w, h, h / 2); g.fill(); g.strokeStyle = THEME.line; g.lineWidth = 1; g.stroke();
  if (v > 0.01) { g.fillStyle = color; round(g, x + 2, y + 2, Math.max(h - 4, (w - 4) * Math.min(1, v)), h - 4, (h - 4) / 2); g.fill(); }
  g.font = `600 12px ${FONT}`; g.textAlign = 'left'; g.fillStyle = THEME.muted; g.fillText(label, x, y - 6);
}
export function glow(g: G, x: number, y: number, r: number, c: string, a: number) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.globalAlpha = a; g.globalCompositeOperation = 'lighter'; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); }
