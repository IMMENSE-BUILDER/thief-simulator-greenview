import type { Rect } from '../core/types';
import type { Builder } from './builder';
import type { MatId } from './materials';

export interface RoofStyle { mat: MatId; color: number; trim: number; wall: MatId; wallColor: number; pitch: number; over: number }
type V3 = [number, number, number];
const T = 0.16;

/** Thick sloped panel. a-b is the eave, d-c the ridge edge. */
function panel(b: Builder, s: RoofStyle, a: V3, bb: V3, c: V3, d: V3) {
  const dn = (p: V3): V3 => [p[0], p[1] - T, p[2]];
  b.use(s.mat, s.color).slope(a, bb, c, d);
  b.use('boards', 0x8d7355).quad(dn(d), dn(c), dn(bb), dn(a));
  b.use('paint', s.trim); const e: V3[] = [a, bb, c, d];
  for (let i = 0; i < 4; i++) { const p = e[i], q = e[(i + 1) % 4]; b.quad(p, dn(p), dn(q), q); }
}
const gutter = (b: Builder, s: RoofStyle, x0: number, x1: number, y: number, z: number, sg: number) => {
  b.use('paint', s.trim).box((x0 + x1) / 2, y - 0.17, z + sg * 0.05, x1 - x0, 0.11, 0.1);
  b.use('metal', 0x3a3f44).box((x0 + x1) / 2, y - 0.07, z + sg * 0.05, x1 - x0 - 0.04, 0.012, 0.075);
};

/** Gable roof with its ridge along local x, centred at the origin; `open` marks ends that butt against a taller wall. */
export function gable(b: Builder, s: RoofStyle, len: number, span: number, open: [boolean, boolean] = [false, false]): number {
  const hl = len / 2, hw = span / 2, p = Math.tan(s.pitch), rise = hw * p, o = s.over, x0 = -hl - (open[0] ? 0 : o), x1 = hl + (open[1] ? 0 : o), ey = -o * p + T, ry = rise + T;
  panel(b, s, [x0, ey, hw + o], [x1, ey, hw + o], [x1, ry, 0], [x0, ry, 0]);
  panel(b, s, [x1, ey, -hw - o], [x0, ey, -hw - o], [x0, ry, 0], [x1, ry, 0]);
  b.use(s.mat, s.color); b.bar([x0, ry, 0], [x1, ry, 0], 0.085, 6);
  if (s.mat === 'sheet') for (const sg of [1, -1]) for (let i = 1, n = Math.round((x1 - x0) / 0.62); i < n; i++) { const x = x0 + (i * (x1 - x0)) / n; b.quad([x - 0.022, ey + 0.055, sg * (hw + o)], [x + 0.022, ey + 0.055, sg * (hw + o)], [x + 0.022, ry + 0.055, 0], [x - 0.022, ry + 0.055, 0]); for (const e of [-0.022, 0.022]) b.quad([x + e, ey, sg * (hw + o)], [x + e, ey + 0.055, sg * (hw + o)], [x + e, ry + 0.055, 0], [x + e, ry, 0]); }
  gutter(b, s, x0, x1, ey, hw + o, 1); gutter(b, s, x0, x1, ey, -hw - o, -1);
  ([[-hl, open[0], -1], [hl, open[1], 1]] as [number, boolean, number][]).forEach(([x, skip, sg]) => {
    if (skip) return;
    const xi = x - sg * 0.18, f: V3[] = [[x + sg * 0.1, 0, hw], [x + sg * 0.1, 0, -hw], [x + sg * 0.1, rise, 0]], g = f.map((q): V3 => [xi, q[1], q[2]]);
    if (sg < 0) { f.reverse(); } else g.reverse();
    b.use(s.wall, s.wallColor).poly(f); b.use('boards', 0x8d7355).poly(g);
    b.quad([x + 0.1, 0, -hw], [x - 0.18, 0, -hw], [x - 0.18, 0, hw], [x + 0.1, 0, hw]);
    if (rise > 1.2) b.at(x + sg * 0.12, rise * 0.42, 0, (sg * Math.PI) / 2, () => vent(b, s, 0.6, 0.7));
  });
  return rise;
}
function vent(b: Builder, s: RoofStyle, w: number, h: number) {
  b.use('paint', s.trim).box(0, 0, 0, w + 0.14, h + 0.14, 0.05);
  b.use('paint', 0x2b2e32); for (let i = 0; i < 6; i++) b.tilt(0, 0.11 + (i * h) / 6, 0.035, -0.5, 0, 0, () => b.box(0, 0, 0, w, 0.07, 0.02));
}

