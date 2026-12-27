import * as THREE from 'three';

/** Procedural tileable PBR texture sets. Every pattern is a function of (u, v) in 0-1 returning height, colour and roughness. */

export const hash2 = (x: number, y: number, s = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Seeded generator for placement. */
export const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mod = (a: number, n: number) => ((a % n) + n) % n;
const sm = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const step = (a: number, b: number, v: number) => sm(clamp((v - a) / (b - a)));

/** Tileable value noise with `fx` by `fy` cells. */
export function vnoise(u: number, v: number, fx: number, fy: number, s = 0): number {
  const x = u * fx, y = v * fy, xi = Math.floor(x), yi = Math.floor(y), tx = sm(x - xi), ty = sm(y - yi);
  const x0 = mod(xi, fx), x1 = mod(xi + 1, fx), y0 = mod(yi, fy), y1 = mod(yi + 1, fy);
  const a = hash2(x0, y0, s), b = hash2(x1, y0, s), c = hash2(x0, y1, s), d = hash2(x1, y1, s);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
export function fbm(u: number, v: number, f: number, oct = 4, s = 0, fy = f): number {
  let a = 0.5, sum = 0, n = 0;
  for (let i = 0; i < oct; i++) { sum += a * vnoise(u, v, f << i, fy << i, s + i); n += a; a *= 0.5; }
  return sum / n;
}
/** Tileable cellular noise: distance to the nearest and second nearest point, and the cell's hash. */
const cellOut = { d1: 0, d2: 0, id: 0 };
function cells(u: number, v: number, f: number, s = 0) {
  const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = mod(xi + i, f), cy = mod(yi + j, f), px = xi + i + 0.15 + 0.7 * hash2(cx, cy, s), py = yi + j + 0.15 + 0.7 * hash2(cx, cy, s + 1);
    const d = Math.hypot(px - x, py - y);
    if (d < d1) { d2 = d1; d1 = d; id = hash2(cx, cy, s + 2); } else if (d < d2) d2 = d;
  }
  cellOut.d1 = d1; cellOut.d2 = d2; cellOut.id = id;
  return cellOut;
}

export interface Texel { h: number; r: number; g: number; b: number; rough: number }
export type Pattern = (u: number, v: number, o: Texel) => void;
const grey = (o: Texel, c: number, rough: number, h: number) => { o.r = o.g = o.b = c; o.rough = rough; o.h = h; };
const rgb = (o: Texel, r: number, g: number, b: number, k = 1) => { o.r = r * k; o.g = g * k; o.b = b * k; };

/** Running-bond layout: cell-local position, distance to the joint and a per-brick hash. */
const bond = { fx: 0, fy: 0, edge: 0, id: 0 };
function brickwork(u: number, v: number, cols: number, rows: number, aspect: number, offset = 0.5) {
  const y = v * rows, row = Math.floor(y), x = u * cols + (row % 2) * offset, col = Math.floor(x);
  bond.fx = x - col; bond.fy = y - row; bond.id = hash2(mod(col, cols), mod(row, rows), 7);
  bond.edge = Math.min(Math.min(bond.fx, 1 - bond.fx) * aspect, Math.min(bond.fy, 1 - bond.fy));
  return bond;
}

/** Albedos of tinted surfaces are near-white multipliers; the vertex colour supplies the hue. */
export const PATTERNS = {
  brick(u, v, o) {
    const n = fbm(u, v, 32, 3), b = brickwork(u + (n - 0.5) * 0.004, v, 8, 24, 3), m = step(0.05, 0.14, b.edge), wear = fbm(u, v, 6, 3, 9);
    const c = (0.66 + b.id * 0.42) * (0.82 + n * 0.32);
    grey(o, c, 0.86 + n * 0.1, m * (0.7 + b.id * 0.2) + n * 0.14);
    if (m < 0.6) rgb(o, 0.95, 0.98, 1.02, 0.5 + n * 0.25);
    else if (b.id > 0.86) rgb(o, 0.62, 0.6, 0.62, 0.9);
    const k = 0.86 + wear * 0.26; o.r *= k; o.g *= k; o.b *= k;
  },
  siding(u, v, o) {
    const y = v * 8, f = y - Math.floor(y), g = fbm(u, v, 4, 4, 3, 64), dirt = fbm(u, v, 5, 3, 21);
    const lip = step(0, 0.09, f), joint = Math.abs(u * 2 + (Math.floor(y) % 2) * 0.5 - Math.round(u * 2 + (Math.floor(y) % 2) * 0.5));
    grey(o, (0.86 + g * 0.16) * (0.55 + 0.45 * lip) * (0.88 + dirt * 0.18), 0.62 + g * 0.2, f < 0.09 ? lip * 1.1 : 1.1 - f * 0.75 + g * 0.05);
    if (joint < 0.004) { o.h -= 0.3; o.r *= 0.7; o.g *= 0.7; o.b *= 0.7; }
  },
  stone(u, v, o) {
    const wx = u + (fbm(u, v, 6, 3, 1) - 0.5) * 0.05, wy = v + (fbm(u, v, 6, 3, 2) - 0.5) * 0.05, c = cells(mod(wx, 1), mod(wy, 1), 7, 5), e = c.d2 - c.d1, id = c.id;
    const m = step(0.04, 0.2, e), n = fbm(u, v, 24, 4, 4);
    const k = (0.6 + id * 0.45) * (0.76 + n * 0.42);
    rgb(o, 1 + (id - 0.5) * 0.12, 1, 1 - (id - 0.5) * 0.16, m > 0.35 ? k : 0.44 + n * 0.2); o.rough = 0.88; o.h = m * (0.75 + id * 0.35) + n * 0.28;
  },
  stucco(u, v, o) { const n = fbm(u, v, 48, 3), m = fbm(u, v, 4, 4, 8), t = fbm(u, v, 14, 3, 3); grey(o, 0.84 + n * 0.1 + m * 0.12, 0.92, n * 0.5 + t * 0.5); },
  shingle(u, v, o) {
    const rows = 14, y = v * rows, row = Math.floor(y), f = y - row, x = u * 12 + hash2(row, 3) * 3, col = Math.floor(x), fx = x - col;
    const id = hash2(mod(col, 12), row, 11), n = fbm(u, v, 48, 3), gap = Math.min(fx, 1 - fx), lift = 1 - f, cut = f < 0.12 + id * 0.16;
    const c = (0.6 + id * 0.5) * (0.72 + n * 0.5) * (0.62 + 0.38 * step(0, 0.22, f));
    grey(o, c, 0.94, lift * 0.8 + id * 0.2 + n * 0.2);
    if (gap < 0.045 || (cut && f < 0.08)) { o.h *= 0.3; o.r *= 0.5; o.g *= 0.5; o.b *= 0.5; }
  },
  barreltile(u, v, o) {
    const x = u * 8, fx = x - Math.floor(x), y = v * 6, fy = y - Math.floor(y), id = hash2(mod(Math.floor(x), 8), Math.floor(y), 4), n = fbm(u, v, 24, 3);
    const arch = Math.sin(fx * Math.PI);
    grey(o, (0.55 + 0.45 * arch) * (0.72 + id * 0.4) * (0.8 + n * 0.3) * (0.6 + 0.4 * step(0, 0.15, fy)), 0.85, arch * 1.8 + (1 - fy) * 0.5 + n * 0.12);
  },
  asphalt(u, v, o) {
    const n = fbm(u, v, 96, 2), m = fbm(u, v, 5, 4, 6), c = cells(u, v, 5, 31), crack = Math.abs(c.d2 - c.d1) < 0.012 + (m - 0.5) * 0.03 ? 1 : 0, sp = hash2(u * 512, v * 512, 3);
    grey(o, (0.72 + n * 0.3 + m * 0.18 + (sp > 0.96 ? 0.35 : 0)) * (crack ? 0.45 : 1), 0.86 + n * 0.1, n * 0.7 + (sp > 0.96 ? 0.35 : 0) - crack * 0.8);
  },
  concrete(u, v, o) { const n = fbm(u, v, 64, 3), m = fbm(u, v, 4, 5, 12), p = hash2(u * 512, v * 512, 5); grey(o, 0.74 + n * 0.12 + (m - 0.5) * 0.4 - (p > 0.985 ? 0.2 : 0), 0.84 + m * 0.12, n * 0.45 - (p > 0.985 ? 0.5 : 0)); },
  slab(u, v, o) {
    PATTERNS.concrete(u, v, o);
    const e = Math.min(u, 1 - u, v, 1 - v), k = step(0.004, 0.014, e); o.h = o.h * 0.6 + k * 0.9; const s = 0.42 + 0.58 * k; o.r *= s; o.g *= s; o.b *= s;
  },
  lawn(u, v, o) {
    const a = fbm(u, v, 96, 2, 1, 40), b = fbm(u, v, 40, 2, 2, 96), m = fbm(u, v, 6, 4, 5), blade = Math.max(a, b), k = 0.42 + blade * 0.85;
    rgb(o, 0.86 + m * 0.34, 1, 0.72 + m * 0.1, k * (0.8 + m * 0.35)); o.rough = 0.95; o.h = blade * 1.4 + m * 0.3;
  },
  gravel(u, v, o) { const c = cells(u, v, 26, 3), d = 1 - c.d1, id = c.id, n = fbm(u, v, 64, 2); const k = (0.45 + id * 0.62) * step(0.2, 0.75, d) * (0.85 + n * 0.3); rgb(o, 1.02, 1, 0.95, 0.16 + k); o.rough = 0.92; o.h = d * 1.6; },
  dirt(u, v, o) { const n = fbm(u, v, 24, 4), c = cells(u, v, 20, 8); grey(o, 0.45 + n * 0.55 + (c.id > 0.8 && c.d1 < 0.3 ? 0.25 : 0), 0.97, n * 1.2 + (0.5 - c.d1) * 0.6); },
  hardwood(u, v, o) {
    const rows = 10, y = v * rows, row = Math.floor(y), x = u * 2 + hash2(row, 9) * 2, col = Math.floor(x), fx = x - col, fy = y - row, id = hash2(mod(col, 2), row, 13);
    const g = fbm(u, v + id * 0.37, 4, 4, 5 + Math.floor(id * 3), 96), ring = Math.sin((fy + fbm(u, v, 3, 3, 9 + row) * 1.6) * 16 + id * 20) * 0.5 + 0.5, e = Math.min(Math.min(fx, 1 - fx) * 10, Math.min(fy, 1 - fy));
    const k = (0.62 + id * 0.4) * (0.72 + g * 0.36 + ring * 0.09); rgb(o, 1.02, 1, 0.97, e < 0.035 ? k * 0.42 : k); o.rough = 0.42 + g * 0.24; o.h = step(0, 0.06, e) * 0.8 + g * 0.1;
  },
  wood(u, v, o) { const g = fbm(u, v, 3, 4, 5, 72), w = fbm(u, v, 3, 3, 2), ring = Math.sin((v * 9 + w * 2.2) * 6.283) * 0.5 + 0.5; grey(o, 0.7 + g * 0.3 + ring * 0.12, 0.5 + g * 0.2, g * 0.35); },
  boards(u, v, o) {
    const x = u * 7, col = Math.floor(x), f = x - col, id = hash2(col, 2), g = fbm(u, v, 80, 3, 3 + col, 4), e = Math.min(f, 1 - f), knot = cells(u, v, 5, 17), k = step(0.03, 0.08, e);
    grey(o, (0.6 + id * 0.35) * (0.66 + g * 0.45) * (0.3 + 0.7 * k) * (knot.d1 < 0.07 ? 0.55 : 1), 0.88, k * (0.8 + id * 0.15) + g * 0.2);
  },
  carpet(u, v, o) { const n = fbm(u, v, 128, 2), t = fbm(u, v, 24, 3, 4), m = fbm(u, v, 4, 3, 7); grey(o, 0.68 + n * 0.32 + (t - 0.5) * 0.16 + (m - 0.5) * 0.12, 1, n * 1.1 + t * 0.6); },
  tile(u, v, o) {
    const x = u * 4, y = v * 4, fx = x - Math.floor(x), fy = y - Math.floor(y), id = hash2(Math.floor(x), Math.floor(y), 3), e = Math.min(fx, 1 - fx, fy, 1 - fy), k = step(0.012, 0.035, e), vein = Math.abs(fbm(u, v, 5, 5, 3) - 0.5);
    grey(o, k > 0.5 ? 0.86 + id * 0.1 - (vein < 0.025 ? 0.12 : 0) : 0.5, k > 0.5 ? 0.24 + id * 0.08 : 0.9, k * 0.7);
  },
  marble(u, v, o) { const w = fbm(u, v, 4, 5, 2), n = Math.abs(fbm(u + w * 0.3, v, 6, 5, 8) - 0.5), k = step(0, 0.09, n); grey(o, 0.7 + k * 0.26, 0.2, 0); },
  plaster(u, v, o) { const n = fbm(u, v, 64, 3), m = fbm(u, v, 4, 3, 2); grey(o, 0.9 + n * 0.05 + (m - 0.5) * 0.08, 0.9, n * 0.3); },
  fabric(u, v, o) { const w = (Math.sin(u * 6.283 * 64) * Math.sin(v * 6.283 * 64) + 1) / 2, n = fbm(u, v, 48, 3), m = fbm(u, v, 5, 3, 3); grey(o, 0.74 + w * 0.12 + n * 0.12 + (m - 0.5) * 0.16, 0.95, w * 0.5 + n * 0.5); },
  leather(u, v, o) { const c = cells(u, v, 40, 3), n = fbm(u, v, 5, 4, 2); grey(o, 0.74 + n * 0.3 - (c.d2 - c.d1 < 0.08 ? 0.12 : 0), 0.42 + n * 0.22, Math.min(0.4, c.d2 - c.d1) * 1.2); },
  metal(u, v, o) { const n = fbm(u, v, 3, 4, 3, 128), m = fbm(u, v, 6, 3, 5); grey(o, 0.84 + n * 0.14, 0.3 + n * 0.22 + (m - 0.5) * 0.12, n * 0.12); },
  bark(u, v, o) { const n = fbm(u, v, 20, 4, 3, 5), c = Math.abs(n - 0.5) * 2; grey(o, 0.42 + c * 0.6, 0.97, c * 1.8); },
  slate(u, v, o) { const b = brickwork(u, v, 8, 14, 1.4), n = fbm(u, v, 32, 3), k = step(0.02, 0.06, b.edge); grey(o, (0.58 + b.id * 0.46) * (0.8 + n * 0.3) * (0.45 + k * 0.55), 0.62 + n * 0.2, k * (1 - b.fy) * 0.9 + b.id * 0.3 + n * 0.1); },
} satisfies Record<string, Pattern>;
export type PatternId = keyof typeof PATTERNS;

export interface TextureSet { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

const finish = (data: Uint8ClampedArray<ArrayBuffer>, size: number, srgb: boolean) => {
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
};

/** Rasterise a pattern once into albedo, roughness and a normal map derived from its height. */
function rasterise(fn: Pattern, size: number, bump: number) {
  const n = size * size, H = new Float32Array(n), A = new Uint8ClampedArray(n * 4), R = new Uint8ClampedArray(n * 4), N = new Uint8ClampedArray(n * 4);
  const o: Texel = { h: 0, r: 1, g: 1, b: 1, rough: 1 };
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    fn(x / size, y / size, o);
    H[i] = o.h; A[i * 4] = o.r * 235; A[i * 4 + 1] = o.g * 235; A[i * 4 + 2] = o.b * 235; A[i * 4 + 3] = 255;
    R[i * 4] = 255; R[i * 4 + 1] = o.rough * 255; R[i * 4 + 2] = 255; R[i * 4 + 3] = 255;
  }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const dx = (H[y * size + ((x + size - 1) % size)] - H[y * size + ((x + 1) % size)]) * bump, dy = (H[((y + size - 1) % size) * size + x] - H[((y + 1) % size) * size + x]) * bump, l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    N[i * 4] = (dx * l * 0.5 + 0.5) * 255; N[i * 4 + 1] = (dy * l * 0.5 + 0.5) * 255; N[i * 4 + 2] = (l * 0.5 + 0.5) * 255; N[i * 4 + 3] = 255;
  }
  return { A, N, R };
}
export function makeSet(fn: Pattern, size = 512, bump = 3): TextureSet {
  const { A, N, R } = rasterise(fn, size, bump); return { map: finish(A, size, true), normalMap: finish(N, size, false), roughnessMap: finish(R, size, false) };
}
/** All tiling surfaces stacked in two array textures, so one material can draw every one of them. Layer 0 is plain; albedo alpha is roughness. */
export function makeArrays(list: { fn: Pattern; bump: number }[], size = 512) {
  const n = size * size * 4, C = new Uint8Array(n * (list.length + 1)), N = new Uint8Array(n * (list.length + 1)); C.fill(255, 0, n); for (let i = 0; i < n; i += 4) { N[i] = N[i + 1] = 128; N[i + 2] = N[i + 3] = 255; }
  list.forEach((l, k) => { const o = n * (k + 1), t = rasterise(l.fn, size, l.bump); C.set(t.A, o); N.set(t.N, o); for (let i = 0; i < n; i += 4) C[o + i + 3] = t.R[i + 1]; });
  return { albedo: arrayTexture(C, size, list.length + 1, true), normal: arrayTexture(N, size, list.length + 1, false) };
}
function arrayTexture(d: Uint8Array, size: number, depth: number, srgb: boolean) {
  const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, size, size, depth); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
}

