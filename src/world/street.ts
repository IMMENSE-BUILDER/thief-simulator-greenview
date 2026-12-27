import * as THREE from 'three';
import type { House } from '../core/types';
import { STREET } from '../data/compile';
import type { Builder } from './builder';
import type { Foliage } from './foliage';
import type { MatId } from './materials';
import type { RoomTable, Slots } from './slots';
import { hash2, rng, signRow } from './textures';

type P = [number, number];
const FAR = 170;

/** Outline of the road and turning circle grown by `pad`, counter-clockwise seen from above in (x, -z). */
export function roadOutline(pad: number, x1 = FAR): P[] {
  const { bulb } = STREET, w = STREET.halfWidth + pad, r = bulb.r + pad, a0 = Math.asin(w / r), n = 56, out: P[] = [[x1, w]];
  for (let i = 0; i <= n; i++) { const a = a0 + ((Math.PI * 2 - a0 * 2) * i) / n; out.push([bulb.x + Math.cos(a) * r, bulb.z + Math.sin(a) * r]); }
  out.push([x1, -w]); return out;
}
/** Band between two outlines of the road. */
function band(b: Builder, mat: MatId, color: number, p0: number, p1: number, y: number) {
  const a = roadOutline(p0), c = roadOutline(p1); b.use(mat, color);
  for (let i = 0; i + 1 < a.length; i++) {
    // Long straight pieces are split so light falloff and texture detail stay even.
    const l = Math.hypot(a[i + 1][0] - a[i][0], a[i + 1][1] - a[i][1]), n = Math.max(1, Math.ceil(l / 12)), m = (p: P, q: P, t: number): P => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    for (let k = 0; k < n; k++) { const p = m(a[i], a[i + 1], k / n), q = m(a[i], a[i + 1], (k + 1) / n), s = m(c[i], c[i + 1], (k + 1) / n), t = m(c[i], c[i + 1], k / n); b.quad([p[0], y, p[1]], [q[0], y, q[1]], [s[0], y, s[1]], [t[0], y, t[1]]); }
  }
}
function edge(b: Builder, pad: number, y0: number, y1: number, inward: boolean) { const a = roadOutline(pad); for (let i = 0; i + 1 < a.length; i++) { const [p, q] = inward ? [a[i + 1], a[i]] : [a[i], a[i + 1]]; b.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]); } }

export interface StreetParts { lamps: number[]; booth: number; arms: { slot: number; side: 1 | -1 }[] }

