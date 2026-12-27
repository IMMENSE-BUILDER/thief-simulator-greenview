/** Offline synthesis: every sound is rendered once into a buffer, then played back many times. */
export type Rnd = () => number;
export function mulberry(seed: number): Rnd {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
type Range = number | [from: number, to: number];
const lerpR = (r: Range, k: number) => (typeof r === 'number' ? r : r[0] * Math.pow(r[1] / r[0], k));

export interface NoiseOpts { t?: number; dur: number; amp?: number; attack?: number; /** Exponential decay time constant in seconds; omit to hold. */ decay?: number; type?: 'lp' | 'bp' | 'hp'; f?: Range; q?: number; /** Chance per sample of a grain instead of a continuous hiss. */ grain?: number }
export interface ToneOpts { t?: number; dur: number; f: Range; amp?: number; attack?: number; decay?: number; wave?: 'sine' | 'saw' | 'square' | 'tri'; vib?: [rate: number, depth: number]; fm?: [ratio: number, index: number] }
export type Mode = [freq: number, decay: number, amp: number];

export class Synth {
  readonly out: Float32Array;
  constructor(sec: number, readonly sr: number, readonly rnd: Rnd) { this.out = new Float32Array(Math.ceil(sec * sr)); }
  vary(v: number, by = 0.08) { return v * (1 + (this.rnd() * 2 - 1) * by); }

  private each(t: number, dur: number, attack: number, decay: number | undefined, fn: (k: number, time: number, i: number) => number) {
    const { out, sr } = this, i0 = Math.max(0, Math.round(t * sr)), n = Math.round(dur * sr), rel = Math.min(n * 0.3, sr * 0.012);
    for (let i = 0; i < n && i0 + i < out.length; i++) {
      const time = i / sr;
      let e = attack > 0 ? Math.min(1, time / attack) : 1;
      if (decay) e *= Math.exp(-Math.max(0, time - attack) / decay);
      if (i > n - rel) e *= (n - i) / rel;
      out[i0 + i] += e * fn(i / n, time, i);
    }
  }
  /** Filtered noise burst with an optional cutoff sweep. */
  noise(o: NoiseOpts): this {
    let a = 0, b = 0;
    const { sr, rnd } = this, k = 1 / (o.q ?? 0.8), amp = o.amp ?? 1, type = o.type ?? 'lp', f = o.f ?? 8000;
    this.each(o.t ?? 0, o.dur, o.attack ?? 0.001, o.decay, (p) => {
      const x = o.grain ? (rnd() < o.grain ? (rnd() * 2 - 1) * 5 : 0) : rnd() * 2 - 1;
      const g = Math.tan(Math.PI * Math.min(0.45, lerpR(f, p) / sr)), v3 = x - b, a1 = 1 / (1 + g * (g + k));
      const v1 = a1 * a + g * a1 * v3, v2 = b + g * v1;
      a = 2 * v1 - a; b = 2 * v2 - b;
      return amp * (type === 'lp' ? v2 : type === 'bp' ? v1 * k : x - k * v1 - v2);
    });
    return this;
  }
  tone(o: ToneOpts): this {
    let ph = 0, mp = 0;
    const { sr } = this, amp = o.amp ?? 1, wave = o.wave ?? 'sine';
    this.each(o.t ?? 0, o.dur, o.attack ?? 0.002, o.decay, (p, time) => {
      let f = lerpR(o.f, p);
      if (o.vib) f *= 1 + Math.sin(time * o.vib[0] * Math.PI * 2) * o.vib[1];
      ph += f / sr;
      const c = ph % 1;
      if (o.fm) { mp += (f * o.fm[0]) / sr; return amp * Math.sin(2 * Math.PI * ph + o.fm[1] * Math.sin(2 * Math.PI * mp)); }
      return amp * (wave === 'sine' ? Math.sin(2 * Math.PI * c) : wave === 'saw' ? c * 2 - 1 : wave === 'square' ? (c < 0.5 ? 0.7 : -0.7) : Math.abs(c * 4 - 2) - 1);
    });
    return this;
  }
  /** Struck object: a bank of decaying sines. */
  modal(t: number, modes: Mode[], amp = 1): this {
    for (const [f, d, a] of modes) if (f < this.sr * 0.45) this.tone({ t, dur: Math.min(d * 7, this.out.length / this.sr - t), f, decay: d, amp: amp * a, attack: 0.0006 });
    return this;
  }
  /** Buzzing throat through resonant formants; good enough for grunts, barks and shouts. */
  voice(o: { t?: number; dur: number; f0: [number, number, number]; formants: [f: number, q: number, amp: number][]; amp?: number; breath?: number; rough?: number; attack?: number }): this {
    const { sr, rnd } = this, amp = o.amp ?? 1, st = o.formants.map(() => [0, 0]);
    let ph = 0, jit = 0;
    this.each(o.t ?? 0, o.dur, o.attack ?? 0.015, undefined, (p) => {
      const f0 = p < 0.4 ? o.f0[0] + (o.f0[1] - o.f0[0]) * (p / 0.4) : o.f0[1] + (o.f0[2] - o.f0[1]) * ((p - 0.4) / 0.6);
      jit += (rnd() * 2 - 1 - jit) * 0.02;
      ph = (ph + (f0 * (1 + jit * (o.rough ?? 0.1) * 6)) / sr) % 1;
      const src = (ph < 0.35 ? Math.sin((Math.PI * ph) / 0.35) : -0.35) + (rnd() * 2 - 1) * (o.breath ?? 0.08);
      let y = 0;
      for (let i = 0; i < st.length; i++) {
        const [f, q, a] = o.formants[i], s = st[i], g = Math.tan((Math.PI * f) / sr), k = 1 / q, v3 = src - s[1], a1 = 1 / (1 + g * (g + k)), v1 = a1 * s[0] + g * a1 * v3, v2 = s[1] + g * v1;
        s[0] = 2 * v1 - s[0]; s[1] = 2 * v2 - s[1];
        y += v1 * k * a;
      }
      return amp * y * Math.sin(Math.PI * Math.min(1, p * 1.02 + 0.08) ** 0.8);
    });
    return this;
  }
  drive(k: number): this { const n = Math.tanh(k); for (let i = 0; i < this.out.length; i++) this.out[i] = Math.tanh(this.out[i] * k) / n; return this; }
  /** Remove DC, fade the edges and scale to a peak. */
  finish(peak = 0.9, fade = true): Float32Array {
    const o = this.out, n = o.length;
    let px = 0, py = 0;
    // A loop runs through the filter once beforehand, so its first sample continues from its last.
    if (!fade) for (let i = 0; i < n; i++) { py = o[i] - px + 0.9985 * py; px = o[i]; }
    for (let i = 0; i < n; i++) { const y = o[i] - px + 0.9985 * py; px = o[i]; py = y; o[i] = y; }
    return normalize(o, peak, fade ? Math.round(this.sr * 0.004) : 0);
  }
  /** Fold the last `xf` seconds over the start so the buffer repeats without a seam. */
  seamless(xf: number, peak = 0.8): Float32Array {
    const n = Math.round(xf * this.sr), len = this.out.length - n, r = this.out.slice(0, len);
    for (let i = 0; i < n; i++) { const k = i / n; r[i] = this.out[i] * Math.sqrt(k) + this.out[len + i] * Math.sqrt(1 - k); }
    return normalize(r, peak, 0);
  }
}
function normalize(o: Float32Array, peak: number, fade: number): Float32Array {
  let m = 1e-6;
  for (let i = 0; i < o.length; i++) m = Math.max(m, Math.abs(o[i]));
  const g = peak / m;
  for (let i = 0; i < o.length; i++) o[i] *= g * (fade ? Math.min(1, (o.length - 1 - i) / fade) : 1);
  return o;
}