/** Hip roof; falls back to a pyramid when nearly square. Ridge along local x, `len >= span`. */
export function hip(b: Builder, s: RoofStyle, len: number, span: number): number {
  const o = s.over, hl = len / 2 + o, hw = span / 2 + o, p = Math.tan(s.pitch), ey = -o * p + T, rise = (span / 2) * p, ry = ey + hw * p, r = Math.max(0.01, hl - hw);
  b.use(s.mat, s.color);
  b.slope([-hl, ey, hw], [hl, ey, hw], [r, ry, 0], [-r, ry, 0]); b.slope([hl, ey, -hw], [-hl, ey, -hw], [-r, ry, 0], [r, ry, 0]);
  b.slope([hl, ey, hw], [hl, ey, -hw], [r, ry, -0.001], [r, ry, 0.001]); b.slope([-hl, ey, -hw], [-hl, ey, hw], [-r, ry, 0.001], [-r, ry, -0.001]);
  b.bar([-r, ry, 0], [r, ry, 0], 0.1, 6);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.bar([sx * hl, ey, sz * hw], [sx * r, ry, 0], 0.075, 6);
  b.use('paint', s.trim); const y0 = ey - T;
  b.quad([-hl, y0, -hw], [hl, y0, -hw], [hl, y0, hw], [-hl, y0, hw]);
  b.quad([-hl, y0, hw], [hl, y0, hw], [hl, ey, hw], [-hl, ey, hw]).quad([hl, y0, -hw], [-hl, y0, -hw], [-hl, ey, -hw], [hl, ey, -hw]);
  b.quad([hl, y0, hw], [hl, y0, -hw], [hl, ey, -hw], [hl, ey, hw]).quad([-hl, y0, -hw], [-hl, y0, hw], [-hl, ey, hw], [-hl, ey, -hw]);
  gutter(b, s, -hl, hl, ey, hw, 1); gutter(b, s, -hl, hl, ey, -hw, -1);
  return rise;
}

/** Flat roof with a parapet, for modern wings. */
export function flat(b: Builder, s: RoofStyle, w: number, d: number): number {
  b.use('concrete', 0x5d6166).box(0, 0, 0, w + 0.2, 0.18, d + 0.2);
  b.use(s.wall, s.wallColor); for (const z of [-1, 1]) b.box(0, 0, z * (d / 2 + 0.02), w + 0.3, 0.55, 0.2); for (const x of [-1, 1]) b.box(x * (w / 2 + 0.02), 0, 0, 0.2, 0.55, d);
  b.use('metal', s.trim); for (const z of [-1, 1]) b.box(0, 0.55, z * (d / 2 + 0.02), w + 0.36, 0.05, 0.28); for (const x of [-1, 1]) b.box(x * (w / 2 + 0.02), 0.55, 0, 0.28, 0.05, d);
  b.use('metal', 0x8b9095).box(w * 0.2, 0.18, -d * 0.15, 0.9, 0.55, 0.8, 0.03); b.use('paint', 0x23262a).cyl(w * 0.2, 0.73, -d * 0.15, 0.3, 0.03, 14);
  return 0.6;
}

/** Cross gable over part of a facade: front face at local z = 0, ridge running back along -z into the main roof. */
export function crossGable(b: Builder, s: RoofStyle, width: number, depth: number, mainRise: number) {
  const hw = width / 2, p = Math.tan(s.pitch), rise = Math.min(hw * p, mainRise * 0.92), q = rise / hw, o = s.over * 0.8, back = -depth;
  const ey = -o * q + T + 0.02, ry = rise + T + 0.02;
  panel(b, s, [hw + o, ey, o], [hw + o, ey, back], [0, ry, back], [0, ry, o]);
  panel(b, s, [-hw - o, ey, back], [-hw - o, ey, o], [0, ry, o], [0, ry, back]);
  b.use(s.mat, s.color).bar([0, ry, back], [0, ry, o], 0.085, 6);
  b.use(s.wall, s.wallColor).poly([[-hw, 0, 0.12], [hw, 0, 0.12], [0, rise, 0.12]]);
  b.use('boards', 0x8d7355).poly([[hw, 0, 0], [-hw, 0, 0], [0, rise, 0]]).quad([-hw, 0, 0], [hw, 0, 0], [hw, 0, 0.12], [-hw, 0, 0.12]);
  if (rise > 0.9) b.at(0, rise * 0.3, 0.14, 0, () => vent(b, s, 0.5, 0.5));
}

export function chimney(b: Builder, x: number, z: number, y0: number, y1: number, mat: MatId, color: number) {
  b.use(mat, color).box(x, y0, z, 0.95, y1 - y0, 0.75);
  b.use('concrete', 0x9a9488).box(x, y1, z, 1.12, 0.12, 0.92);
  b.use('paint', 0x8a4a35).lathe(x - 0.2, y1 + 0.12, z, [[0.15, 0], [0.13, 0.35], [0.16, 0.38], [0.1, 0.38], [0.1, 0.05], [0, 0.05]], 12).lathe(x + 0.22, y1 + 0.12, z, [[0.13, 0], [0.11, 0.28], [0.14, 0.31], [0.09, 0.31], [0.09, 0.05], [0, 0.05]], 12);
}
export const area = (r: Rect) => (r.x1 - r.x0) * (r.z1 - r.z0);

