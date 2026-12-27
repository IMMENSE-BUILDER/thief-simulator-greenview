/** Rules of the four minigames, free of drawing and input so they can be tested and tuned on their own. */

export type Rng = () => number;
export function seeded(seed: number): Rng { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const toward = (v: number, t: number, step: number) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));

// ---------------------------------------------------------------- pin tumbler

export interface PinState { /** 0 at rest .. 1 fully lifted. */ height: number; /** Height at which the cut meets the shear line. */ target: number; set: boolean; order: number; /** Driver pin length, visual only. */ driver: number }
export type PickEvent = 'set' | 'slip' | 'drop' | 'snap' | 'open' | 'bind';
export const PICK = { basic: { zone: 1, stress: 0.36 }, pro: { zone: 1.55, stress: 0.2 } } as const;
/** Half width of the set window by lock tier. */
export const PIN_ZONE = [0, 0.075, 0.06, 0.048];

export class LockpickModel {
  readonly pins: PinState[];
  readonly zone: number;
  sel = 0; tension = 0; stress = 0; opened = false; broken = false;
  private dwell = 0; private lastBind = -1; private readonly wear: number;
  constructor(tier: number, readonly pro: boolean, private rng: Rng) {
    const n = tier + 2, order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    this.pins = order.map((o) => ({ height: 0, target: 0.4 + rng() * 0.36, set: false, order: o, driver: 0.8 + rng() * 0.35 }));
    const p = pro ? PICK.pro : PICK.basic;
    this.zone = PIN_ZONE[clamp(tier, 1, 3)] * p.zone; this.wear = p.stress;
  }
  /** Index of the pin that is binding under the current tension, or -1. */
  get binding(): number {
    if (this.tension < 0.35) return -1;
    let best = -1;
    this.pins.forEach((p, i) => { if (!p.set && (best < 0 || p.order < this.pins[best].order)) best = i; });
    return best;
  }
  get setCount() { return this.pins.filter((p) => p.set).length; }
  select(i: number) { const n = clamp(i, 0, this.pins.length - 1); if (n !== this.sel) { this.sel = n; this.dwell = 0; } }
  /** `lift` is a rate in -1..1 (keys); `reach` is an absolute height the pick is pushed towards (mouse), overriding `lift`. */
  step(dt: number, holdTension: boolean, lift: number, reach: number | null, on: (e: PickEvent, pin: number) => void): void {
    if (this.opened || this.broken) return;
    this.tension = toward(this.tension, holdTension ? 1 : 0, dt * (holdTension ? 4.5 : 3.5));
    if (this.tension < 0.2 && this.setCount) { this.pins.forEach((p) => { p.set = false; }); on('drop', this.sel); }
    const bind = this.binding;
    if (bind !== this.lastBind) { this.lastBind = bind; if (bind >= 0) on('bind', bind); }
    this.pins.forEach((p, i) => { if (!p.set && i !== this.sel) p.height = toward(p.height, 0, dt * 3); });
    const p = this.pins[this.sel];
    if (p.set) return;
    const stiff = this.sel === bind, up = stiff ? 0.4 : 2.2, before = p.height;
    if (reach !== null) p.height = clamp(p.height + clamp(reach - p.height, -dt * 2.6, dt * up), 0, 1);
    else if (lift) p.height = clamp(p.height + lift * dt * (lift < 0 ? 1.8 : stiff ? up : 1.2), 0, 1);
    else if (!stiff) p.height = toward(p.height, 0, dt * 1.6);
    if (stiff) {
      if (p.height > p.target + this.zone) {
        this.stress = Math.min(1, this.stress + this.wear); p.height = 0; this.dwell = 0;
        // A slip shakes loose the pin that was set last.
        let last = -1; this.pins.forEach((q, i) => { if (q.set && (last < 0 || q.order > this.pins[last].order)) last = i; });
        if (last >= 0 && this.pins.length > 3) this.pins[last].set = false;
        if (this.stress >= 1 - 1e-6) { this.broken = true; on('snap', this.sel); } else on('slip', this.sel);
      } else if (p.height >= p.target - this.zone) {
        // The pin only catches when the lift eases off inside the window: pushing straight through oversets it.
        this.dwell = Math.abs(p.height - before) < 0.16 * dt ? this.dwell + dt : 0;
        if (this.dwell > 0.06) { p.set = true; p.height = p.target; this.dwell = 0; on('set', this.sel); if (this.pins.every((q) => q.set)) { this.opened = true; on('open', this.sel); } }
      } else this.dwell = 0;
    } else if (this.tension > 0.35 && p.height > 0.94) this.stress = Math.min(0.98, this.stress + dt * 0.12);
  }
}

// ---------------------------------------------------------------- glass cut