/** Fixed 64 x 64 threshold map without visible clumps: ranks grow by filling the largest void of a wrapped Gaussian field. */
export function blueNoiseRanks(size = 64): Uint16Array {
  const n = size * size, field = new Float32Array(n), rank = new Uint16Array(n), used = new Uint8Array(n), R = 7, w: number[] = []; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) w.push(Math.exp(-(x * x + y * y) / 4.5));
  for (let i = 0; i < n; i++) field[i] = hash2(i, 3, 17) * 1e-3;
  for (let k = 0; k < n; k++) {
    let best = -1, low = Infinity; for (let i = 0; i < n; i++) if (!used[i] && field[i] < low) { low = field[i]; best = i; }
    used[best] = 1; rank[best] = k; const bx = best % size, by = (best / size) | 0; for (let y = -R, q = 0; y <= R; y++) for (let x = -R; x <= R; x++, q++) field[mod(by + y, size) * size + mod(bx + x, size)] += w[q];
  }
  return rank;
}
export function makeBlueNoise(size = 64): THREE.Texture {
  const r = blueNoiseRanks(size), d = new Uint8Array(size * size); for (let i = 0; i < d.length; i++) d[i] = Math.floor((r[i] / d.length) * 256);
  const t = new THREE.DataTexture(d, size, size, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}

/** Low-frequency noise used by the shader for puddles, lawn patches and dust. */
export function makeMacro(size = 256): THREE.Texture {
  const d = new Uint8ClampedArray(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) { const u = x / size, v = y / size; d[i] = fbm(u, v, 4, 5, 1) * 255; d[i + 1] = fbm(u, v, 5, 4, 40) * 255; d[i + 2] = fbm(u, v, 16, 3, 80) * 255; d[i + 3] = 255; }
  return finish(d, size, false);
}

const canvasTexture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
};