/** Hipped bay breaking out of the main roof: eave at local z = out, ridge running back along -z into the slope behind. */
export function crossHip(b: Builder, s: RoofStyle, width: number, depth: number, out: number) {
  const o = s.over, hw = width / 2 + o, p = Math.tan(s.pitch) * 1.12, ey = -o * p + T + 0.03, ry = ey + hw * p, f = out + o, r = f - hw * 0.8, back = -depth;
  b.use(s.mat, s.color).slope([-hw, ey, f], [hw, ey, f], [0.001, ry, r], [-0.001, ry, r]);
  b.slope([hw, ey, f], [hw, ey, back], [0, ry, back], [0, ry, r]); b.slope([-hw, ey, back], [-hw, ey, f], [0, ry, r], [0, ry, back]);
  b.bar([0, ry, r], [0, ry, back], 0.1, 6); for (const x of [-1, 1]) b.bar([x * hw, ey, f], [0, ry, r], 0.08, 6);
  b.use('paint', s.trim).box(0, ey - T, f - 0.02, hw * 2, T, 0.05); for (const x of [-1, 1]) b.box(x * (hw - 0.02), ey - T, (f + 0) / 2, 0.05, T, f); b.quad([-hw, ey - T, 0], [hw, ey - T, 0], [hw, ey - T, f], [-hw, ey - T, f]);
  b.box(0, ey - 0.17, f + 0.05, hw * 2, 0.11, 0.1); b.use(s.wall, s.wallColor).box(0, -0.12, out / 2, width, 0.3, out);
  b.use('wood', 0x4a3526); for (let i = 0; i < Math.round(width / 0.9); i++) b.box(-width / 2 + 0.45 + i * 0.9, ey - T - 0.13, out / 2 + o * 0.45, 0.09, 0.13, out + o * 0.8);
}

/** Dormer standing on a slope: its front is at local z = 0 with the roof surface at local y = 0. */
export function dormer(b: Builder, s: RoofStyle, w: number, h: number, mainPitch: number, panes: number) {
  const D = h / Math.tan(mainPitch) + 0.2; b.use(s.wall, s.wallColor).box(0, -0.35, -D / 2, w, h + 0.35, D);
  b.use('paint', s.trim); for (const x of [-1, 1]) b.box(x * (w / 2 - 0.05), -0.05, 0.02, 0.14, h + 0.05, 0.06); b.box(0, 0.08, 0.03, w - 0.2, 0.08, 0.12).box(0, h - 0.1, 0.02, w, 0.12, 0.06);
  b.use('gloss', 0x18232d).box(0, 0.18, 0.005, w - 0.42, h - 0.34, 0.02); b.use('paint', s.trim); for (const x of [-1, 1]) b.box(x * (w / 2 - 0.2), 0.14, 0.02, 0.05, h - 0.26, 0.04); for (let i = 1; i < panes; i++) b.box(-w / 2 + 0.2 + (i * (w - 0.4)) / panes, 0.16, 0.022, 0.028, h - 0.3, 0.03); b.box(0, h * 0.5, 0.022, w - 0.4, 0.028, 0.03);
  b.at(0, h, 0.02, 0, () => crossGable(b, { ...s, pitch: 0.72, over: 0.22 }, w, (h + w * 0.42) / Math.tan(mainPitch) + 0.3, 9));
}

/** Square lookout over the ridge of the villa. */
export function lookout(b: Builder, s: RoofStyle, w: number, h: number): number {
  b.use(s.wall, s.wallColor).box(0, -1.2, 0, w, h + 1.2, w); b.use('concrete', 0xb5aa95).box(0, h - 0.12, 0, w + 0.24, 0.12, w + 0.24, 0.02).box(0, 0.42, 0, w + 0.12, 0.07, w + 0.12);
  for (let k = 0; k < 4; k++) b.at(0, 0, 0, (k * Math.PI) / 2, () => { for (const x of [-1, 0, 1]) { b.use('gloss', 0x18232d).box((x * w) / 3.6, 0.55, w / 2 + 0.005, w * 0.17, h - 0.85, 0.02); b.use('paint', s.trim).box((x * w) / 3.6, 0.5, w / 2 + 0.02, w * 0.21, 0.05, 0.08); } });
  return h + capRoof(b, s, w, h);
}
const capRoof = (b: Builder, s: RoofStyle, w: number, h: number) => { let r = 0; b.at(0, h, 0, 0, () => { r = hip(b, { ...s, over: 0.4 }, w + 0.02, w); }); return r; };
