import * as THREE from 'three';
import type { Look } from '../core/types';
import { SkinBuilder, mix, shade, type Bind, type Pattern, type Ring } from './mesh';

export const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, thighL: 11, shinL: 12, footL: 13, thighR: 14, shinR: 15, footR: 16 } as const;
/** Joint positions in bind pose and parent indices. Left is +x because characters face +z. */
export const JOINTS: { parent: number; p: [number, number, number] }[] = [
  { parent: -1, p: [0, 0.93, 0] }, { parent: 0, p: [0, 1.05, -0.005] }, { parent: 1, p: [0, 1.22, -0.01] }, { parent: 2, p: [0, 1.485, -0.01] }, { parent: 3, p: [0, 1.56, 0] },
  { parent: 2, p: [0.185, 1.415, -0.01] }, { parent: 5, p: [0.185, 1.135, -0.01] }, { parent: 6, p: [0.185, 0.885, -0.01] },
  { parent: 2, p: [-0.185, 1.415, -0.01] }, { parent: 8, p: [-0.185, 1.135, -0.01] }, { parent: 9, p: [-0.185, 0.885, -0.01] },
  { parent: 0, p: [0.092, 0.9, 0] }, { parent: 11, p: [0.092, 0.48, 0.005] }, { parent: 12, p: [0.092, 0.085, -0.01] },
  { parent: 0, p: [-0.092, 0.9, 0] }, { parent: 14, p: [-0.092, 0.48, 0.005] }, { parent: 15, p: [-0.092, 0.085, -0.01] },
];

export type Outfit = 'thief' | 'guard' | 'police' | 'day' | 'night';
interface Style { skin: number; hair: number; top: number; bottom: number; shoes: number; female: boolean; hairStyle: NonNullable<Look['hairStyle']> }

const HEAD: [y: number, rx: number, rz: number, cz: number][] = [
  [1.535, 0.035, 0.04, 0.045], [1.552, 0.056, 0.066, 0.03], [1.58, 0.068, 0.085, 0.016], [1.612, 0.075, 0.095, 0.009], [1.645, 0.079, 0.1, 0.005],
  [1.68, 0.081, 0.103, 0.002], [1.715, 0.081, 0.103, -0.001], [1.75, 0.074, 0.095, -0.004], [1.778, 0.056, 0.074, -0.006], [1.795, 0.03, 0.042, -0.006],
];
const headAt = (y: number) => { let i = 0; while (i < HEAD.length - 2 && HEAD[i + 1][0] < y) i++; const a = HEAD[i], b = HEAD[i + 1], t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))); return a.map((v, k) => v + (b[k] - v) * t); };

function head(b: SkinBuilder, s: Style, o: Outfit) {
  const lip = mix(s.skin, 0x8a3a34, s.female ? 0.45 : 0.22), blush = mix(s.skin, 0xc8604c, 0.16);
  const stubble = !s.female && o !== 'thief' ? mix(s.skin, s.hair, 0.12) : s.skin;
  b.loft([[1.44, 0.062, 0.066, -0.012], [1.5, 0.054, 0.058, -0.006], [1.56, 0.054, 0.06, 0]].map(([y, rx, rz, z], i): Ring => ({ y, rx, rz, z, bone: i < 1 ? B.chest : i < 2 ? B.neck : [B.neck, B.head, 0.6] })), { color: shade(s.skin, 0.88), rough: 0.55, segs: 12 });
  b.loft(HEAD.map(([y, rx, rz, z]) => ({ y, rx, rz, z })), {
    bone: B.head, color: s.skin, rough: 0.52, segs: 20,
    warp: (a, i, p) => {
      const f = Math.max(0, Math.cos(a));
      if (i === 5) p.z -= f ** 6 * 0.006;                       // eye sockets
      if (i === 6) p.z += f ** 4 * 0.004;                       // brow ridge
      if (i >= 1 && i <= 2) p.z += f ** 8 * 0.006;              // chin
      if (i === 3 || i === 4) p.x += Math.sign(p.x) * f * Math.abs(Math.sin(a)) * 0.008; // cheekbones
    },
    paint: (a, i) => (i >= 1 && i <= 3 && Math.cos(a) > -0.1 ? stubble : i === 4 && Math.abs(Math.sin(a)) > 0.4 && Math.cos(a) > 0.2 ? blush : undefined),
  });
  const skin = { color: s.skin, rough: 0.5 };
  for (const x of [-1, 1]) {
    b.ball(x * 0.032, 1.677, 0.0945, 0.0135, 0.0085, 0.008, { color: 0xe9e6df, rough: 0.25 }, B.head, 8);
    b.ball(x * 0.032, 1.677, 0.1005, 0.0065, 0.007, 0.0045, { color: 0x1d1712, rough: 0.1 }, B.head, 7);
    b.box(x * 0.032, 1.6885, 0.098, 0.03, 0.006, 0.012, { color: shade(s.skin, 0.8), rough: 0.6 }, B.head, [0.4, x * 0.25, 0]);
    b.box(x * 0.033, 1.7, 0.0985, 0.034, 0.0065, 0.01, { color: shade(s.hair, 0.75), rough: 0.9 }, B.head, [0, x * 0.28, -x * 0.1]);
    if (o !== 'thief') { b.ball(x * 0.083, 1.665, -0.004, 0.01, 0.027, 0.017, skin, B.head, 8); b.ball(x * 0.088, 1.667, -0.001, 0.005, 0.016, 0.009, { color: shade(s.skin, 0.75), rough: 0.6 }, B.head, 6); }
  }
  b.loft([{ y: 1.688, z: 0.1, rx: 0.007, rz: 0.008 }, { y: 1.665, z: 0.106, rx: 0.0085, rz: 0.011 }, { y: 1.645, z: 0.111, rx: 0.0145, rz: 0.016 }, { y: 1.634, z: 0.104, rx: 0.012, rz: 0.01 }], { bone: B.head, color: s.skin, rough: 0.48, segs: 9 });
  if (o !== 'thief') { b.box(0, 1.6085, 0.1015, 0.044, 0.007, 0.012, { color: lip, rough: 0.45 }, B.head, [0.15, 0, 0]); b.box(0, 1.6, 0.1, 0.036, 0.009, 0.012, { color: lip, rough: 0.4 }, B.head, [-0.15, 0, 0]); }
}

