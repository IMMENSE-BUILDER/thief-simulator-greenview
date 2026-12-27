import type { LoopId } from '../core/types';
import { mulberry, Synth } from './dsp';

export type AnyLoop = LoopId | 'tension_low' | 'tension_high' | 'hideout';
export interface LoopDef { gain: number; reach?: number; bus: 'ambience' | 'sfx' | 'music'; /** Pitch shifts with movement toward the listener. */ doppler?: boolean; make(sr: number): Float32Array }

const synth = (sec: number, sr: number, seed: number) => new Synth(sec, sr, mulberry(seed));
/** Slow wandering value built from whole cycles, so it meets itself at the loop point. */
const drift = (dur: number, seed: number) => { const r = mulberry(seed), p = [1, 2, 3, 5].map((n) => [n, r() * 6.28, 1 / n]); return (t: number) => p.reduce((s, [n, o, a]) => s + Math.sin((t / dur) * n * 2 * Math.PI + o) * a, 0) / 2; };

export const LOOPS: Record<AnyLoop, LoopDef> = {
  crickets: { gain: 0.16, bus: 'ambience', make(sr) {
    const D = 9, s = synth(D, sr, 5), o = s.out;
    // Each insect: [pitch, chirps in the loop, pulses per chirp, pulse rate, level, offset]
    const bugs = [[4350, 14, 3, 31, 1, 0], [4720, 11, 4, 28, 0.55, 0.31], [3980, 9, 3, 26, 0.4, 0.17], [5150, 17, 2, 36, 0.28, 0.4]];
    for (const [f, n, pulses, rate, a, off] of bugs) for (let c = 0; c < n; c++) for (let p = 0; p < pulses; p++) {
      const t0 = ((c + off) / n) * D + p / rate, len = 0.62 / rate, i0 = Math.round(t0 * sr);
      for (let i = 0; i < len * sr; i++) o[(i0 + i) % o.length] += a * Math.sin(Math.PI * (i / (len * sr))) * Math.sin((2 * Math.PI * f * i) / sr) * (0.85 + 0.15 * Math.sin(c * 1.7));
    }
    const trill = drift(D, 9), F = Math.round(6900 * D) / D;
    for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] += 0.07 * (0.6 + 0.4 * trill(t)) * Math.sin(2 * Math.PI * F * t) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 52 * t)); }
    return s.finish(0.7, false);
  } },
  birds: { gain: 0.26, bus: 'ambience', make(sr) {
    const D = 14, s = synth(D, sr, 21), r = s.rnd;
    for (let b = 0; b < 15; b++) {
      const t0 = r() * (D - 1.4), base = 2300 + r() * 2600, far = 0.25 + r() * 0.75, kind = Math.floor(r() * 3), notes = kind === 0 ? 3 : kind === 1 ? 7 : 2;
      for (let n = 0; n < notes; n++) {
        const d = kind === 1 ? 0.06 : 0.13 + r() * 0.07, up = kind === 0 ? n % 2 === 0 : kind === 1;
        s.tone({ t: t0 + n * (kind === 1 ? 0.085 : 0.21), dur: d, f: up ? [base, base * 1.32] : [base * 1.38, base * 0.92], amp: far * 0.6, attack: 0.012, fm: kind === 2 ? [0.02, 3] : undefined });
      }
    }
    return s.finish(0.7, false);
  } },
  wind: { gain: 0.3, bus: 'ambience', make(sr) {
    const D = 12, s = synth(D + 1, sr, 33), g = drift(D, 3), g2 = drift(D, 8);
    s.noise({ dur: D + 1, type: 'bp', f: 300, q: 0.45, attack: 0 });
    const hiss = synth(D + 1, sr, 34); hiss.noise({ dur: D + 1, type: 'bp', f: 2600, q: 0.5, attack: 0 });
    for (let i = 0; i < s.out.length; i++) { const t = i / sr; s.out[i] = s.out[i] * (0.55 + 0.4 * g(t)) + hiss.out[i] * 0.12 * Math.max(0, 0.4 + 0.6 * g2(t)); }
    return s.seamless(1, 0.7);
  } },
  engine: { gain: 0.6, reach: 11, bus: 'sfx', make(sr) {
    // One second of a rough V8 at idle: firing pulses with small fixed irregularities, all on whole cycles.
    const D = 1, F = 44, s = synth(D, sr, 41), o = s.out, r = s.rnd, irregular = Array.from({ length: F }, () => 0.8 + r() * 0.4);
    let lp = 0, hp = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < o.length; i++) {
      const c = (i / sr) * F, k = Math.floor(c) % F, p = c % 1, pulse = Math.exp(-p * 7) * Math.sin(p * Math.PI * 5) * irregular[k];
      lp += (pulse + (r() - 0.5) * 0.25 * Math.exp(-p * 4) - lp) * 0.34;
      // Exhaust rasp sits above the firing note so small speakers still carry the engine.
      hp += (lp - hp) * 0.045;
      if (pass) o[i] = lp + 2.8 * (lp - hp) + 0.16 * Math.sin(2 * Math.PI * (F / 2) * (i / sr)) + 0.12 * Math.sin(2 * Math.PI * F * 3 * (i / sr));
    }
    s.drive(1.6);
    return s.finish(0.8, false);
  } },
  siren: { gain: 0.42, reach: 34, bus: 'sfx', doppler: true, make(sr) {
    const D = 4.6, s = synth(D, sr, 51), o = s.out, curve = (k: number) => 620 + 830 * (k < 0.42 ? Math.sin((k / 0.42) * Math.PI / 2) : Math.cos(((k - 0.42) / 0.58) * Math.PI / 2) ** 0.9);
    let total = 0;
    for (let i = 0; i < o.length; i++) total += curve(i / o.length) / sr;
    const fix = Math.round(total) / total;
    let ph = 0;
    for (let i = 0; i < o.length; i++) { ph += (curve(i / o.length) * fix) / sr; const c = 2 * Math.PI * ph; o[i] = Math.sin(c) + 0.5 * Math.sin(3 * c) + 0.24 * Math.sin(5 * c) + 0.12 * Math.sin(2 * c); }
    s.drive(1.4);
    return s.finish(0.75, false);
  } },
  alarm: { gain: 0.5, reach: 24, bus: 'sfx', make(sr) {
    const D = 1, s = synth(D, sr, 61);
    for (let i = 0; i < 2; i++) for (const [f, a] of [[2050, 1], [2460, 0.8], [6150, 0.2]]) s.tone({ t: i * 0.5, dur: 0.42, f: [f, f * (i ? 0.82 : 1)], wave: 'square', amp: a * 0.5, attack: 0.004 });
    return s.finish(0.7, false);
  } },
  heartbeat: { gain: 0.7, bus: 'music', make(sr) {
    const s = synth(1, sr, 71);
    s.tone({ t: 0.04, dur: 0.22, f: [74, 42], decay: 0.06, amp: 1 }).tone({ t: 0.3, dur: 0.2, f: [88, 50], decay: 0.045, amp: 0.65 }).noise({ t: 0.04, dur: 0.05, f: 420, decay: 0.014, amp: 0.9 }).noise({ t: 0.3, dur: 0.05, f: 480, decay: 0.012, amp: 0.65 });
    return s.finish(0.85, false);
  } },
  tv: { gain: 0.24, reach: 5, bus: 'sfx', make(sr) {
    const D = 13, s = synth(D, sr, 81), r = s.rnd;
    for (const [b, chord] of [[0, [196, 247, 294]], [3.25, [175, 220, 262]], [6.5, [165, 196, 247]], [9.75, [147, 220, 294]]] as [number, number[]][]) for (const f of chord) s.tone({ t: b, dur: 3.2, f, wave: 'tri', amp: 0.09, attack: 0.5, decay: 2.5 });
    let t = 0.2;
    while (t < D - 0.4) {
      const deep = Math.sin(t * 0.9) > 0, words = 3 + Math.floor(r() * 7);
      for (let w = 0; w < words && t < D - 0.4; w++) { const d = 0.08 + r() * 0.13, f = (deep ? 112 : 196) * (0.92 + r() * 0.22); s.voice({ t, dur: d, f0: [f, f * 1.08, f * 0.9], formants: [[380 + r() * 420, 6, 1], [1000 + r() * 1100, 8, 0.6], [2500, 8, 0.2]], breath: 0.12, amp: 0.6 }); t += d + r() * 0.05; }
      t += 0.25 + r() * 0.7;
    }
    let y = 0;
    for (let i = 0; i < s.out.length; i++) { y += (s.out[i] - y) * 0.32; s.out[i] = y; }
    return s.finish(0.7, false);
  } },
  fridge: { gain: 0.14, reach: 2.6, bus: 'sfx', make(sr) {
    const D = 2, s = synth(D, sr, 91), o = s.out;
    for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] = [60, 120, 180, 240, 360].reduce((v, f, k) => v + Math.sin(2 * Math.PI * f * t + k) / (k + 1), 0) * (1 + 0.12 * Math.sin(2 * Math.PI * t)); }
    return s.finish(0.6, false);
  } },
  tension_low: { gain: 0.42, bus: 'music', make(sr) {
    // Close low cluster bowed slowly in and out; all partials land on whole cycles.
    const D = 16, s = synth(D, sr, 101), o = s.out;
    for (const [f0, a, seed] of [[55, 1, 1], [58.25, 0.8, 2], [82.5, 0.5, 3], [110.0, 0.35, 4], [116.5, 0.28, 5]]) {
      const f = Math.round(f0 * D) / D, m = drift(D, seed * 17);
      for (let i = 0; i < o.length; i++) { const t = i / sr, c = 2 * Math.PI * f * t, e = 0.55 + 0.42 * m(t); o[i] += a * e * (Math.sin(c) + 0.42 * Math.sin(2 * c) + 0.22 * Math.sin(3 * c) + 0.1 * Math.sin(5 * c)); }
    }
    return s.finish(0.75, false);
  } },
  tension_high: { gain: 0.34, bus: 'music', make(sr) {
    const D = 8, s = synth(D, sr, 111), o = s.out;
    for (let b = 0; b < 16; b++) { const t = b * 0.5; s.tone({ t, dur: 0.3, f: [b % 4 === 3 ? 98 : 82, 46], decay: 0.07, amp: b % 4 ? 0.7 : 1.1 }); s.noise({ t: t + 0.25, dur: 0.04, type: 'hp', f: 6000, decay: 0.008, amp: 0.16 }); }
    for (const [f0, a] of [[622.3, 0.1], [659.3, 0.1], [932.3, 0.05]]) { const f = Math.round(f0 * D) / D; for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] += a * Math.sin(2 * Math.PI * f * t) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 8 * t)) * (0.6 + 0.4 * Math.sin((2 * Math.PI * t) / D)); } }
    return s.finish(0.8, false);
  } },
  hideout: { gain: 0.3, bus: 'music', make(sr) {
    // Slow minor chords on a soft electric piano, the workshop radio.
    const D = 19.2, s = synth(D, sr, 121), r = s.rnd, bar = D / 4;
    [[55, 220, 261.6, 329.6, 392], [43.65, 174.6, 220, 261.6, 329.6], [65.4, 196, 246.9, 293.7, 329.6], [49, 196, 233.1, 293.7, 349.2]].forEach(([bass, ...ch], b) => {
      s.tone({ t: b * bar, dur: bar - 0.05, f: bass * 1, wave: 'sine', amp: 0.55, attack: 0.02, decay: 1.6 });
      ch.forEach((f, i) => { for (const at of [0.04 * i, bar * 0.5 + 0.03 * i + 0.3]) s.tone({ t: b * bar + at, dur: Math.min(2.1, D - b * bar - at), f, amp: 0.2, attack: 0.006, decay: 0.75, fm: [2, 0.5] }); });
      for (let n = 0; n < 3; n++) s.tone({ t: b * bar + 1.2 + n * 0.9 + r() * 0.1, dur: 0.9, f: ch[Math.floor(r() * 4)] * 2, amp: 0.12, attack: 0.006, decay: 0.35, fm: [2, 0.7] });
    });
    s.noise({ dur: D, type: 'hp', f: 3000, grain: 0.0006, amp: 0.06, attack: 0 });
    return s.finish(0.75, false);
  } },
};