/** A leafy clump on transparent ground; `needles` draws conifer sprays instead. */
export const makeLeaves = (needles: boolean) => canvasTexture(256, 256, (g) => {
  const r = rng(needles ? 5 : 9);
  for (let i = 0; i < (needles ? 520 : 260); i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 108, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, l = 0.36 + 0.5 * (i / (needles ? 520 : 260)) + r() * 0.2;
    g.save(); g.translate(x, y); g.rotate(needles ? a + (r() - 0.5) : r() * 6.283); g.fillStyle = `rgb(${190 * l + r() * 26},${255 * l},${150 * l})`;
    g.beginPath(); if (needles) g.ellipse(0, 0, 20, 1.9, 0, 0, 7); else { g.moveTo(-12, 0); g.quadraticCurveTo(-1, -9, 13, 0); g.quadraticCurveTo(-1, 9, -12, 0); } g.fill(); g.restore();
  }
});
/** Atlas of soft shapes: contact shadow box, radial pool, window spill, oil or dirt stain. One quarter each. */
export const makeSoft = () => canvasTexture(512, 512, (g) => {
  const img = g.createImageData(512, 512), d = img.data;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const qx = x < 256 ? 0 : 1, qy = y < 256 ? 0 : 1, u = (x % 256) / 255, v = (y % 256) / 255, i = (y * 512 + x) * 4;
    let a = 0;
    if (!qx && !qy) a = step(0, 0.24, Math.min(u, 1 - u)) * step(0, 0.24, Math.min(v, 1 - v));
    else if (qx && !qy) { const r = Math.hypot(u - 0.5, v - 0.5) * 2; a = r < 1 ? (1 - r) ** 2 * (1 + 0.6 * r) : 0; }
    else if (!qx) { const w = 0.62 + v * 0.3, s = Math.abs(u - 0.5) * 2 / w, bar = step(0.01, 0.05, Math.abs(s)) * step(0.01, 0.05, Math.abs(v - 0.42)); a = s < 1 ? step(0, 0.25, 1 - s) * (1 - v) ** 1.4 * step(0, 0.06, v) * (0.75 + 0.25 * bar) : 0; }
    else { const r = Math.hypot(u - 0.5, v - 0.5) * 2 + (fbm(u, v, 5, 4, 77) - 0.5) * 1.3; a = step(0, 0.55, 0.95 - r) * (0.5 + 0.5 * fbm(u, v, 12, 3, 5)) * step(0, 0.12, Math.min(u, 1 - u, v, 1 - v)); }
    d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
}, false);

/** Signs and labels. Each entry is one row of the atlas; look up its v range with `signRow`. */
export const SIGNS = ['GREENVIEW TERRACE', 'CHECKPOINT', 'STOP', 'DANGER  HIGH VOLTAGE', '101', '102', '103', '104', '105', '106', 'PRIVATE COMMUNITY', 'GREENVIEW WASTE'] as const;
export type SignText = (typeof SIGNS)[number];
export const signRow = (t: SignText): [number, number] => { const i = SIGNS.indexOf(t); return [1 - (i + 1) / SIGNS.length, 1 - i / SIGNS.length]; };
export const makeSigns = () => canvasTexture(1024, SIGNS.length * 96, (g) => {
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  SIGNS.forEach((s, i) => { g.font = '700 72px "Roboto Condensed", sans-serif'; const w = g.measureText(s).width; g.save(); g.translate(512, i * 96 + 50); g.scale(Math.min(3.2, 960 / w), 1); g.fillText(s, 0, 0); g.restore(); });
});