/** Hair shell following the skull; the front hairline is lifted by sinking low front vertices into the head. */
function hair(b: SkinBuilder, s: Style, underHat: boolean) {
  const st = s.hairStyle, surf = { color: s.hair, rough: 0.72 };
  if (st === 'bald') {
    b.loft([1.635, 1.665, 1.695, 1.715].map((y, i) => { const h = headAt(y), k = i === 3 ? 0.98 : 1.045; return { y, rx: h[1] * k, rz: h[2] * k, z: h[3] - 0.004 }; }), { bone: B.head, ...surf, segs: 18, capStart: false, capEnd: false, warp: (a, _i, p) => { if (Math.cos(a) > -0.05) p.multiplyScalar(1).setX(p.x * 0.9).setZ(p.z * 0.85); } });
    return;
  }
  const ys = underHat ? [1.6, 1.635, 1.67, 1.705, 1.73] : [1.6, 1.635, 1.67, 1.705, 1.74, 1.772, 1.797, 1.81], long = st === 'long' || st === 'bun';
  b.loft(ys.map((y) => { const h = headAt(Math.min(1.79, y)), g = y > 1.74 ? 0.013 : 0.011; return { y: y + (y > 1.79 ? 0.004 : 0), rx: h[1] + g, rz: h[2] + g, z: h[3] - 0.004 }; }), {
    bone: B.head, ...surf, segs: 22, capStart: false,
    warp: (a, i, p) => {
      const f = Math.cos(a), line = f > 0.55 ? 1.728 : f > 0.05 ? (long ? 1.68 : 1.67) : long ? 1.6 : 1.61;
      if (p.y < line) { p.x *= 0.86; p.z = p.z * 0.86; }
      if (i > 2) { const w = 1 + 0.02 * Math.sin(a * 9 + i * 1.7); p.x *= w; p.z *= w; }
      if (!underHat && i >= 5 && f > 0.3) p.y += 0.008 * f;
    },
    paint: (a, i) => (i < 5 && Math.sin(a * 11 + i * 2) > 0.5 ? shade(s.hair, 1.08) : undefined),
  });
  if (st === 'long') b.loft([{ y: 1.4, rx: 0.075, rz: 0.018, z: -0.115, bone: [B.head, B.chest, 0.65] }, { y: 1.48, rx: 0.09, rz: 0.03, z: -0.1, bone: [B.head, B.chest, 0.3] }, { y: 1.56, rx: 0.092, rz: 0.045, z: -0.07 }, { y: 1.64, rx: 0.09, rz: 0.06, z: -0.045 }, { y: 1.72, rx: 0.07, rz: 0.05, z: -0.045 }], { bone: B.head, ...surf, segs: 14, paint: (a, i) => (Math.sin(a * 13 + i) > 0.4 ? shade(s.hair, 1.1) : undefined) });
  if (st === 'bun') b.ball(0, underHat ? 1.66 : 1.765, -0.105, 0.048, 0.045, 0.044, surf, B.head, 12);
}

interface Body { pattern?: Pattern; patternLeg?: Pattern; shirt: number; pants: number; sleeve: number; shoulders: number; waist: number; hip: number; chestZ: number; loose: number; hem: number; paintTop?: (a: number, i: number, p: THREE.Vector3) => number | undefined; paintLeg?: (a: number, i: number, p: THREE.Vector3) => number | undefined; paintArm?: (a: number, i: number, p: THREE.Vector3) => number | undefined; bareArms?: number }

