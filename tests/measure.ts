/** Offline audio measurements shared by the tests and the printed report. */
export interface Measure { rms: number; loud: number; peak: number; attack: number; length: number; centroid: number; bands: number[]; am: number }
export const EDGES = [40, 80, 160, 315, 630, 1250, 2500, 5000, 10000, 16000];

export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
    const a = (-2 * Math.PI * k) / len, c = Math.cos(a), s = Math.sin(a), p = i + k, q = p + len / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
    re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
  }
}
/** A-weighting as linear power gain. */
const aWeight = (f: number) => { const q = f * f, r = (12194 ** 2 * q * q) / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2)); return (r * 1.2589) ** 2; };
export const db = (x: number) => 10 * Math.log10(Math.max(x, 1e-12));

/** `loud`: A-weighted level of the loudest 200 ms, in dB, after `gain`. */
export function measure(d: Float32Array, sr: number, gain = 1): Measure {
  const N = 2048, hop = N / 2, frames: number[] = [], spec = new Float64Array(N / 2), win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  let peak = 0, sum = 0, at = 0;
  for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; if (Math.abs(d[i]) > peak) { peak = Math.abs(d[i]); at = i; } }
  for (let o = -hop; o < d.length; o += hop) {
    const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (d[o + i] ?? 0) * win[i];
    fft(re, im); let e = 0;
    for (let k = 1; k < N / 2; k++) { const p = ((re[k] ** 2 + im[k] ** 2) * 2) / (N * N * 0.375); spec[k] += p; e += p * aWeight((k * sr) / N); }
    frames.push(e);
  }
  const w = Math.max(1, Math.round((0.2 * sr) / hop)); let best = 0;
  for (let i = 0; i < frames.length; i++) { let s = 0; for (let k = 0; k < w; k++) s += frames[i + k] ?? 0; best = Math.max(best, s / w); }
  let num = 0, den = 0; const bands = new Array(EDGES.length - 1).fill(0) as number[];
  for (let k = 1; k < N / 2; k++) { const f = (k * sr) / N; num += f * spec[k]; den += spec[k]; const b = EDGES.findIndex((e, i) => f >= e && f < EDGES[i + 1]); if (b >= 0) bands[b] += spec[k]; }
  let last = d.length - 1; while (last > 0 && Math.abs(d[last]) < peak * 0.01) last--;
  const mean = frames.reduce((a, b) => a + b, 0) / frames.length, am = Math.sqrt(frames.reduce((a, b) => a + (b - mean) ** 2, 0) / frames.length) / mean;
  return { rms: Math.sqrt(sum / d.length) * gain, loud: db(best * gain * gain), peak: peak * gain, attack: at / sr, length: last / sr, centroid: num / den, bands: bands.map((b) => b / den), am };
}
/** Largest jump in value and slope across the loop point, relative to the loop's own 99.95th percentile step. */
export function seam(d: Float32Array) {
  const n = d.length, steps: number[] = [], bends: number[] = []; const at = (i: number) => d[(i + n) % n];
  for (let i = 1; i < n - 1; i++) { steps.push(Math.abs(d[i + 1] - d[i])); bends.push(Math.abs(d[i + 1] - 2 * d[i] + d[i - 1])); }
  const top = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length * 0.9995)] || 1e-9;
  let s = 0, b = 0; for (let i = -2; i <= 2; i++) { s = Math.max(s, Math.abs(at(i) - at(i - 1))); b = Math.max(b, Math.abs(at(i + 1) - 2 * at(i) + at(i - 1))); }
  return { step: s / top(steps), bend: b / top(bends) };
}
export const overlap = (a: Measure, b: Measure) => a.bands.reduce((s, x, i) => s + Math.min(x, b.bands[i]), 0);
