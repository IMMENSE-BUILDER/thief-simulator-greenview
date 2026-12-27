import * as THREE from 'three';
import { GRAINED, TILE_SIZE, surfaceOf, type MaterialLib, type MatId } from './materials';

type V3 = readonly [number, number, number];
class Sink {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; meta: number[] = []; surf: number[] = []; idx: number[] = [];
}
/** Simplified, material-free copy of the solid geometry that only shadow maps see. */
class Caster { pos: number[] = []; meta: number[] = []; idx: number[] = [] }
/** Rendering layers of shadow-only meshes: static things outdoors, things inside a house, and the cached map. */
export const SHADOW_OUT = 1, SHADOW_IN = 2, SHADOW_CACHE = 3;
/** Parts smaller than this (metres) go into a separate batch that is skipped when zoomed out. */
const FINE = 0.12;
/** Parts smaller than this cast no shadow a shadow map could resolve. */
const CAST = 0.1;
export type BatchId = MatId | 'decal-shadow' | 'decal-light';
/** Quarter of the soft-shape atlas (u offset, v offset); DataURL canvases are flipped, so row 0 is the upper half. */
export const SOFT = { box: [0, 0.5], pool: [0.5, 0.5], spill: [0, 0], stain: [0.5, 0] } as const;

const tmp = new THREE.Vector3(), tmpN = new THREE.Vector3(), NM = new THREE.Matrix3();

/**
 * Accumulates coloured, textured primitives into one buffer per material. Current transform, colour, slot and room apply
 * to everything appended. Texture coordinates come from local metres, so texel density is even everywhere.
 */
export class Builder {
  /** Batches by `chunk/material group`, with a trailing `+` for fine detail. */
  readonly sinks = new Map<string, Sink>();
  private casters = new Map<string, Caster>();
  slot = 0;
  room = 0;
  /** Independently hidden part of the building everything goes into. */
  chunk = 'shell';
  /** Off for pieces whose shadow is not worth drawing. */
  casts = true;
  private fine = false;
  private stack: THREE.Matrix4[] = [];
  private m = new THREE.Matrix4();
  private flip = false;
  private mat: BatchId = 'paint';
  private c = new THREE.Color(1, 1, 1);
  private shift = 0;