function torso(b: SkinBuilder, t: Body, neckline: 'crew' | 'collar' | 'v' | 'hood') {
  const g = t.loose, S = t.shoulders;
  b.loft([
    { y: 0.86, rx: t.hip * 0.93, rz: 0.108 + g, bone: B.hips, n: 2.3 }, { y: 0.93, rx: t.hip, rz: 0.115 + g, bone: B.hips, n: 2.3 }, { y: 1.0, rx: t.hip * 0.96, rz: 0.108 + g, bone: [B.hips, B.spine, 0.35], n: 2.3 },
  ], { color: t.pants, segs: 20, pattern: t.patternLeg });
  b.loft([
    { y: t.hem, rx: t.hip + 0.012 + g * 0.5, rz: 0.122 + g, bone: B.hips }, { y: 0.965, rx: t.hip + 0.008 + g * 0.4, rz: 0.12 + g, bone: [B.hips, B.spine, 0.25] }, { y: 1.03, rx: t.waist + 0.01 + g, rz: 0.108 + g, bone: [B.hips, B.spine, 0.7] },
    { y: 1.1, rx: t.waist + g, rz: 0.103 + g, bone: [B.spine, B.chest, 0.2] }, { y: 1.17, rx: t.waist + 0.012 + g, rz: 0.108 + g * 0.8, bone: [B.spine, B.chest, 0.6] }, { y: 1.25, rx: S * 0.86 + g * 0.6, rz: t.chestZ + g * 0.6, z: 0.004, bone: B.chest },
    { y: 1.33, rx: S * 0.95, rz: t.chestZ + 0.004 + g * 0.4, z: 0.002, bone: B.chest }, { y: 1.4, rx: S * 1.05, rz: 0.104 + g * 0.4, z: -0.006, bone: B.chest, n: 2.4 }, { y: 1.437, rx: S * 0.93, rz: 0.09, z: -0.01, bone: B.chest, n: 2.2 },
    { y: 1.466, rx: 0.118, rz: 0.078, z: -0.012, bone: B.chest }, { y: 1.49, rx: 0.066, rz: 0.069, z: -0.01, bone: [B.chest, B.neck, 0.3] },
  ], {
    color: t.shirt, segs: 24, capStart: false, pattern: t.pattern,
    warp: (a, i, p) => { if (i > 0 && i < 6) { const w = 1 + 0.014 * Math.sin(a * 5 + i * 2.1) + 0.01 * Math.sin(a * 11 - i); p.x *= w; p.z *= w; } if (i >= 5 && i <= 7) p.z += Math.max(0, Math.cos(a * 2)) * (Math.cos(a) > 0 ? 0.008 : 0.004); },
    paint: t.paintTop,
  });
  if (neckline === 'collar' || neckline === 'v') for (const x of [-1, 1]) b.box(x * 0.036, 1.478, 0.063, 0.062, 0.03, 0.012, { color: shade(t.shirt, 1.12) }, B.chest, [0.55, x * 0.5, x * 0.55]);
  if (neckline === 'crew') b.loft([{ y: 1.478, rx: 0.072, rz: 0.074, z: -0.009 }, { y: 1.496, rx: 0.067, rz: 0.071, z: -0.009 }], { bone: [B.chest, B.neck, 0.2], color: shade(t.shirt, 0.82), segs: 16, capStart: false, capEnd: false });
}

function limbs(b: SkinBuilder, t: Body, s: Style, glove: number | null) {
  for (const sd of [1, -1]) {
    const L = sd > 0, arm = L ? B.armL : B.armR, fore = L ? B.foreL : B.foreR, hand = L ? B.handL : B.handR, x = sd * 0.185, g = t.loose * 0.35, bare = t.bareArms;
    const wrinkle = (a: number, i: number, p: THREE.Vector3) => { if (i > 1) p.x += 0.0025 * Math.sin(a * 4 + i * 2.6); if (i > 1) p.z += 0.003 * Math.sin(a * 3 - i * 2.2); };
    const elbow = (w: number): Bind => [arm, fore, w];
    b.loft(([
      { y: 0.9, rx: 0.03 + g, rz: 0.033 + g, bone: [fore, hand, 0.25] }, { y: 0.93, rx: 0.034 + g, rz: 0.037 + g, bone: fore }, { y: 1.0, rx: 0.039 + g, rz: 0.043 + g, bone: fore }, { y: 1.07, rx: 0.044 + g, rz: 0.048 + g, bone: elbow(0.92) }, { y: 1.115, rx: 0.045 + g, rz: 0.049 + g, bone: elbow(0.65) },
      { y: 1.155, rx: 0.046 + g, rz: 0.05 + g, bone: elbow(0.35) }, { y: 1.2, rx: 0.048 + g, rz: 0.053 + g, bone: elbow(0.08) }, { y: 1.28, rx: 0.052 + g, rz: 0.059 + g, bone: arm }, { y: 1.35, rx: 0.054 + g, rz: 0.062 + g, x: -sd * 0.003, bone: arm }, { y: 1.388, rx: 0.048 + g, rz: 0.057 + g, x: -sd * 0.009, bone: arm }, { y: 1.415, rx: 0.036 + g, rz: 0.043 + g, x: -sd * 0.018, bone: arm }, { y: 1.43, rx: 0.018 + g, rz: 0.024 + g, x: -sd * 0.028, bone: arm },
    ] as Ring[]).map((r) => ({ ...r, x: x + (r.x ?? 0), z: -0.01 })), { color: t.sleeve, segs: 14, pattern: bare ? 0 : t.pattern, warp: wrinkle, paint: (a, i, p) => (bare && i < 6 ? s.skin : t.paintArm?.(a, i, p)) });
    if (!bare) b.loft([{ y: 0.893, x, rx: 0.034 + g, rz: 0.037 + g, z: -0.01 }, { y: 0.915, x, rx: 0.036 + g, rz: 0.039 + g, z: -0.01 }], { bone: [fore, hand, 0.2], color: shade(t.sleeve, 0.78), segs: 12 });
    // hand: palm, four curled fingers, thumb
    const hs = { color: glove ?? s.skin, rough: glove ? 0.6 : 0.5 };
    b.loft([{ y: 0.79, x: x - sd * 0.002, rx: 0.017, rz: 0.041, z: -0.004 }, { y: 0.825, x, rx: 0.02, rz: 0.044, z: -0.006 }, { y: 0.865, x, rx: 0.019, rz: 0.036, z: -0.008 }, { y: 0.9, x, rx: 0.022, rz: 0.028, z: -0.01 }], { bone: hand, ...hs, segs: 12, axis: 'y' });
    for (let f = 0; f < 4; f++) {
      const fz = 0.027 - f * 0.0205, len = [0.062, 0.07, 0.066, 0.052][f];
      b.loft([{ y: 0.795, x: x - sd * 0.002, z: fz, rx: 0.0098, rz: 0.0098 }, { y: 0.795 - len * 0.5, x: x - sd * 0.008, z: fz, rx: 0.0092, rz: 0.0092 }, { y: 0.795 - len * 0.88, x: x - sd * 0.02, z: fz, rx: 0.0082, rz: 0.0082 }, { y: 0.795 - len, x: x - sd * 0.026, z: fz, rx: 0.0045, rz: 0.0045 }], { bone: hand, ...hs, segs: 7 });
    }
    b.loft([{ y: 0.862, x: x - sd * 0.006, z: 0.022, rx: 0.012, rz: 0.013 }, { y: 0.83, x: x - sd * 0.014, z: 0.045, rx: 0.011, rz: 0.011 }, { y: 0.8, x: x - sd * 0.02, z: 0.052, rx: 0.0075, rz: 0.0075 }], { bone: hand, ...hs, segs: 7 });

    const thigh = L ? B.thighL : B.thighR, shin = L ? B.shinL : B.shinR, foot = L ? B.footL : B.footR, lx = sd * 0.092, k = t.loose * 0.5, knee = (w: number): Bind => [thigh, shin, w];
    b.loft(([
      { y: 0.075, rx: 0.048 + k, rz: 0.055 + k, z: -0.008, bone: [shin, foot, 0.25] }, { y: 0.12, rx: 0.047 + k, rz: 0.053 + k, z: -0.01, bone: shin }, { y: 0.2, rx: 0.049 + k, rz: 0.057 + k, z: -0.014, bone: shin }, { y: 0.31, rx: 0.055 + k, rz: 0.066 + k, z: -0.016, bone: shin }, { y: 0.41, rx: 0.056 + k, rz: 0.063 + k, z: -0.006, bone: knee(0.9) },
      { y: 0.455, rx: 0.057 + k, rz: 0.064 + k, z: 0.003, bone: knee(0.65) }, { y: 0.505, rx: 0.06 + k, rz: 0.067 + k, z: 0.006, bone: knee(0.35) }, { y: 0.56, rx: 0.065 + k, rz: 0.072 + k, z: 0.004, bone: knee(0.08) }, { y: 0.68, rx: 0.074 + k, rz: 0.084 + k, bone: thigh }, { y: 0.8, rx: 0.081 + k, rz: 0.096 + k, bone: thigh }, { y: 0.88, rx: 0.082 + k, rz: 0.102 + k, bone: [thigh, B.hips, 0.35] }, { y: 0.94, rx: 0.07 + k, rz: 0.09 + k, bone: B.hips },
    ] as Ring[]).map((r) => ({ ...r, x: lx })), { color: t.pants, segs: 16, pattern: t.patternLeg, warp: (a, i, p) => { if (i > 0 && i < 9) { p.x += 0.0035 * Math.sin(a * 4 + i * 2.3) * (i < 7 ? 1.3 : 1); p.z += 0.004 * Math.sin(a * 3 + i * 1.7); } }, paint: t.paintLeg });
  }
}