export type CutEvent = 'scratch' | 'crack' | 'shatter' | 'done';
export const CUT = { bins: 90, band: [0, 0.105, 0.085, 0.066], maxTurn: 2.5 } as const;
export class GlassCutModel {
  readonly done = new Uint8Array(CUT.bins);
  readonly band: number;
  count = 0; integrity = 1; finished = false; shattered = false; /** Last deviation from the line, in circle radii. */ off = 0; fast = false;
  private last: number | null = null; private stage = 0; private scratch = 0; private rate = 0;
  constructor(tier: number) { this.band = CUT.band[clamp(tier, 1, 3)]; }
  get progress() { return this.count / CUT.bins; }
  /** x, y in circle radii from the centre of the cut. */
  step(dt: number, x: number, y: number, down: boolean, on: (e: CutEvent) => void): void {
    if (this.finished || this.shattered) return;
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    this.off = r - 1; this.fast = false;
    if (!down) { this.last = null; this.rate = 0; return; }
    const dev = Math.abs(this.off);
    let turn = 0;
    if (this.last !== null) turn = Math.atan2(Math.sin(a - this.last), Math.cos(a - this.last));
    // Averaged over about a tenth of a second: a mouse may report less often than the game draws.
    this.rate += ((dt > 0 ? Math.abs(turn) / dt : 0) - this.rate) * (1 - Math.exp(-dt * 9)); const rate = this.rate;
    let harm = 0;
    if (dev > this.band) harm = 0.35 + (dev - this.band) * 3.2;
    else if (rate > CUT.maxTurn) { harm = 0.3 + (rate - CUT.maxTurn) * 0.35; this.fast = true; }
    if (harm) {
      this.integrity = Math.max(0, this.integrity - Math.min(harm, 2.2) * dt);
      const s = Math.floor((1 - this.integrity) * 4);
      if (this.integrity <= 0) { this.shattered = true; on('shatter'); return; }
      if (s > this.stage) { this.stage = s; on('crack'); }
    }
    if (dev <= this.band * 1.6) {
      const n = Math.max(1, Math.ceil((Math.abs(turn) / (Math.PI * 2)) * CUT.bins * 1.5));
      for (let i = 0; i <= n; i++) {
        const t = (this.last ?? a) + (turn * i) / n, b = ((Math.floor((t / (Math.PI * 2)) * CUT.bins) % CUT.bins) + CUT.bins) % CUT.bins;
        if (!this.done[b]) { this.done[b] = 1; this.count++; if (++this.scratch % 5 === 0) on('scratch'); }
      }
      if (this.count >= CUT.bins) { this.finished = true; on('done'); }
    }
    this.last = a;
  }
}

// ---------------------------------------------------------------- signal alignment

export type HackEvent = 'beep' | 'lock' | 'done' | 'timeout';
export const HACK = { time: [0, 24, 24, 26], stages: [0, 2, 3, 4], freqTol: [0, 0.16, 0.13, 0.11], phaseTol: [0, 0.07, 0.055, 0.045], drift: [0, 0, 0.025, 0.045], fMin: 1.2, fMax: 5 } as const;
export class HackModel {
  readonly stages: number; readonly limit: number;
  stage = 0; time = 0; freq = 2.4; phase = 0; target = { freq: 3, phase: 0.5 }; hold = 0; finished = false; failed = false;
  private readonly tier: number; private beep = 0; private driftDir = 1;
  constructor(tier: number, private rng: Rng) { this.tier = clamp(tier, 1, 3); this.stages = HACK.stages[this.tier]; this.limit = HACK.time[this.tier]; this.next(); }
  private next() {
    let f = this.freq;
    while (Math.abs(f - this.freq) < 0.7) f = HACK.fMin + 0.3 + this.rng() * (HACK.fMax - HACK.fMin - 0.6);
    this.target = { freq: f, phase: this.rng() }; this.driftDir = this.rng() < 0.5 ? -1 : 1; this.hold = 0;
  }
  get left() { return Math.max(0, this.limit - this.time); }
  get freqErr() { return Math.abs(this.freq - this.target.freq); }
  /** Circular distance, 0..0.5 of a wave. */
  get phaseErr() { const d = Math.abs(this.phase - this.target.phase) % 1; return Math.min(d, 1 - d); }
  get aligned() { return this.freqErr < HACK.freqTol[this.tier] && this.phaseErr < HACK.phaseTol[this.tier]; }
  /** 0..1 for meters and audio. */
  get match() { return clamp(1 - this.freqErr / 1.6, 0, 1) * 0.55 + clamp(1 - this.phaseErr / 0.5, 0, 1) * 0.45 * clamp(1.4 - this.freqErr / 0.8, 0, 1); }
  tune(freq: number, phase: number) { this.freq = clamp(freq, HACK.fMin, HACK.fMax); this.phase = ((phase % 1) + 1) % 1; }
  step(dt: number, on: (e: HackEvent) => void): void {
    if (this.finished || this.failed) return;
    this.time += dt;
    if (this.time >= this.limit) { this.failed = true; on('timeout'); return; }
    this.target.phase = (((this.target.phase + this.driftDir * HACK.drift[this.tier] * dt) % 1) + 1) % 1;
    this.beep -= dt; if (this.beep <= 0) { this.beep = 0.9 - this.match * 0.72; on('beep'); }
    this.hold = this.aligned ? this.hold + dt : Math.max(0, this.hold - dt * 2);
    if (this.hold >= HACK_HOLD) { this.stage++; on('lock'); if (this.stage >= this.stages) { this.finished = true; on('done'); } else this.next(); }
  }
}
export const HACK_HOLD = 0.45;

