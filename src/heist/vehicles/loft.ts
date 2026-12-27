import * as THREE from 'three';
import type { Kit, Surf } from '../props/kit';

/** Half cross-section of a car body at one station: points from the roof centre down to the sill. */
export type HalfRing = [x: number, y: number][];

/** Piecewise curve through [t, value] knots with smooth easing between them. */
export const curve = (knots: [number, number][]) => (t: number) => {
  if (t <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) if (t <= knots[i][0]) {
    const [a, va] = knots[i - 1], [b, vb] = knots[i], pa = i > 1 ? knots[i - 2] : knots[i - 1], pb = i + 1 < knots.length ? knots[i + 1] : knots[i];
    // Monotone cubic: flat stays flat, slopes stay smooth.
    const s = (vb - va) / (b - a), sa = pa === knots[i - 1] ? s : (va - pa[1]) / (a - pa[0]), sb = pb === knots[i] ? s : (pb[1] - vb) / (pb[0] - b);
    const lim = (p: number, q: number) => (p * q <= 0 ? 0 : (2 * p * q) / (p + q)), ma = lim(sa, s) * (b - a), mb = lim(s, sb) * (b - a), u = (t - a) / (b - a), u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * va + (u3 - 2 * u2 + u) * ma + (-2 * u3 + 3 * u2) * vb + (u3 - u2) * mb;
  }
  return knots.at(-1)![1];
};

export class Loft {
  constructor(readonly half: (z: number) => HalfRing, readonly z0: number, readonly z1: number) {}
  /** Surface point; `s` runs over the half ring index, negative for the right-hand side. */
  point(z: number, s: number, out = new THREE.Vector3()) {
    const r = this.half(z), a = Math.min(r.length - 1, Math.abs(s)), i = Math.min(r.length - 2, Math.floor(a)), f = a - i;
    return out.set((r[i][0] + (r[i + 1][0] - r[i][0]) * f) * (s < 0 ? -1 : 1), r[i][1] + (r[i + 1][1] - r[i][1]) * f, z);
  }
  /** Grid over part of the surface, pushed outward by `lift`. */
  patch(k: Kit, surf: Surf, za: number, zb: number, sa: number, sb: number, lift = 0, nz = 10, ns = 8, steps?: number[]) {
    const pos: number[] = [], idx: number[] = [], p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), e = 0.02;
    const S = steps ?? Array.from({ length: ns + 1 }, (_, i) => sa + ((sb - sa) * i) / ns);
    for (let i = 0; i <= nz; i++) for (const s of S) {
      const z = za + ((zb - za) * i) / nz; this.point(z, s, p);
      if (lift) { a.copy(this.point(z + e, s)).sub(this.point(z - e, s)); b.copy(this.point(z, s + e)).sub(this.point(z, s - e)); a.cross(b).normalize(); if (a.x * p.x + a.y * 0.6 < 0) a.negate(); p.addScaledVector(a, lift); }
      pos.push(p.x, p.y, p.z);
    }
    const m = S.length;
    for (let i = 0; i < nz; i++) for (let j = 0; j + 1 < m; j++) { const q = i * m + j; idx.push(q, q + m, q + 1, q + 1, q + m, q + m + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // Wind outward whatever direction the caller gave.
    const n = g.getAttribute('normal'); let out = 0; for (let i = 0; i < n.count; i++) out += n.getX(i) * pos[i * 3] + n.getY(i) * (pos[i * 3 + 1] - 0.15);
    if (out < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
    k.add(g, surf);
  }
  /** Whole skin. `steps` are half-ring indices sampled on each side. */
  skin(k: Kit, surf: Surf, nz: number, steps: number[]) { this.patch(k, surf, this.z0, this.z1, 0, 0, 0, nz, 0, [...steps].reverse().map((s) => -s - 1e-6).concat(steps.slice(steps[0] === 0 ? 1 : 0))); }
  /** Flat cap closing the end at station z. */
  cap(k: Kit, surf: Surf, z: number, front: boolean) {
    const r = this.half(z), s = new THREE.Shape(); s.moveTo(r[0][0], r[0][1]); for (const [x, y] of r) s.lineTo(x, y); for (const [x, y] of [...r].reverse()) s.lineTo(-x, y);
    k.add(new THREE.ShapeGeometry(s, 1), surf, 0, 0, z, front ? {} : { ry: Math.PI });
  }
}
/** Lower body edge with wheel arches cut into it. */
export const arches = (sill: number, wheelY: number, r: number, zs: number[]) => (z: number) => { let y = sill; for (const c of zs) { const d = z - c; if (Math.abs(d) < r) y = Math.max(y, wheelY + Math.sqrt(r * r - d * d)); } return y; };