export function buildStreet(b: Builder, houses: House[], slots: Slots, rooms: RoomTable, foliage: Foliage): StreetParts {
  const { bulb, halfWidth: hw, gateX } = STREET, r = rng(12);
  b.slot = 0; b.room = 0;
  // Ground: road first, then curb, verge, sidewalk. The lawn lies just below everything else.
  b.use('asphalt', 0x565a5f); for (let x = STREET.x0 - 6; x < FAR; x += 16) b.quad([x, -0.012, hw], [Math.min(FAR, x + 16), -0.012, hw], [Math.min(FAR, x + 16), -0.012, -hw], [x, -0.012, -hw]);
  for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.28319, c = ((i + 1) / 40) * 6.28319; b.poly([[bulb.x, -0.013, bulb.z], [bulb.x + Math.cos(c) * bulb.r, -0.013, bulb.z + Math.sin(c) * bulb.r], [bulb.x + Math.cos(a) * bulb.r, -0.013, bulb.z + Math.sin(a) * bulb.r]]); }
  b.use('lawn', 0x66734a); for (let x = -160; x < FAR; x += 22) for (let z = -88; z < 88; z += 22) b.quad([x, -0.022, z + 22], [x + 22, -0.022, z + 22], [x + 22, -0.022, z], [x, -0.022, z]);
  band(b, 'concrete', 0x8c8a83, -0.42, 0, -0.008); band(b, 'concrete', 0xb3b0a6, 0, 0.17, 0.045); b.use('concrete', 0xa5a298); edge(b, 0, -0.02, 0.045, true); edge(b, 0.17, -0.03, 0.045, false);
  band(b, 'slab', 0xa8a59b, STREET.verge, STREET.verge + STREET.sidewalk, -0.004);

  // Paint on the road.
  const line = (x0: number, z0: number, x1: number, z1: number, w: number, color: number) => { const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), nx = (-dz / l) * w * 0.5, nz = (dx / l) * w * 0.5; b.use('concrete', color).quad([x0 + nx, -0.006, z0 + nz], [x1 + nx, -0.006, z1 + nz], [x1 - nx, -0.006, z1 - nz], [x0 - nx, -0.006, z0 - nz]); };
  for (let x = -40; x < FAR; x += 4.2) if (Math.abs(x - gateX) > 5) line(x, 0, x + 2.1, 0, 0.13, 0xd9c98a);
  line(gateX - 4, hw - 0.5, gateX - 4, 0.15, 0.4, 0xe2e0d8); for (const z of [-0.2, 0.2]) line(gateX - 9, z, gateX + 9, z, 0.1, 0xd9c98a);
  for (let i = 0; i < 6; i++) line(44.6 + i * 0.62, -hw + 0.5, 44.6 + i * 0.62, hw - 0.5, 0.36, 0xdcdad2);
  // Turning circle: a planted island of paint and arrows.
  for (let i = 0; i < 26; i++) if (i % 2) { const a = (i / 26) * 6.283, c = ((i + 0.9) / 26) * 6.283, q = 5.2; line(bulb.x + Math.cos(a) * q, Math.sin(a) * q, bulb.x + Math.cos(c) * q, Math.sin(c) * q, 0.12, 0xd9c98a); }

  // Drains, manholes, patches, oil and tyre marks.
  const manhole = (x: number, z: number) => { b.use('metal', 0x4a4d50).cyl(x, -0.014, z, 0.36, 0.012, 22); b.use('metal', 0x33363a); for (let i = -2; i <= 2; i++) b.box(x, -0.002, z + i * 0.11, 0.5 - Math.abs(i) * 0.08, 0.003, 0.03); };
  manhole(66, 1.2); manhole(30, -1.4); manhole(-4, 1.3); manhole(-34, -1); manhole(bulb.x + 2, -2);
  for (const [x, s] of [[72, 1], [50, -1], [31, 1], [2, -1], [-22, 1], [-38, -1]] as P[]) { b.use('metal', 0x2c2f32).box(x, -0.012, s * (hw - 0.24), 0.9, 0.01, 0.36); b.use('metal', 0x5a5e62); for (let i = 0; i < 8; i++) b.box(x - 0.39 + i * 0.11, -0.003, s * (hw - 0.24), 0.035, 0.006, 0.34); b.use('paint', 0x101214).box(x, -0.01, s * hw, 0.95, 0.05, 0.02); }
  b.use('decal-shadow', 0x6b5f55); for (let i = 0; i < 26; i++) { const x = -60 + r() * 150, z = (r() - 0.5) * 6, s = 0.6 + r() * 1.6; b.soft('stain', x, -0.004, z, s, s * (0.6 + r() * 0.6)); }
  for (const h of houses) for (const s of h.surfaces) if (s.use === 'driveway') for (let i = 0; i < 3; i++) b.soft('stain', s.x0 + (0.2 + r() * 0.6) * (s.x1 - s.x0), 0.008, s.z0 + r() * (s.z1 - s.z0), 0.8 + r() * 1.2, 0.8 + r() * 1.2);

  // The estate's drive curves from its gate to the turning circle; its footpath runs straight to the pavement.
  for (const h of houses) if (h.quarter === 1) for (const s of h.surfaces) if (Math.abs(s.x1 - h.lot.x1) < 0.1) {
    if (s.use === 'driveway') { const w = (s.z1 - s.z0) / 2, zc = (s.z0 + s.z1) / 2, n = 14, at = (t: number): [P, P] => { const x = s.x1 + (bulb.x - 4.2 - s.x1) * t, z = zc + (-10.6 - zc) * t * t, dx = bulb.x - 4.2 - s.x1, dz = 2 * t * (-10.6 - zc), l = Math.hypot(dx, dz), k = w * (1 - t * 0.12); return [[x - (dz / l) * k, z + (dx / l) * k], [x + (dz / l) * k, z - (dx / l) * k]]; }; b.use('slab', 0xa9a69c); for (let i = 0; i < n; i++) { const [a, c] = at(i / n), [e, f] = at((i + 1) / n); b.quad([a[0], 0.048, a[1]], [e[0], 0.048, e[1]], [f[0], 0.048, f[1]], [c[0], 0.048, c[1]]); } }
    else if (s.use === 'path') b.use('tile', 0xc2b8a4).quad([s.x1, 0.047, s.z1], [bulb.x - bulb.r + 0.12, 0.047, s.z1], [bulb.x - bulb.r + 0.12, 0.047, s.z0], [s.x1, 0.047, s.z0]);
  }

  // Street lamps: tapered pole, curved arm over the road, flat head.
  const lamps = STREET.lamps.map(([x, z]) => {
    const slot = slots.alloc(), dir = -Math.sign(z), yaw = dir > 0 ? 0 : Math.PI;
    b.slot = slot; b.at(x, 0, z, yaw, () => {
      b.use('concrete', 0x8c8a83).cyl(0, 0, 0, 0.24, 0.12, 14, 0.2); b.use('metal', 0x3d4347).cyl(0, 0.12, 0, 0.1, 0.5, 12, 0.075).cyl(0, 0.62, 0, 0.066, 4.5, 10, 0.045); let p: [number, number, number] = [0, 5.1, 0]; for (let i = 1; i <= 7; i++) { const t = i / 7, n: [number, number, number] = [0, 5.1 + Math.sin(t * 1.57) * 0.42, t * 1.15]; b.bar(p, n, 0.036, 8); p = n; }
      b.tilt(0, 5.44, 1.38, 0.06, 0, 0, () => { b.use('metal', 0x33383c).box(0, 0, 0, 0.27, 0.09, 0.62, 0.035); b.use('lamp', 0xffc980).box(0, -0.018, 0.02, 0.2, 0.02, 0.46, 0.006); });
    });
    b.slot = 0; b.use('decal-shadow', 0xffffff).soft('pool', x, 0.0, z, 0.9, 0.9);
    return slot;
  });

  // ------------------------------------------------------------ exit gate
  const booth = slots.alloc(), bz = -(hw + 1.9); b.slot = booth;
  b.at(gateX, 0, bz, 0, () => {
    b.use('concrete', 0x9a978e).box(0, 0, 0, 3.2, 0.14, 2.4, 0.02); b.use('brick', 0x7f4b3d).box(0, 0.14, -1.0, 2.6, 2.5, 0.14).box(-1.23, 0.14, 0, 0.14, 0.9, 1.9).box(1.23, 0.14, 0, 0.14, 0.9, 1.9).box(0, 0.14, 0.95, 2.6, 0.9, 0.14);
    b.use('paint', 0xe4dfd2); for (const x of [-1.23, 1.23]) for (const z of [-0.93, 0.93]) b.box(x, 0.14, z, 0.16, 2.5, 0.16); b.box(0, 1.04, 0.95, 2.6, 0.07, 0.24, 0.01).box(0, 1.04, 0, 2.6, 0.03, 1.9); b.use('glass', 0xa9c9d6).box(0, 1.1, 0.95, 2.3, 1.42, 0.012).box(-1.23, 1.1, 0, 0.012, 1.42, 1.7).box(1.23, 1.1, 0, 0.012, 1.42, 1.7);
    b.use('metal', 0x2f353a).box(0, 2.64, 0, 3.5, 0.16, 2.8, 0.03).box(0, 2.8, 0, 2.8, 0.1, 2.1, 0.03); b.use('sign', 0xf4efdf).sign(signRow('CHECKPOINT'), 0, 2.72, 1.405, 2.2, 0.15); b.use('lamp', 0xffe3b4).box(0, 2.6, 0, 1.2, 0.03, 0.3); b.use('led', 0x4a7f94).box(0.5, 1.1, -0.3, 0.5, 0.32, 0.03); b.use('paint', 0x1d2023).cyl(-0.5, 0.14, -0.1, 0.18, 0.5, 12);
  });
  const arms = ([1, -1] as const).map((side) => {
    const z = side * (hw + 0.45), slot = slots.alloc([gateX - side * 1.2, 1.0, z], 1); b.slot = 0;
    b.use('metal', 0xd0a52c).box(gateX - side * 1.2, 0, z, 0.36, 1.12, 0.36, 0.02); b.use('paint', 0x1d2023).box(gateX - side * 1.2, 1.12, z, 0.3, 0.06, 0.3); b.use('led', 0xff3a28).cyl(gateX - side * 1.2, 1.18, z, 0.06, 0.1, 10);
    b.slot = slot; const n = 9, l = hw + 0.15; for (let i = 0; i < n; i++) b.use('paint', i % 2 ? 0xc3271c : 0xeeebe2).box(gateX - side * 1.2, 0.95, z - side * ((i + 0.5) * l) / n, 0.07, 0.11, l / n); b.slot = 0; return { slot, side };
  });
  // Entrance walls with the neighbourhood's name.
  for (const s of [-1, 1]) {
    const z = s * (hw + 5.4), len = 5; b.use('stone', 0x988f80).box(gateX, 0, z, 0.5, 1.5, len).box(gateX, 0, z - s * (len / 2), 0.9, 2.3, 0.9).box(gateX, 0, z + s * (len / 2), 0.8, 1.9, 0.8); b.use('concrete', 0xc6beae).box(gateX, 1.5, z, 0.66, 0.1, len - 0.8, 0.02).box(gateX, 2.3, z - s * (len / 2), 1.06, 0.14, 1.06, 0.03).box(gateX, 1.9, z + s * (len / 2), 0.94, 0.12, 0.94, 0.03);
    for (const d of [-1, 1]) b.at(gateX + d * 0.262, 0.85, z, (d * Math.PI) / 2, () => { b.use('paint', 0x23282c).box(0, -0.3, 0, 3.4, 0.62, 0.03, 0.01); b.use('sign', 0xe7d3a0).sign(signRow('GREENVIEW TERRACE'), 0, 0.01, 0.034, 3.2, 0.36); }); b.use('lamp', 0xffdfa8).lathe(gateX, 2.44, z - s * (len / 2), [[0, 0], [0.12, 0], [0.17, 0.18], [0.12, 0.32], [0, 0.36]], 10);
    b.use('wood', 0x7f6449); for (let i = 0; i < 12; i++) { const zz = s * (hw + 8.6 + i * 2.6); b.box(gateX, 0, zz, 0.12, 1.3, 0.12); b.box(gateX, 0.95, zz + s * 1.3, 0.05, 0.13, 2.6).box(gateX, 0.5, zz + s * 1.3, 0.05, 0.13, 2.6); }
  }
  // Stop sign, hydrants and utility boxes.
  b.at(gateX - 5.6, 0, hw + 1, -Math.PI / 2, () => { b.use('metal', 0x8b9094).cyl(0, 0, 0, 0.03, 2.3, 8); b.tilt(0, 2.15, 0.035, Math.PI / 2, Math.PI / 8, 0, () => b.use('paint', 0xf0eee6).cyl(0, -0.004, 0, 0.37, 0.012, 8)); b.tilt(0, 2.15, 0.045, Math.PI / 2, Math.PI / 8, 0, () => b.use('paint', 0xb3211b).cyl(0, 0, 0, 0.345, 0.012, 8)); b.use('sign', 0xffffff).sign(signRow('STOP'), 0, 2.15, 0.062, 1.35, 0.2); });
  for (const [x, z] of [[39.5, 5.0], [-18, -5.0], [67.4, 5.0]] as P[]) { b.use('gloss', 0xb02a1d).cyl(x, 0, z, 0.15, 0.06, 14).cyl(x, 0.06, z, 0.1, 0.46, 14).ball(x, 0.54, z, 0.11, 0.09, 0.11, 12).cyl(x, 0.6, z, 0.03, 0.07, 6); b.bar([x - 0.17, 0.38, z], [x + 0.17, 0.38, z], 0.05, 10).bar([x, 0.36, z], [x, 0.36, z - Math.sign(z) * 0.17], 0.06, 10); b.use('decal-shadow', 0xffffff).soft('pool', x, 0.004, z, 0.8, 0.8); }
  for (const [x, z] of [[46, 9.6], [-26, -9.4]] as P[]) { b.use('concrete', 0x8f8c84).box(x, 0, z, 1.3, 0.08, 0.9); b.use('metal', 0x4f6b58).box(x, 0.08, z, 1.1, 0.95, 0.7, 0.03); b.use('paint', 0xd8b12e).box(x, 0.6, z - Math.sign(z) * 0.355, 0.2, 0.16, 0.006); }

  // ------------------------------------------------------------ beyond the lots
  const clear = (x: number, z: number, pad: number) => !houses.some((h) => x > h.lot.x0 - pad && x < h.lot.x1 + pad && z > h.lot.z0 - pad && z < h.lot.z1 + pad) && !(x > STREET.x0 - 4 && Math.abs(z) < hw + 5.4) && Math.hypot(x - bulb.x, z - bulb.z) > bulb.r + 5.5;
  // Two dense rows close the view behind the gardens; a few trees fill the gaps between lots.
  for (let row = 0; row < 3; row++) for (let x = -138; x < 150; x += 4.6 + row) for (const s of [-1, 1]) { const px = x + (hash2(x * 3, row, s) - 0.5) * 3, pz = s * (45.5 + row * 5.2 + hash2(x, row + 5, s) * 2.4); if (clear(px, pz, 1.4)) foliage.tree(px, pz, hash2(x * 7, row, 3 + s) > 0.45 ? 'pine' : 'oak', 1.15 + hash2(x, row, 9) * 0.55, Math.round(x * 17 + row * 5 + s), false); }
  for (let z = -42; z < 44; z += 4.4) for (let row = 0; row < 3; row++) { const x = -121 - row * 5 - hash2(z, row, 1) * 2.5; foliage.tree(x, z + hash2(z, row) * 2, hash2(z * 5, row) > 0.4 ? 'pine' : 'oak', 1.2 + hash2(z, row, 2) * 0.5, Math.round(z * 13 + row), false); }
  for (const [x, z, k] of [[-37, -13, 0], [-32, -27, 1], [-40, 20, 0], [-28, 30, 1], [-25, 16, 0], [-48, -30, 1], [-52, 27, 0], [-60, 33, 1], [-66, -32, 0], [82, -20, 0], [84, -34, 1], [80, 26, 1], [75, 17, 0], [71, 33, 0], [96, -11, 1], [103, -17, 0], [98, 12, 0], [110, 16, 1], [106, 28, 0], [94, 26, 1], [112, -27, 1], [94, -28, 0], [118, 9.8, 0], [121, -12, 1]] as [number, number, number][]) if (clear(x, z, 0.4)) foliage.tree(x, z, k ? 'pine' : 'oak', 1.05 + hash2(x, z) * 0.3, Math.round(x * 3 + z), true);
  foliage.hedge(-30, -14.5, 9, 1.2, Math.PI / 2); foliage.hedge(74, 9.4, 6, 1.1, 0); foliage.hedge(-33, 11.5, 7, 1.2, 0.3);

  // Roofs of the next street over, with a few windows still lit.
  const glowRoom = 0; for (const [i, [x, z, w, d]] of ([[-34, -39, 11, 8], [70, 40, 12, 8], [100, -37, 11, 9], [102, 37, 12, 8], [-40, 41, 12, 8], [-76, 38, 10, 8]] as [number, number, number, number][]).entries()) {
    b.vary(i); b.at(x, 0, z, z > 0 ? Math.PI : 0, () => { const c = [0x9a9484, 0x7a5146, 0x68747c][i % 3]; b.room = glowRoom; b.use(i % 3 === 1 ? 'brick' : 'siding', c).box(0, 0, 0, w, 3.1, d); for (const s of [-1, 1]) b.use('shingle', 0x3a3e44).slope([s * -(w / 2 + 0.5), 2.95, s * (d / 2 + 0.5)], [s * (w / 2 + 0.5), 2.95, s * (d / 2 + 0.5)], [s * (w / 2 + 0.5), 5.4, 0], [s * -(w / 2 + 0.5), 5.4, 0]); b.use('siding', c).poly([[w / 2, 3, d / 2], [w / 2, 3, -d / 2], [w / 2, 5.2, 0]]).poly([[-w / 2, 3, -d / 2], [-w / 2, 3, d / 2], [-w / 2, 5.2, 0]]); b.use('paint', 0xe0dccf); for (let k = -1; k <= 1; k++) { if (!k) continue; b.box((k * w) / 3.4, 0.85, d / 2 + 0.02, 1.5, 1.35, 0.04); } b.box(0, 0, d / 2 + 0.02, 1.1, 2.2, 0.04); b.use('gloss', 0x1a242c); for (const k of [-1, 1]) if ((i + k) % 3) b.box((k * w) / 3.4, 0.93, d / 2 + 0.045, 1.34, 1.19, 0.01); else b.inSlot(booth, () => b.use('led', 0xb8793c).box((k * w) / 3.4, 0.93, d / 2 + 0.045, 1.34, 1.19, 0.01)); b.use('wood', 0x5a3a28).box(0, 0.03, d / 2 + 0.045, 0.95, 2.08, 0.02); });
  }
  b.vary(0); b.slot = 0; void rooms; void THREE;
  return { lamps, booth, arms };
}
