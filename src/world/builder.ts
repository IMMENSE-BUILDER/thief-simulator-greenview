import * as THREE from 'three';
import { GRAINED, TILE_SIZE, type MaterialLib, type MatId } from './materials';

type V3 = readonly [number, number, number];
class Sink {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; meta: number[] = []; idx: number[] = [];
}
export type BatchId = MatId | 'decal-shadow' | 'decal-light';
/** Quarter of the soft-shape atlas (u offset, v offset); DataURL canvases are flipped, so row 0 is the upper half. */
export const SOFT = { box: [0, 0.5], pool: [0.5, 0.5], spill: [0, 0], stain: [0.5, 0] } as const;

const tmp = new THREE.Vector3(), tmpN = new THREE.Vector3(), NM = new THREE.Matrix3();

/**
 * Accumulates coloured, textured primitives into one buffer per material. Current transform, colour, slot and room apply
 * to everything appended. Texture coordinates come from local metres, so texel density is even everywhere.
 */
export class Builder {
  readonly sinks = new Map<BatchId, Sink>();
  slot = 0;
  room = 0;
  private stack: THREE.Matrix4[] = [];
  private m = new THREE.Matrix4();
  private flip = false;
  private mat: BatchId = 'paint';
  private c = new THREE.Color(1, 1, 1);
  private shift = 0;

  use(mat: BatchId, color: THREE.ColorRepresentation = 0xffffff): this { this.mat = mat; this.c.set(color); return this; }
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

  private sink(): Sink { let s = this.sinks.get(this.mat); if (!s) this.sinks.set(this.mat, (s = new Sink())); return s; }
  private vert(s: Sink, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    tmp.set(x, y, z).applyMatrix4(this.m); tmpN.set(nx, ny, nz).applyMatrix3(NM).normalize();
    s.pos.push(tmp.x, tmp.y, tmp.z); s.nor.push(tmpN.x, tmpN.y, tmpN.z); s.uv.push(u, v); s.col.push(this.c.r, this.c.g, this.c.b); s.meta.push(this.slot, this.room);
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
  poly(pts: V3[]): this { for (let i = 1; i + 1 < pts.length; i++) { const s = this.sink(), [a, b, c] = [pts[0], pts[i], pts[i + 1]]; this.tri(s, a, b, c); } return this; }
  private tri(s: Sink, a: V3, b: V3, c: V3) {
    const n: V3 = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])], l = Math.hypot(...n) || 1;
    NM.getNormalMatrix(this.m);
    const i = [a, b, c].map((p) => { const t = this.uvFor(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, 0); return this.vert(s, p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, t[0], t[1]); });
    this.face(s, i[0], i[1], i[2]);
  }

  /** Box from its base centre: x, z centred, y is the bottom. `bevel` softens the edges. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0): this {
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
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
    const g = this.sphereGrid(12, 8), e = round, s = this.sink(), base: number[] = [];
    NM.getNormalMatrix(this.m);
    const pw = (v: number) => Math.sign(v) * Math.abs(v) ** e;
    for (const p of g.p) { const px = pw(p[0]), py = pw(p[1]), pz = pw(p[2]); const nx = Math.sign(p[0]) * Math.abs(p[0]) ** (2 - e) / w, ny = Math.sign(p[1]) * Math.abs(p[1]) ** (2 - e) / h, nz = Math.sign(p[2]) * Math.abs(p[2]) ** (2 - e) / d, X = x + (px * w) / 2, Y = y + h / 2 + (py * h) / 2, Z = z + (pz * d) / 2, t = this.uvFor(X, Y, Z, nx * w, ny * h, nz * d, 0); base.push(this.vert(s, X, Y, Z, nx, ny, nz, t[0], t[1])); }
    for (const [a, b, c] of g.f) this.face(s, base[a], base[b], base[c]);
    return this;
  }
  ball(x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 12): this {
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
  geometry(id: BatchId, meta = true): THREE.BufferGeometry | null {
    const s = this.sinks.get(id);
    if (!s || !s.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
    if (meta) g.setAttribute('aMeta', new THREE.Uint16BufferAttribute(s.meta, 2));
    g.setIndex(s.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(s.idx, 1) : new THREE.Uint16BufferAttribute(s.idx, 1));
    return g;
  }
  /** Turn everything collected so far into meshes under a group. */
  build(lib: MaterialLib, name: string): THREE.Group {
    const group = new THREE.Group(); group.name = name;
    for (const id of this.sinks.keys()) {
      const g = this.geometry(id);
      if (!g) continue;
      const decal = id.startsWith('decal'), mesh = new THREE.Mesh(g, decal ? lib.decal(id === 'decal-light' ? 'light' : 'shadow') : lib.get(id as MatId));
      if (!decal) { mesh.castShadow = lib.castsShadow(id as MatId); mesh.receiveShadow = true; mesh.customDepthMaterial = lib.depth(id as MatId); }
      mesh.renderOrder = decal ? 1 : id === 'pane' || id === 'glass' ? 3 : id === 'water' ? 2 : 0;
      mesh.name = `${name}.${id}`; mesh.matrixAutoUpdate = false;
      g.computeBoundingSphere(); g.boundingSphere!.radius += 1.5;
      group.add(mesh);
    }
    this.sinks.clear();
    return group;
  }
}