type ShoeKind = 'boot' | 'shoe' | 'sneaker' | 'slipper';
function shoes(b: SkinBuilder, color: number, kind: ShoeKind) {
  const sole = kind === 'sneaker' ? 0xd9d6cf : kind === 'slipper' ? shade(color, 0.6) : 0x0d0c0c, rough = kind === 'shoe' ? 0.32 : kind === 'boot' ? 0.5 : 0.75, big = kind === 'boot' ? 0.004 : 0;
  for (const sd of [1, -1]) {
    const f = sd > 0 ? B.footL : B.footR, x = sd * 0.094;
    b.loft([[-0.072, 0.026, 0.03, 0.05], [-0.055, 0.037, 0.043, 0.062], [-0.01, 0.041, 0.05, 0.066], [0.05, 0.044, 0.036, 0.05], [0.1, 0.047, 0.028, 0.041], [0.145, 0.041, 0.022, 0.035], [0.17, 0.022, 0.012, 0.028]].map(([z, rx, rz, y]) => ({ z, rx: rx + big, rz: rz + big, y, x, n: 2.5 })), { bone: f, axis: 'z', color, rough, segs: 14 });
    b.loft([[0, 0.96], [0.024, 1.04]].map(([y, k]) => ({ y, x, z: 0.047, rx: 0.046 * k + big, rz: 0.122 * k + big, n: 2.7 })), { bone: f, color: sole, rough: 0.9, segs: 18, warp: (_a, _i, p) => { if (p.z < 0.03) p.x = x + (p.x - x) * 0.84; } });
    if (kind === 'boot') b.loft([{ y: 0.075, rx: 0.053, rz: 0.06 }, { y: 0.13, rx: 0.056, rz: 0.062 }, { y: 0.17, rx: 0.06, rz: 0.066 }].map((r) => ({ ...r, x, z: -0.01 })), { bone: [f, sd > 0 ? B.shinL : B.shinR, 0.6], color, rough, segs: 14 });
    if (kind === 'boot' || kind === 'sneaker') for (let i = 0; i < 4; i++) b.box(x, 0.074 - i * 0.0085 + (kind === 'boot' ? 0.008 : 0), 0.035 + i * 0.021, 0.036, 0.004, 0.006, { color: kind === 'sneaker' ? 0xf1efe8 : 0x2b2622 }, f, [0.45, 0, 0]);
  }
}

const belt = (b: SkinBuilder, hip: number, loose: number, color: number, buckle: number) => {
  b.loft([{ y: 0.985, rx: hip + 0.021 + loose, rz: 0.133 + loose, n: 2.2 }, { y: 1.025, rx: hip + 0.013 + loose, rz: 0.129 + loose, n: 2.2 }], { bone: [B.hips, B.spine, 0.4], color, rough: 0.45, segs: 24, capStart: false, capEnd: false });
  b.box(0, 1.004, 0.136 + loose, 0.045, 0.034, 0.012, { color: buckle, rough: 0.3, metal: 0.9 }, [B.hips, B.spine, 0.4]);
};