  use(mat: BatchId, color: THREE.ColorRepresentation = 0xffffff): this { this.mat = mat; this.surf = surfaceOf(mat); this.c.set(color); return this; }
  /** Offset the texture so neighbouring pieces do not repeat. */
  vary(n: number): this { this.shift = (n * 0.377) % 1; return this; }
  at(x: number, y: number, z: number, yaw: number, fn: () => void): this { return this.with(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), fn); }
  tilt(x: number, y: number, z: number, rx: number, ry: number, rz: number, fn: () => void): this { return this.with(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z), fn); }
  with(m: THREE.Matrix4, fn: () => void): this {
    this.stack.push(this.m.clone()); this.m.multiply(m); this.flip = this.m.determinant() < 0; fn(); this.m = this.stack.pop()!; this.flip = this.m.determinant() < 0; return this;
  }
  inSlot(slot: number, fn: () => void): this { const s = this.slot; this.slot = slot; fn(); this.slot = s; return this; }
  inRoom(room: number, fn: () => void): this { const s = this.room; this.room = room; fn(); this.room = s; return this; }
  /** World position of a local point. */
  toWorld(x: number, y: number, z: number): THREE.Vector3 { return new THREE.Vector3(x, y, z).applyMatrix4(this.m); }

  private surf = surfaceOf('paint');
  private sink(): Sink { const k = `${this.chunk}/${this.surf.group}${this.fine ? '+' : ''}`; let s = this.sinks.get(k); if (!s) this.sinks.set(k, (s = new Sink())); return s; }
  inChunk(chunk: string, fn: () => void): this { const s = this.chunk; this.chunk = chunk; fn(); this.chunk = s; return this; }
  private caster(): Caster { let c = this.casters.get(this.chunk); if (!c) this.casters.set(this.chunk, (c = new Caster())); return c; }
  /** Classify a part by its two largest sides; returns whether it should cast a shadow. */
  private size(a: number, b: number, c: number): boolean {
    const hi = Math.max(a, b, c), lo = Math.min(a, b, c), mid = a + b + c - hi - lo; this.fine = hi < FINE; return this.casts && this.surf.casts && hi > CAST * 2 && mid > 0.028;
  }
  /** Eight corners and twelve triangles standing in for any solid part. */
  private castBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const c = this.caster(), n = c.pos.length / 3;
    for (let i = 0; i < 8; i++) { tmp.set(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0).applyMatrix4(this.m); c.pos.push(tmp.x, tmp.y, tmp.z); c.meta.push(this.slot, 0); }
    for (const i of [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]) c.idx.push(n + i);
  }
  private castFan(pts: readonly V3[]) {
    if (!this.casts || !this.surf.casts) return; const c = this.caster(), n = c.pos.length / 3;
    for (const p of pts) { tmp.set(p[0], p[1], p[2]).applyMatrix4(this.m); c.pos.push(tmp.x, tmp.y, tmp.z); c.meta.push(this.slot, 0); } for (let i = 1; i + 1 < pts.length; i++) c.idx.push(n, n + i, n + i + 1);
  }
  /** Six-sided stand-in for a round part. */
  private castRound(x: number, y: number, z: number, r: number, h: number, rTop: number) {
    const c = this.caster(), n = c.pos.length / 3, S = 6;
    for (const [q, yy] of [[r, y], [rTop, y + h]]) for (let i = 0; i < S; i++) { const a = (i / S) * 6.28319; tmp.set(x + Math.cos(a) * q, yy, z + Math.sin(a) * q).applyMatrix4(this.m); c.pos.push(tmp.x, tmp.y, tmp.z); c.meta.push(this.slot, 0); }
    for (let i = 0; i < S; i++) { const j = (i + 1) % S; c.idx.push(n + i, n + j, n + S + j, n + i, n + S + j, n + S + i); } for (let i = 1; i + 1 < S; i++) c.idx.push(n + S, n + S + i, n + S + i + 1);
  }
  private vert(s: Sink, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    tmp.set(x, y, z).applyMatrix4(this.m); tmpN.set(nx, ny, nz).applyMatrix3(NM).normalize();
    s.pos.push(tmp.x, tmp.y, tmp.z); s.nor.push(tmpN.x, tmpN.y, tmpN.z); s.uv.push(u, v); s.col.push(this.c.r, this.c.g, this.c.b); s.meta.push(this.slot, this.room); if (this.surf.group === 'solid') s.surf.push(this.surf.layer, this.surf.rough, this.surf.metal, this.surf.glow);
    return s.pos.length / 3 - 1;
  }
  private face(s: Sink, a: number, b: number, c: number) { if (this.flip) s.idx.push(a, c, b); else s.idx.push(a, b, c); }
  private uvFor(x: number, y: number, z: number, nx: number, ny: number, nz: number, along: 0 | 1 | 2): [number, number] {
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), t = TILE_SIZE[this.mat as MatId] ?? 1;
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = x; v = z; if (along === 2) { u = z; v = x; } } else if (ax >= az) { u = z; v = y; if (along === 1) { u = y; v = z; } } else { u = x; v = y; if (along === 1) { u = y; v = x; } }
    return [u / t + this.shift, v / t + this.shift * 1.7];
  }

  /** Flat quad, counter-clockwise seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: [number, number][]): this {
    this.fine = false; this.castFan([a, b, c, d]);
    const s = this.sink(), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n) || 1;
    NM.getNormalMatrix(this.m);
    const i = [a, b, c, d].map((p, k) => { const t = uv ? uv[k] : this.uvFor(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, 0); return this.vert(s, p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, t[0], t[1]); });
    this.face(s, i[0], i[1], i[2]); this.face(s, i[0], i[2], i[3]);
    return this;
  }
  /** Quad whose texture runs along edge a->b (u) and a->d (v) in metres; for sloped roofs. */
  slope(a: V3, b: V3, c: V3, d: V3): this {
    const t = TILE_SIZE[this.mat as MatId] ?? 1, ex = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = ex.length() || 1; ex.divideScalar(l);
    const ey = new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]); ey.addScaledVector(ex, -ey.dot(ex)).normalize();
    const uv = [a, b, c, d].map((p): [number, number] => { const r = new THREE.Vector3(p[0] - a[0], p[1] - a[1], p[2] - a[2]); return [r.dot(ex) / t + this.shift, r.dot(ey) / t]; });
    return this.quad(a, b, c, d, uv);
  }
  /** Convex polygon fan. */
  poly(pts: V3[]): this { this.fine = false; this.castFan(pts); for (let i = 1; i + 1 < pts.length; i++) { const s = this.sink(), [a, b, c] = [pts[0], pts[i], pts[i + 1]]; this.tri(s, a, b, c); } return this; }
  private tri(s: Sink, a: V3, b: V3, c: V3) {
    const n: V3 = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])], l = Math.hypot(...n) || 1;
    NM.getNormalMatrix(this.m);
    const i = [a, b, c].map((p) => { const t = this.uvFor(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, 0); return this.vert(s, p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, t[0], t[1]); });
    this.face(s, i[0], i[1], i[2]);
  }

  /** Box from its base centre: x, z centred, y is the bottom. `bevel` softens the edges. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0): this {
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
    if (this.size(w, h, d)) this.castBox(x0, y, z0, x1, y1, z1);
    if (bevel > 0) return this.bevelBox(x0, y, z0, x1, y1, z1, Math.min(bevel, w / 2.01, h / 2.01, d / 2.01));
    const along = GRAINED.has(this.mat as MatId) ? (h > w && h > d ? 1 : d > w ? 2 : 0) : 0;
    this.side([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], along); this.side([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], along);
    this.side([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], along); this.side([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], along);
    this.side([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], along); this.side([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], along);
    return this;
  }
  private side(a: V3, b: V3, c: V3, d: V3, n: V3, along: 0 | 1 | 2) {
    const s = this.sink(); NM.getNormalMatrix(this.m);
    const i = [a, b, c, d].map((p) => { const t = this.uvFor(p[0], p[1], p[2], n[0], n[1], n[2], along); return this.vert(s, p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]); });
    this.face(s, i[0], i[1], i[2]); this.face(s, i[0], i[2], i[3]);
  }
  private bevelBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number): this {
    // A grid of 4 x 4 lines per face with corners pulled onto a chamfer; normals blend across the chamfer.
    const s = this.sink(), c: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], half: V3 = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, along = GRAINED.has(this.mat as MatId) ? (h > w && h > d ? 1 : d > w ? 2 : 0) : 0;
    NM.getNormalMatrix(this.m);
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, hu = half[u], hv = half[v], us = [-hu, -hu + r, hu - r, hu], vs = [-hv, -hv + r, hv - r, hv], id: number[] = [];
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const p = [0, 0, 0], n = [0, 0, 0]; const eu = i === 0 ? -1 : i === 3 ? 1 : 0, ev = j === 0 ? -1 : j === 3 ? 1 : 0;
        p[ax] = sg * half[ax]; p[u] = us[i]; p[v] = vs[j]; n[ax] = sg; n[u] = eu; n[v] = ev;
        const k = eu && ev ? 0.4226 : eu || ev ? 0.2929 : 0;
        p[ax] -= sg * r * k; p[u] -= eu * r * k; p[v] -= ev * r * k;
        const face: V3 = ax === 0 ? [sg, 0, 0] : ax === 1 ? [0, sg, 0] : [0, 0, sg], t = this.uvFor(p[0] + c[0], p[1] + c[1], p[2] + c[2], face[0], face[1], face[2], along);
        id.push(this.vert(s, p[0] + c[0], p[1] + c[1], p[2] + c[2], n[0], n[1], n[2], t[0], t[1]));
      }
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const a = id[j * 4 + i], b = id[j * 4 + i + 1], e = id[j * 4 + i + 5], f = id[j * 4 + i + 4]; if (sg > 0) { this.face(s, a, b, e); this.face(s, a, e, f); } else { this.face(s, a, e, b); this.face(s, a, f, e); } }
    }
    return this;
  }
  /** Pillow shape: a box whose faces bulge and whose corners are fully round. */
  cushion(x: number, y: number, z: number, w: number, h: number, d: number, round = 0.32): this {
    if (this.size(w, h, d)) this.castBox(x - w * 0.47, y, z - d * 0.47, x + w * 0.47, y + h * 0.96, z + d * 0.47);
    const g = this.sphereGrid(12, 8), e = round, s = this.sink(), base: number[] = [];
    NM.getNormalMatrix(this.m);
    const pw = (v: number) => Math.sign(v) * Math.abs(v) ** e;
    for (const p of g.p) { const px = pw(p[0]), py = pw(p[1]), pz = pw(p[2]); const nx = Math.sign(p[0]) * Math.abs(p[0]) ** (2 - e) / w, ny = Math.sign(p[1]) * Math.abs(p[1]) ** (2 - e) / h, nz = Math.sign(p[2]) * Math.abs(p[2]) ** (2 - e) / d, X = x + (px * w) / 2, Y = y + h / 2 + (py * h) / 2, Z = z + (pz * d) / 2, t = this.uvFor(X, Y, Z, nx * w, ny * h, nz * d, 0); base.push(this.vert(s, X, Y, Z, nx, ny, nz, t[0], t[1])); }
    for (const [a, b, c] of g.f) this.face(s, base[a], base[b], base[c]);
    return this;
  }
  ball(x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 12): this {
    if (this.size(rx * 2, ry * 2, rz * 2)) this.castBox(x - rx * 0.8, y - ry * 0.8, z - rz * 0.8, x + rx * 0.8, y + ry * 0.8, z + rz * 0.8);
    const g = this.sphereGrid(seg, Math.max(6, Math.round(seg * 0.66))), s = this.sink(), base: number[] = [];
    NM.getNormalMatrix(this.m);
    for (const p of g.p) { const t = this.uvFor(x + p[0] * rx, y + p[1] * ry, z + p[2] * rz, p[0], p[1], p[2], 0); base.push(this.vert(s, x + p[0] * rx, y + p[1] * ry, z + p[2] * rz, p[0] / rx, p[1] / ry, p[2] / rz, t[0], t[1])); }
    for (const [a, b, c] of g.f) this.face(s, base[a], base[b], base[c]);
    return this;
  }
  private static grids = new Map<string, { p: V3[]; f: V3[] }>();
  private sphereGrid(su: number, sv: number) {
    const key = `${su}/${sv}`; let g = Builder.grids.get(key);
    if (g) return g;
    g = { p: [], f: [] };
    for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) { const a = (i / su) * Math.PI * 2, b = (j / sv) * Math.PI; g.p.push([Math.cos(a) * Math.sin(b), Math.cos(b), -Math.sin(a) * Math.sin(b)]); }
    for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) { const a = j * (su + 1) + i, b = a + su + 1; if (j) g.f.push([a, b, a + 1]); if (j < sv - 1) g.f.push([b, b + 1, a + 1]); }
    Builder.grids.set(key, g); return g;
  }
  /** Lathe around the vertical axis: [radius, height] profile from bottom to top. */
  lathe(x: number, y: number, z: number, profile: [number, number][], seg = 14, smooth = true): this {
    const wide = profile.reduce((m, p) => Math.max(m, p[0]), 0), low = profile[0][1], high = profile.reduce((m, p) => Math.max(m, p[1]), low);
    if (this.size(wide * 2, high - low, wide * 2)) { let from = 0; profile.forEach(([r, h], i) => { if (i && (i === profile.length - 1 || h - profile[from][1] > (high - low) * 0.3) && h > profile[from][1]) { this.castRound(x, y + profile[from][1], z, Math.max(profile[from][0], 0.012), h - profile[from][1], Math.max(r, i === profile.length - 1 && r < 0.01 ? profile[i - 1][0] : 0.012)); from = i; } }); }
    const s = this.sink(); NM.getNormalMatrix(this.m);
    let len = 0;
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, h0] = profile[k], [r1, h1] = profile[k + 1], dl = Math.hypot(r1 - r0, h1 - h0) || 1, slope = (r0 - r1) / dl, up = (h1 - h0) / dl, ids: number[] = [];
      const t = TILE_SIZE[this.mat as MatId] ?? 1, rm = Math.max(r0, r1);
      for (let i = 0; i <= seg; i++) for (const [r, h, l] of [[r0, h0, len], [r1, h1, len + dl]]) {
        const a = ((smooth ? i : i) / seg) * Math.PI * 2, ca = Math.cos(a), sa = -Math.sin(a);
        ids.push(this.vert(s, x + ca * r, y + h, z + sa * r, ca * up, slope, sa * up, (a * rm) / t, l / t));
      }
      for (let i = 0; i < seg; i++) { const a = ids[i * 2], b = ids[i * 2 + 2], c = ids[i * 2 + 3], d = ids[i * 2 + 1]; if (r0 > 1e-5) this.face(s, a, b, c); if (r1 > 1e-5) this.face(s, a, c, d); }
      len += dl;
    }
    return this;
  }
  /** Capped cylinder or cone standing at its base centre. */
  cyl(x: number, y: number, z: number, r: number, h: number, seg = 12, rTop = r): this { return this.lathe(x, y, z, [[0, 0], [r, 0], [rTop, h], [0, h]], seg); }
  /** Round bar between two points. */
  bar(a: V3, b: V3, r: number, seg = 6, r2 = r): this {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(); if (l < 1e-5) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l));
    return this.with(new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(a[0], a[1], a[2]), () => this.cyl(0, 0, 0, r, l, seg, r2));
  }
  /** Extrude a convex profile in local x/y along z from z0 to z1. Counter-clockwise profile. */
  prism(profile: [number, number][], z0: number, z1: number): this {
    const n = profile.length;
    for (let i = 0; i < n; i++) { const [ax, ay] = profile[i], [bx, by] = profile[(i + 1) % n]; this.quad([ax, ay, z1], [ax, ay, z0], [bx, by, z0], [bx, by, z1]); }
    this.poly(profile.map(([x, y]): V3 => [x, y, z1])); this.poly([...profile].reverse().map(([x, y]): V3 => [x, y, z0]));
    return this;
  }
  /** Any three.js geometry. */
  geo(g: THREE.BufferGeometry): this {
    this.fine = false; g.computeBoundingBox(); const q = g.boundingBox!; if (this.casts && this.surf.casts) this.castBox(q.min.x, q.min.y, q.min.z, q.max.x, q.max.y, q.max.z);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), s = this.sink(), ids: number[] = [];
    NM.getNormalMatrix(this.m);
    for (let i = 0; i < p.count; i++) { const t = this.uvFor(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), 0); ids.push(this.vert(s, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), t[0], t[1])); }
    const ix = g.getIndex(), c = ix ? ix.count : p.count;
    for (let i = 0; i < c; i += 3) this.face(s, ids[ix ? ix.getX(i) : i], ids[ix ? ix.getX(i + 1) : i + 1], ids[ix ? ix.getX(i + 2) : i + 2]);
    return this;
  }
  /** Flat soft shape on the ground: contact shadow, light pool or stain. */
  soft(shape: keyof typeof SOFT, x: number, y: number, z: number, w: number, d: number): this {
    const [u, v] = SOFT[shape], e = 0.004, a = u + e, b = u + 0.5 - e, c = v + e, f = v + 0.5 - e;
    return this.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], [[a, c], [b, c], [b, f], [a, f]]);
  }
  /** Text plate facing local +z. */
  sign(row: [number, number], x: number, y: number, z: number, w: number, h: number): this { return this.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], [[0, row[0]], [1, row[0]], [1, row[1]], [0, row[1]]]); }

  /** One buffer geometry for a batch; per-instance models omit the slot attribute and get it from the instances. */
  geometry(key: string, meta = true): THREE.BufferGeometry | null {
    const s = this.sinks.get(key);
    if (!s || !s.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.Int8BufferAttribute(s.nor.map((v) => Math.round(v * 127)), 3, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
    if (s.surf.length) g.setAttribute('aSurf', new THREE.Uint8BufferAttribute(s.surf, 4));
    if (meta) g.setAttribute('aMeta', new THREE.Uint16BufferAttribute(s.meta, 2));
    g.setIndex(s.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(s.idx, 1) : new THREE.Uint16BufferAttribute(s.idx, 1));
    return g;
  }
  /** Shadow stand-in of one chunk, or of everything collected. */
  casterGeometry(chunk: string, meta = true): THREE.BufferGeometry | null {
    const c = this.casters.get(chunk); if (!c || !c.idx.length) return null; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); if (meta) g.setAttribute('aMeta', new THREE.Uint16BufferAttribute(c.meta, 2));
    g.setIndex(c.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(c.idx, 1) : new THREE.Uint16BufferAttribute(c.idx, 1)); return g;
  }
  /** Turn everything collected so far into meshes: one group per chunk, each with an optional `fine` child group. */
  build(lib: MaterialLib, name: string): Map<string, Chunk> {
    const out = new Map<string, Chunk>(), of = (k: string) => { let c = out.get(k); if (!c) { c = { group: new THREE.Group(), fine: new THREE.Group(), casters: null }; c.group.name = `${name}.${k}`; c.group.add(c.fine); out.set(k, c); } return c; };
    const place = (g: THREE.BufferGeometry, mesh: THREE.Mesh) => { mesh.matrixAutoUpdate = false; g.computeBoundingSphere(); g.boundingSphere!.radius += 1.5; };
    for (const key of this.sinks.keys()) {
      const g = this.geometry(key);
      if (!g) continue;
      const [chunk, rest] = key.split('/'), fine = rest.endsWith('+'), id = fine ? rest.slice(0, -1) : rest, decal = id.startsWith('decal'), mesh = new THREE.Mesh(g, decal ? lib.decal(id === 'decal-light' ? 'light' : 'shadow') : lib.get(id as MatId));
      mesh.receiveShadow = !decal; mesh.renderOrder = decal ? 1 : id === 'pane' || id === 'glass' ? 3 : id === 'water' ? 2 : 0; mesh.name = `${name}.${key}`; place(g, mesh);
      const c = of(chunk); (fine ? c.fine : c.group).add(mesh);
    }
    for (const chunk of this.casters.keys()) {
      const g = this.casterGeometry(chunk)!, mesh = new THREE.Mesh(g, lib.caster); mesh.castShadow = true; mesh.customDepthMaterial = lib.depth('solid'); mesh.layers.set(chunk.startsWith('in') ? SHADOW_IN : SHADOW_OUT); mesh.name = `${name}.${chunk}.shadow`; place(g, mesh); of(chunk).casters = mesh;
    }
    this.sinks.clear(); this.casters.clear();
    return out;
  }
}
export interface Chunk { group: THREE.Group; fine: THREE.Group; casters: THREE.Mesh | null }