// ---------------------------------------------------------------- safe dial

export type DialEvent = 'tick' | 'notch' | 'ghost' | 'advance' | 'wrong' | 'lockout' | 'open';
export const DIAL = { size: 100, wheels: [0, 3, 3, 4], tol: [0, 1.6, 1.3, 1.1], ghosts: [0, 0, 1, 2], tries: 3 } as const;
export class SafeModel {
  readonly numbers: number[]; readonly ghosts: number[][];
  /** Number under the index mark. */ pos = 0;
  stage = 0; fails = 0; opened = false; lockedOut = false; travel = 0;
  private readonly tol: number;
  constructor(tier: number, rng: Rng) {
    const t = clamp(tier, 1, 3); this.tol = DIAL.tol[t]; this.numbers = []; this.ghosts = [];
    let prev = 0;
    for (let i = 0; i < DIAL.wheels[t]; i++) { let n = prev; while (Math.abs(wrap(n - prev)) < 14) n = Math.floor(rng() * DIAL.size); this.numbers.push(n); prev = n; const g: number[] = []; while (g.length < DIAL.ghosts[t]) { const v = Math.floor(rng() * DIAL.size); if (Math.abs(wrap(v - n)) > 9 && g.every((q) => Math.abs(wrap(q - v)) > 9)) g.push(v); } this.ghosts.push(g); }
  }
  /** Direction the current wheel must be turned: 1 raises the number (counter-clockwise), -1 lowers it (clockwise). */
  get dir(): 1 | -1 { return this.stage % 2 ? 1 : -1; }
  /** Enough travel in the right direction for the wheel to be picked up. */
  get engaged() { return this.travel >= 12; }
  /** What the drive cam gives away: 1 on the notch, about 0.45 on a ghost, fading within a few numbers. */
  get signal(): number {
    if (!this.engaged || this.stage >= this.numbers.length) return 0;
    const bump = (n: number, w: number) => Math.exp(-((wrap(this.pos - n) / w) ** 2));
    return Math.max(bump(this.numbers[this.stage], 1.5), ...this.ghosts[this.stage].map((g) => bump(g, 1.5) * 0.45), 0);
  }
  turn(delta: number, on: (e: DialEvent) => void): void {
    if (this.opened || this.lockedOut || !delta) return;
    const before = this.pos;
    this.travel = Math.sign(delta) === this.dir ? this.travel + Math.abs(delta) : Math.max(0, this.travel - Math.abs(delta) * 1.5);
    this.pos = (((this.pos + delta) % DIAL.size) + DIAL.size) % DIAL.size;
    const crossed = Math.floor(before + delta) - Math.floor(before);
    for (let i = 0; i < Math.min(4, Math.abs(crossed)); i++) on('tick');
    if (!this.engaged || Math.sign(delta) !== this.dir) return;
    const passes = (n: number) => { const a = wrap(n - before); return delta > 0 ? a > 0 && a <= delta : a < 0 && a >= delta; };
    if (passes(this.numbers[this.stage])) on('notch'); else if (this.ghosts[this.stage].some(passes)) on('ghost');
  }
  commit(on: (e: DialEvent) => void): void {
    if (this.opened || this.lockedOut) return;
    if (this.engaged && Math.abs(wrap(this.pos - this.numbers[this.stage])) <= this.tol) {
      this.stage++; this.travel = 0;
      if (this.stage >= this.numbers.length) { this.opened = true; on('open'); } else on('advance');
      return;
    }
    this.fails++; this.travel = 0;
    if (this.fails >= DIAL.tries) { this.lockedOut = true; on('lockout'); } else on('wrong');
  }
}
/** Signed shortest distance on the dial. */
export const wrap = (d: number) => { const m = ((d % DIAL.size) + DIAL.size) % DIAL.size; return m > DIAL.size / 2 ? m - DIAL.size : m; };