function thief(b: SkinBuilder) {
  const s: Style = { skin: 0xc99a78, hair: 0x15120f, top: 0x23272e, bottom: 0x2b2f36, shoes: 0x17181b, female: false, hairStyle: 'short' };
  const t: Body = { shirt: s.top, pants: s.bottom, sleeve: s.top, shoulders: 0.2, waist: 0.15, hip: 0.158, chestZ: 0.12, loose: 0.02, hem: 0.905, paintTop: (_a, i) => (i <= 1 ? 0x191c21 : undefined) };
  head(b, s, 'thief');
  // knitted beanie with a folded cuff, and a neck gaiter pulled over the nose
  b.loft([1.712, 1.74, 1.77, 1.8, 1.82, 1.829].map((y, i) => { const h = headAt(Math.min(1.79, y)), k = [0.016, 0.017, 0.018, 0.017, 0.013, 0.004][i]; return { y, rx: (i > 2 ? [0.06, 0.036, 0.01][i - 3] : h[1]) + k, rz: (i > 2 ? [0.078, 0.048, 0.014][i - 3] : h[2]) + k, z: h[3] - 0.003 }; }), { bone: B.head, color: 0x181a1f, rough: 0.95, pattern: 4, segs: 28, warp: (a, i, p) => { if (Math.cos(a) < -0.2 && i === 0) p.y -= 0.03; } });
  b.loft([1.7, 1.707, 1.735, 1.742].map((y, i) => { const h = headAt(y), k = i === 0 || i === 3 ? 0.017 : 0.024; return { y, rx: h[1] + k, rz: h[2] + k, z: h[3] - 0.002 }; }), { bone: B.head, color: 0x20232a, rough: 0.95, pattern: 4, segs: 28, capStart: false, capEnd: false, warp: (a, _i, p) => { if (Math.cos(a) < -0.1) p.y -= 0.028 * -Math.cos(a); } });
  b.loft([{ y: 1.49, rx: 0.078, rz: 0.084, z: 0, bone: [B.chest, B.neck, 0.6] as Bind }, { y: 1.53, rx: 0.07, rz: 0.085, z: 0.012, bone: [B.neck, B.head, 0.6] as Bind }, { y: 1.565, rx: 0.074, rz: 0.092, z: 0.018 }, { y: 1.6, rx: 0.081, rz: 0.104, z: 0.013 }, { y: 1.632, rx: 0.084, rz: 0.112, z: 0.011 }, { y: 1.652, rx: 0.084, rz: 0.113, z: 0.008 }], { bone: B.head, color: 0x121317, rough: 0.92, segs: 22, capStart: false, capEnd: false, warp: (a, i, p) => { if (i > 2) p.z += Math.max(0, Math.cos(a)) ** 10 * 0.012; if (i > 0 && i < 4) { const w = 1 + 0.02 * Math.sin(a * 6 + i * 2); p.x *= w; p.z *= w; } } });
  torso(b, t, 'hood');
  limbs(b, t, s, 0x0e0f12);
  shoes(b, s.shoes, 'boot');
  // hood bunched behind the neck, drawstrings, kangaroo pocket, zip
  b.loft([{ y: 1.4, rx: 0.075, rz: 0.03, z: -0.12 }, { y: 1.44, rx: 0.115, rz: 0.055, z: -0.105 }, { y: 1.49, rx: 0.118, rz: 0.068, z: -0.085 }, { y: 1.53, rx: 0.098, rz: 0.055, z: -0.08 }, { y: 1.545, rx: 0.07, rz: 0.03, z: -0.08 }], { bone: B.chest, color: 0x282c34, segs: 18, warp: (a, i, p) => { p.y += 0.008 * Math.sin(a * 3 + i); } });
  b.loft([{ y: 1.455, rx: 0.108, rz: 0.094, z: -0.004 }, { y: 1.485, rx: 0.098, rz: 0.09, z: 0.002 }, { y: 1.51, rx: 0.086, rz: 0.084, z: -0.002 }], { bone: [B.chest, B.neck, 0.2], color: 0x282c34, segs: 20, capStart: false, capEnd: false });
  for (const x of [-1, 1]) b.strap([[x * 0.03, 1.47, 0.092], [x * 0.032, 1.42, 0.118], [x * 0.034, 1.36, 0.135], [x * 0.036, 1.31, 0.139]], 0.007, 0.005, { color: 0x8b8f96 }, B.chest, () => v(0, 0, 1));
  b.loft([{ y: 0.98, rx: 0.115, rz: 0.012, z: 0.146 }, { y: 1.05, rx: 0.1, rz: 0.012, z: 0.135 }, { y: 1.1, rx: 0.068, rz: 0.01, z: 0.129 }], { bone: [B.hips, B.spine, 0.7], color: 0x1f2329, segs: 14, warp: (_a, _i, p) => { p.z -= p.x * p.x * 1.6; } });
  // cargo pockets and knee panels
  for (const sd of [1, -1]) { const th = sd > 0 ? B.thighL : B.thighR, sh = sd > 0 ? B.shinL : B.shinR; b.box(sd * 0.178, 0.66, 0, 0.026, 0.15, 0.115, { color: 0x25292f }, th, [0, 0, sd * -0.05]); b.box(sd * 0.187, 0.72, 0, 0.018, 0.036, 0.12, { color: 0x1d2025 }, th, [0, 0, sd * -0.05]); b.loft([{ y: 0.4, rx: 0.045, rz: 0.012, z: 0.066, x: sd * 0.092 }, { y: 0.47, rx: 0.052, rz: 0.014, z: 0.076, x: sd * 0.092 }, { y: 0.54, rx: 0.045, rz: 0.012, z: 0.074, x: sd * 0.092 }], { bone: [th, sh, 0.5], color: 0x1b1e22, segs: 12 }); }
  // backpack: body, lid, front pocket, side pouches, rolled mat, straps
  const pk = 0x333a3c, dark = 0x1c2022, bz = -0.235;
  b.loft([[1.0, 0.115, 0.06], [1.02, 0.14, 0.078], [1.12, 0.15, 0.09], [1.25, 0.15, 0.092], [1.36, 0.14, 0.083], [1.41, 0.122, 0.066], [1.425, 0.09, 0.04]].map(([y, rx, rz]) => ({ y, rx, rz, z: bz, n: 3.6 })), { bone: B.chest, color: pk, segs: 24, warp: (a, i, p) => { if (i > 0 && i < 5) { p.x += 0.003 * Math.sin(p.y * 40 + a * 3); p.z += 0.004 * Math.sin(a * 5 + i * 2); } } });
  b.loft([[1.37, 0.146, 0.09], [1.4, 0.148, 0.092], [1.435, 0.13, 0.074], [1.448, 0.09, 0.045]].map(([y, rx, rz]) => ({ y, rx, rz, z: bz - 0.004, n: 3.4 })), { bone: B.chest, color: 0x3b4345, segs: 24 });
  b.loft([[1.04, 0.1, 0.018], [1.06, 0.115, 0.028], [1.17, 0.115, 0.03], [1.21, 0.1, 0.016]].map(([y, rx, rz]) => ({ y, rx, rz, z: bz - 0.1, n: 3.2 })), { bone: B.chest, color: 0x2b3133, segs: 18 });
  b.box(0, 1.215, bz - 0.108, 0.2, 0.012, 0.012, { color: 0x9aa0a4, rough: 0.35, metal: 0.8 }, B.chest);
  for (const x of [-1, 1]) {
    b.loft([[1.04, 0.022, 0.045], [1.06, 0.03, 0.055], [1.16, 0.03, 0.055], [1.18, 0.024, 0.045]].map(([y, rx, rz]) => ({ y, rx, rz, z: bz + 0.005, x: x * 0.165, n: 3 })), { bone: B.chest, color: 0x2b3133, segs: 12 });
    b.box(x * 0.075, 1.32, bz - 0.097, 0.02, 0.17, 0.008, { color: dark }, B.chest, [-0.08, 0, 0]); b.box(x * 0.075, 1.275, bz - 0.104, 0.03, 0.022, 0.01, { color: 0x0b0c0d, rough: 0.4 }, B.chest);
    b.strap([[x * 0.1, 1.41, -0.16], [x * 0.107, 1.47, -0.09], [x * 0.11, 1.482, -0.02], [x * 0.112, 1.445, 0.075], [x * 0.115, 1.37, 0.128], [x * 0.122, 1.27, 0.136], [x * 0.145, 1.17, 0.105], [x * 0.18, 1.09, 0.03], [x * 0.16, 1.05, -0.12]], 0.044, 0.012, { color: dark, rough: 0.7 }, (i) => (i > 6 ? [B.chest, B.spine, 0.5] : B.chest), (p) => v(p.x * 0.5, Math.max(0, p.y - 1.36) * 4, p.z + 0.02));
  }
  b.strap([[-0.11, 1.33, 0.142], [0, 1.332, 0.15], [0.11, 1.33, 0.142]], 0.02, 0.006, { color: dark }, B.chest, () => v(0, 0, 1));
  b.box(0, 1.332, 0.156, 0.035, 0.026, 0.01, { color: 0x0b0c0d, rough: 0.35 }, B.chest);
  b.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 14).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(0, 0.965, bz + 0.01), { color: 0x4a4234, rough: 0.9 }, [B.chest, B.spine, 0.4]);
  for (const x of [-0.09, 0.09]) b.geo(new THREE.CylinderGeometry(0.048, 0.048, 0.022, 14).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(x, 0.965, bz + 0.01), { color: dark }, [B.chest, B.spine, 0.4]);
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function uniform(b: SkinBuilder, police: boolean, variant: number) {
  const skins = [0xdca985, 0x8a5a3e, 0xe8c0a0, 0xb67f58], hairs = [0x2a1d14, 0x100d0b, 0x5b3d25, 0x1b1512];
  const s: Style = { skin: skins[variant % 4], hair: hairs[variant % 4], top: police ? 0x1c2740 : 0x9aa7b4, bottom: police ? 0x161d2e : 0x272b33, shoes: 0x0c0c0e, female: variant % 4 === 2, hairStyle: variant % 4 === 2 ? 'bun' : 'short' };
  const t: Body = { shirt: s.top, pants: s.bottom, sleeve: s.top, shoulders: 0.2, waist: 0.156, hip: 0.158, chestZ: 0.124, loose: 0.01, hem: 0.95, paintLeg: (a, _i, p) => (Math.abs(Math.cos(a)) < 0.2 && Math.abs(p.x) > 0.1 ? (police ? 0x2f4a86 : 0x14161a) : undefined) };
  head(b, s, 'day'); hair(b, s, true); torso(b, t, 'collar'); limbs(b, t, s, null); shoes(b, s.shoes, police ? 'boot' : 'shoe'); belt(b, t.hip, t.loose, 0x0e0e10, 0xb9a15a);
  // peaked cap
  const cap = police ? 0x131b2e : 0x2a2f38, trim = police ? 0xc7a548 : 0xaab0b8;
  b.loft([[1.715, 0.012], [1.75, 0.014]].map(([y, k]) => { const h = headAt(y - 0.02); return { y, rx: h[1] + k, rz: h[2] + k, z: h[3] }; }), { bone: B.head, color: shade(cap, 0.8), segs: 24, capStart: false, capEnd: false });
  b.loft([{ y: 1.748, rx: 0.098, rz: 0.118, z: 0.004 }, { y: 1.776, rx: 0.128, rz: 0.146, z: 0.006 }, { y: 1.796, rx: 0.13, rz: 0.146, z: 0.002 }, { y: 1.812, rx: 0.1, rz: 0.115, z: -0.004 }, { y: 1.817, rx: 0.04, rz: 0.05, z: -0.004 }], { bone: B.head, color: cap, segs: 24, warp: (a, i, p) => { if (i > 0) p.y += 0.014 * Math.cos(a); } });
  b.loft([{ y: 1.733, rx: 0.084, rz: 0.055, z: 0.105 }, { y: 1.74, rx: 0.088, rz: 0.058, z: 0.1 }], { bone: B.head, color: 0x08090b, rough: 0.12, segs: 20, warp: (_a, _i, p) => { p.y -= Math.max(0, p.z - 0.08) * 0.35; if (p.z < 0.07) p.z = 0.07; } });
  b.strap([[-0.088, 1.745, 0.062], [-0.05, 1.745, 0.104], [0, 1.745, 0.119], [0.05, 1.745, 0.104], [0.088, 1.745, 0.062]], 0.01, 0.004, { color: trim, rough: 0.3, metal: 0.8 }, B.head, (p) => v(p.x, 0, p.z));
  b.ball(0, 1.772, 0.142, 0.016, 0.019, 0.006, { color: trim, rough: 0.25, metal: 0.9 }, B.head, 8);
  // tie, badge, name plate, epaulettes, shoulder patches
  b.loft([{ y: 1.1, rx: 0.008, rz: 0.006, z: 0.122 }, { y: 1.14, rx: 0.027, rz: 0.008, z: 0.126 }, { y: 1.25, rx: 0.024, rz: 0.008, z: 0.139 }, { y: 1.35, rx: 0.019, rz: 0.008, z: 0.139 }, { y: 1.4, rx: 0.015, rz: 0.008, z: 0.121 }, { y: 1.455, rx: 0.017, rz: 0.01, z: 0.09 }], { bone: B.chest, color: police ? 0x0b0f18 : 0x1a1d24, rough: 0.6, segs: 8 });
  for (const x of [-1, 1]) { b.box(x * 0.14, 1.452, -0.008, 0.095, 0.01, 0.045, { color: police ? 0x111828 : 0x20242c }, B.chest, [0, 0, -x * 0.42]); b.ball(x * 0.105, 1.468, -0.008, 0.006, 0.004, 0.006, { color: trim, metal: 0.9, rough: 0.3 }, B.chest, 6); b.box(x * 0.246, 1.35, -0.01, 0.008, 0.055, 0.05, { color: police ? 0xc7a548 : 0xd8dce0 }, x > 0 ? B.armL : B.armR); b.box(x * 0.249, 1.35, -0.01, 0.008, 0.04, 0.035, { color: police ? 0x16213a : 0x2a4a68 }, x > 0 ? B.armL : B.armR); }
  // duty belt: radio, holster, pouches, cuffs
  const bb: Bind = [B.hips, B.spine, 0.3];
  b.box(0.17, 1.0, 0.045, 0.04, 0.1, 0.055, { color: 0x101114, rough: 0.5 }, bb); b.box(0.17, 1.075, 0.055, 0.012, 0.075, 0.012, { color: 0x050506 }, bb);
  b.box(-0.178, 0.94, 0.0, 0.045, 0.16, 0.075, { color: 0x121214, rough: 0.42 }, [B.hips, B.thighR, 0.4]); b.box(-0.182, 1.02, -0.012, 0.03, 0.05, 0.05, { color: 0x1f2022, rough: 0.35, metal: 0.4 }, bb);
  b.box(0.1, 0.995, 0.122, 0.05, 0.05, 0.026, { color: 0x101114, rough: 0.45 }, bb); b.box(-0.095, 0.995, 0.122, 0.05, 0.05, 0.026, { color: 0x101114, rough: 0.45 }, bb); b.box(0.07, 0.995, -0.135, 0.07, 0.05, 0.026, { color: 0x101114, rough: 0.45 }, bb);
  b.geo(new THREE.TorusGeometry(0.019, 0.0035, 6, 14), new THREE.Matrix4().makeTranslation(-0.06, 0.985, -0.14), { color: 0xb4b8bd, rough: 0.25, metal: 1 }, bb);
  // shoulder microphone and cord
  b.box(0.098, 1.4, 0.112, 0.03, 0.045, 0.022, { color: 0x0a0a0c, rough: 0.5 }, B.chest, [0.4, 0, 0]);
  b.strap([[0.1, 1.38, 0.13], [0.135, 1.28, 0.135], [0.165, 1.14, 0.09], [0.178, 1.05, 0.06]], 0.007, 0.006, { color: 0x070708 }, (i) => (i > 2 ? B.spine : B.chest), (p) => v(p.x, 0, p.z));
  if (police) {
    const vest = 0x0f1420;
    b.loft([{ y: 1.06, rx: 0.17, rz: 0.13, bone: [B.spine, B.chest, 0.1] as Bind }, { y: 1.09, rx: 0.174, rz: 0.134, bone: [B.spine, B.chest, 0.2] as Bind }, { y: 1.19, rx: 0.184, rz: 0.142, bone: [B.spine, B.chest, 0.7] as Bind }, { y: 1.3, rx: 0.192, rz: 0.15 }, { y: 1.37, rx: 0.17, rz: 0.142, z: -0.002 }, { y: 1.42, rx: 0.135, rz: 0.122, z: -0.005 }], { bone: B.chest, color: vest, rough: 0.8, segs: 24, capStart: false, capEnd: false });
    for (const x of [-1, 1]) { b.strap([[x * 0.1, 1.41, -0.12], [x * 0.112, 1.47, -0.05], [x * 0.112, 1.472, 0.01], [x * 0.105, 1.41, 0.105]], 0.05, 0.014, { color: vest }, B.chest, (p) => v(0, Math.max(0, p.y - 1.38) * 6, p.z + 0.02)); b.box(x * 0.07, 1.155, 0.153, 0.06, 0.085, 0.03, { color: 0x151b29 }, [B.spine, B.chest, 0.6]); b.box(x * 0.07, 1.187, 0.163, 0.064, 0.022, 0.02, { color: 0x0b0f18 }, [B.spine, B.chest, 0.6]); }
    b.loft([{ y: 1.285, rx: 0.004, rz: 0.004, z: 0.158 }, { y: 1.305, rx: 0.02, rz: 0.006, z: 0.156 }, { y: 1.33, rx: 0.022, rz: 0.006, z: 0.152 }, { y: 1.345, rx: 0.012, rz: 0.005, z: 0.149 }].map((r) => ({ ...r, x: 0.075 })), { bone: B.chest, color: 0xd9b757, rough: 0.22, metal: 0.95, segs: 10 });
  } else {
    b.ball(0.08, 1.33, 0.125, 0.018, 0.022, 0.006, { color: 0xc8ccd2, rough: 0.25, metal: 0.95 }, B.chest, 9); b.box(-0.078, 1.335, 0.124, 0.055, 0.014, 0.006, { color: 0x1b1e24, rough: 0.3 }, B.chest);
  }
}

function resident(b: SkinBuilder, look: Look, night: boolean) {
  const s: Style = { skin: look.skin, hair: look.hair, top: look.top, bottom: look.bottom, shoes: look.shoes, female: !!look.female, hairStyle: look.hairStyle ?? 'short' };
  const f = s.female, kind = (look.top ^ (look.bottom >> 3) ^ look.hair) % 3;
  const base: Body = { shirt: s.top, pants: s.bottom, sleeve: s.top, shoulders: f ? 0.17 : 0.194, waist: f ? 0.122 : 0.15, hip: f ? 0.16 : 0.152, chestZ: f ? 0.117 : 0.118, loose: 0.006, hem: 0.925 };
  head(b, s, night ? 'night' : 'day'); hair(b, s, s.hairStyle === 'cap' && !night);
  if (night) {
    const cloth = mix(mix(look.top, 0x9fb4cf, 0.55), 0xffffff, 0.2);
    const t: Body = { ...base, shirt: cloth, sleeve: cloth, pants: cloth, loose: 0.018, hem: 0.875, waist: base.waist + 0.012, pattern: 1, patternLeg: 1 };
    torso(b, t, 'v'); limbs(b, t, s, null); shoes(b, mix(look.top, 0x4a3a32, 0.6), 'slipper');
    b.box(0, 1.19, 0.137, 0.018, 0.5, 0.008, { color: shade(cloth, 1.15) }, [B.spine, B.chest, 0.6], [-0.02, 0, 0]);
    for (let i = 0; i < 4; i++) b.ball(0, 1.02 + i * 0.1, 0.143 + (i === 3 ? -0.002 : 0), 0.008, 0.008, 0.004, { color: 0xf0ede4, rough: 0.3 }, i < 1 ? B.spine : B.chest, 6);
    b.box(f ? 0.066 : 0.08, 1.3, 0.13, 0.068, 0.07, 0.008, { color: shade(cloth, 1.08) }, B.chest, [0, 0.35, 0]);
    return;
  }
  const t: Body = { ...base };
  if (kind === 0) { const dark = shade(s.top, 0.72); t.paintTop = (_a, i) => (i === 0 ? dark : undefined); t.loose = 0.012; }
  if (kind === 1) { t.bareArms = 1; if (f) t.pattern = 2; }
  if (kind === 2) t.pattern = 3;
  const sneaker = look.shoes > 0x808080;
  torso(b, t, kind === 2 ? 'collar' : 'crew'); limbs(b, t, s, null); shoes(b, look.shoes, sneaker ? 'sneaker' : 'shoe');
  if (kind !== 0) belt(b, t.hip, t.loose, shade(look.shoes, 0.5), 0xa8a294);
  if (kind === 2) for (let i = 0; i < 4; i++) b.ball(0, 1.1 + i * 0.09, base.chestZ + (i === 0 ? -0.002 : 0.012), 0.006, 0.006, 0.003, { color: 0xece6d8, rough: 0.3 }, B.chest, 6);
  if (f) b.strap([[-0.05, 1.47, 0.066], [-0.025, 1.43, 0.1], [0, 1.41, 0.116], [0.025, 1.43, 0.1], [0.05, 1.47, 0.066]], 0.004, 0.004, { color: 0xd9b24c, rough: 0.2, metal: 1 }, B.chest, () => v(0, 0.2, 1));
  else b.box(0.187, 0.905, -0.01, 0.075, 0.018, 0.08, { color: 0x15161a, rough: 0.3, metal: 0.5 }, B.foreL);
}

const cache = new Map<string, THREE.BufferGeometry>();
/** Geometry for an outfit; identical outfits share one buffer. */
export function humanGeometry(outfit: Outfit, look?: Look, variant = 0): THREE.BufferGeometry {
  const key = `${outfit}|${outfit === 'day' || outfit === 'night' ? JSON.stringify(look) : variant % 4}`, hit = cache.get(key);
  if (hit) return hit;
  const b = new SkinBuilder();
  if (outfit === 'thief') thief(b); else if (outfit === 'guard' || outfit === 'police') uniform(b, outfit === 'police', variant); else resident(b, look ?? { skin: 0xd9a583, hair: 0x2a211b, top: 0x4a5d73, bottom: 0x2f333b, shoes: 0x2a1f18 }, outfit === 'night');
  const g = b.build(1.5, 0.9);
  cache.set(key, g);
  return g;
}
