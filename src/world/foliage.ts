import * as THREE from 'three';
import type { Furniture, FencePiece, House } from '../core/types';
import type { WorldModel } from '../core/world';
import { Builder, SHADOW_OUT } from './builder';
import { VIEW_TAN, approach } from './cutaway';
import type { MaterialLib, MatId } from './materials';
import type { Slots } from './slots';
import { rng } from './textures';
import type { Mounts } from './house';

type V3 = [number, number, number];
interface Inst { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; tint: number; slot: number }

/** Leaf cards scattered over ellipsoids; normals point away from the crown so the mass shades like a volume. */
function crown(b: Builder, mat: 'leaf' | 'needle', blobs: { c: V3; r: V3; n: number }[], size: number, r: () => number, dark: number, light: number, centre: V3) {
  const g: { p: number[]; n: number[]; u: number[]; k: number[]; i: number[] } = { p: [], n: [], u: [], k: [], i: [] }, cd = new THREE.Color(dark), cl = new THREE.Color(light), col = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  let lo = Infinity, hi = -Infinity; for (const o of blobs) { lo = Math.min(lo, o.c[1] - o.r[1]); hi = Math.max(hi, o.c[1] + o.r[1]); }
  for (const o of blobs) for (let k = 0; k < o.n; k++) {
    const a = r() * 6.2832, y = r() * 1.7 - 0.7, s = Math.sqrt(Math.max(0, 1 - y * y)), d = 0.72 + r() * 0.3, px = o.c[0] + Math.cos(a) * s * o.r[0] * d, py = o.c[1] + y * o.r[1] * d, pz = o.c[2] + Math.sin(a) * s * o.r[2] * d, w = size * (0.75 + r() * 0.55), base = g.p.length / 3;
    e.set(-0.9 + r() * 1.1, r() * 6.2832, (r() - 0.5) * 1.2); q.setFromEuler(e); col.lerpColors(cd, cl, Math.min(1, Math.max(0, (py - lo) / (hi - lo)) * 0.75 + r() * 0.35));
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(cx * w * 0.5, cy * w * 0.5, 0).applyQuaternion(q); g.p.push(px + v.x, py + v.y, pz + v.z); v.set(px - centre[0] + v.x * 0.6, (py - centre[1]) * 1.15 + 0.35 + v.y * 0.6, pz - centre[2] + v.z * 0.6).normalize(); g.n.push(v.x, v.y, v.z); g.u.push((cx + 1) / 2, (cy + 1) / 2); g.k.push(col.r, col.g, col.b); }
    g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); s.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); s.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2)); s.setAttribute('color', new THREE.Float32BufferAttribute(g.k, 3)); s.setIndex(g.i);
  extras.set(b, [...(extras.get(b) ?? []), [mat, s]]);
}
/** Every second leaf card; enough for the shadow of a crown. */
function thin(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), ix = src.getIndex()!, idx: number[] = []; for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, src.getAttribute(a)); for (let i = 0; i < ix.count; i += 12) for (let k = 0; k < 6; k++) idx.push(ix.getX(i + k)); g.setIndex(idx); return g;
}
const extras = new Map<Builder, [MatId, THREE.BufferGeometry][]>();

function oak(seed: number): Builder {
  const b = new Builder(), r = rng(seed), top = 2.5 + r() * 0.3; b.use('bark', 0x6a5644).lathe(0, 0, 0, [[0.34, 0], [0.22, 0.25], [0.17, 1.2], [0.13, top]], 9);
  const blobs: { c: V3; r: V3; n: number }[] = [{ c: [0, 4.5, 0], r: [1.55, 1.45, 1.55], n: 62 }];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + r() * 0.6, l = 1.0 + r() * 0.5, y = 3.3 + r() * 1.3; b.bar([0, top - 0.5 + (i % 3) * 0.2, 0], [Math.cos(a) * l, y, Math.sin(a) * l], 0.075, 6, 0.03); blobs.push({ c: [Math.cos(a) * l * 1.1, y + 0.2, Math.sin(a) * l * 1.1], r: [1.0 + r() * 0.3, 0.85 + r() * 0.2, 1.0 + r() * 0.3], n: 30 }); }
  b.bar([0, top - 0.1, 0], [0.1, 4.6, 0], 0.12, 7, 0.04); crown(b, 'leaf', blobs, 0.95, r, 0x2c4a22, 0x6d9445, [0, 3.7, 0]); return b;
}
function pine(seed: number): Builder {
  const b = new Builder(), r = rng(seed); b.use('bark', 0x5a4636).cyl(0, 0, 0, 0.2, 7, 8, 0.03);
  const blobs: { c: V3; r: V3; n: number }[] = []; for (let i = 0; i < 9; i++) { const t = i / 8, q = 1.75 * (1 - t) ** 0.85 + 0.22; blobs.push({ c: [0, 1.25 + t * 6, 0], r: [q, 0.42, q], n: Math.round(9 + q * 15) }); }
  crown(b, 'needle', blobs, 0.95, r, 0x25432f, 0x4b7050, [0, 0.6, 0]); return b;
}
function shrub(seed: number): Builder { const b = new Builder(), r = rng(seed); b.use('dirt', 0x1c2a16).ball(0, 0.4, 0, 0.42, 0.38, 0.42, 10); crown(b, 'leaf', [{ c: [0, 0.48, 0], r: [0.58, 0.48, 0.58], n: 46 }, { c: [0.2, 0.42, 0.16], r: [0.42, 0.42, 0.42], n: 14 }], 0.42, r, 0x27431f, 0x6f9a4b, [0, 0.35, 0]); return b; }
/** Sprig of a climbing plant. */
function vine(): Builder { const b = new Builder(), r = rng(21); crown(b, 'leaf', [{ c: [0, 0.4, 0], r: [0.5, 0.5, 0.3], n: 7 }], 0.85, r, 0x27431f, 0x64894a, [0, 0.35, 0]); return b; }
/** One metre of clipped hedge, 0.8 deep and 1 high; scaled to fit. */
function hedgeUnit(seed: number): Builder {
  const b = new Builder(), r = rng(seed); b.use('dirt', 0x1c2a16).box(0, 0, 0, 0.98, 0.72, 0.42);
  crown(b, 'leaf', Array.from({ length: 5 }, (_, i) => ({ c: [-0.4 + i * 0.2, 0.52, 0] as V3, r: [0.18, 0.5, 0.42] as V3, n: 30 })), 0.3, r, 0x2f5226, 0x5f8a42, [0, -0.2, 0]); return b;
}
function tuft(): Builder { const b = new Builder(), r = rng(3); for (let i = 0; i < 6; i++) { const a = r() * 6.283, l = 0.05 + r() * 0.05, h = 0.07 + r() * 0.09, x = (r() - 0.5) * 0.12, z = (r() - 0.5) * 0.12, w = 0.012; b.use('blade', i % 2 ? 0x59793a : 0x46662e).poly([[x - Math.sin(a) * w, 0, z + Math.cos(a) * w], [x + Math.sin(a) * w, 0, z - Math.cos(a) * w], [x + Math.cos(a) * l, h, z + Math.sin(a) * l]]); } return b; }
function flower(color: number): Builder { const b = new Builder(), r = rng(color); for (let i = 0; i < 6; i++) { const a = i * 1.05, l = 0.09 + r() * 0.05; b.use('blade', 0x4a6d33).poly([[-Math.sin(a) * 0.03, 0.03, Math.cos(a) * 0.03], [Math.sin(a) * 0.03, 0.03, -Math.cos(a) * 0.03], [Math.cos(a) * l, 0.11 + r() * 0.06, Math.sin(a) * l]]); } for (let i = 0; i < 4; i++) b.use('blade', color).ball((r() - 0.5) * 0.18, 0.15 + r() * 0.07, (r() - 0.5) * 0.18, 0.035, 0.022, 0.035, 6); return b; }

const FLOWERS = [0xc77f9c, 0xd8c26a, 0xe6e2da, 0x8c6fb8, 0xc25a48];

export interface TreeSlot { x: number; z: number; h: number; r: number; slot: number; alpha: number }

export class Foliage {
  readonly group = new THREE.Group();
  readonly trees: TreeSlot[] = [];
  private tufts: THREE.InstancedMesh[] = [];
  private lists = new Map<string, Inst[]>();
  private models = new Map<string, Builder>();

  constructor(private lib: MaterialLib, private slots: Slots) {
    this.group.name = 'foliage';
    [oak(11), oak(29)].forEach((m, i) => this.models.set(`oak${i}`, m)); [pine(5), pine(17)].forEach((m, i) => this.models.set(`pine${i}`, m)); [shrub(2), shrub(8)].forEach((m, i) => this.models.set(`bush${i}`, m));
    this.models.set('vine', vine()); this.models.set('hedge', hedgeUnit(4)); this.models.set('tuft', tuft()); FLOWERS.forEach((c, i) => this.models.set(`flower${i}`, flower(c)));
  }
  private put(model: string, i: Partial<Inst> & { x: number; z: number }) { let l = this.lists.get(model); if (!l) this.lists.set(model, (l = [])); l.push({ y: 0, yaw: 0, sx: 1, sy: 1, sz: 1, tint: 0xffffff, slot: 0, ...i }); }

  tree(x: number, z: number, kind: 'oak' | 'pine', scale: number, seed: number, fades: boolean) {
    const r = rng(seed), tint = new THREE.Color().setHSL(0.24 + r() * 0.06, 0.12, 0.42 + r() * 0.1).multiplyScalar(2.1).getHex();
    let slot = 0; if (fades) { slot = this.slots.alloc(); this.trees.push({ x, z, h: (kind === 'oak' ? 4.2 : 3.8) * scale, r: (kind === 'oak' ? 2.4 : 1.7) * scale, slot, alpha: 1 }); }
    this.put(`${kind}${r() > 0.5 ? 1 : 0}`, { x, z, yaw: r() * 6.283, sx: scale * (0.92 + r() * 0.16), sy: scale * (0.94 + r() * 0.12), sz: scale * (0.92 + r() * 0.16), tint, slot });
  }
  furniture(f: Furniture) {
    const s = Math.round(f.x * 13 + f.z * 29), r = rng(s);
    if (f.type === 'tree') this.tree(f.x, f.z, 'oak', 1 + r() * 0.18, s, true);
    else if (f.type === 'tree_pine') this.tree(f.x, f.z, 'pine', 0.98 + r() * 0.12, s, true);
    else if (f.type === 'bush') this.put(`bush${r() > 0.5 ? 1 : 0}`, { x: f.x, z: f.z, yaw: r() * 6.283, sx: 1.05 + r() * 0.15, sy: 0.95 + r() * 0.2, sz: 1.05 + r() * 0.15, tint: r() > 0.7 ? 0xd8e0b0 : 0xffffff });
    else if (f.type === 'hedge') this.hedge(f.x, f.z, f.spec.w, f.spec.h, f.yaw);
  }
  hedge(x: number, z: number, len: number, h: number, yaw: number) { const n = Math.max(1, Math.round(len)), u = len / n; for (let i = 0; i < n; i++) { const o = -len / 2 + (i + 0.5) * u; this.put('hedge', { x: x + Math.cos(yaw) * o, z: z - Math.sin(yaw) * o, yaw: yaw + (i % 2 ? Math.PI : 0), sx: u, sy: h, sz: 1 }); } }
  fence(f: FencePiece) { const mid = (f.a0 + f.a1) / 2; this.hedge(f.axis === 'x' ? mid : f.c, f.axis === 'x' ? f.c : mid, f.a1 - f.a0, f.h, f.axis === 'x' ? 0 : Math.PI / 2); }
  mounts(m: Mounts) { for (const l of m.climbLeaves) this.put('vine', { x: l.x, y: l.y - 0.1, z: l.z, yaw: l.x * 40, sx: l.s, sy: l.s, sz: l.s, slot: l.slot }); for (const f of m.flowers) this.put(`flower${f.c}`, { x: f.x, z: f.z, yaw: f.x * 31, sx: 1.1, sy: 1.1, sz: 1.1 }); m.hedges.forEach((f) => this.fence(f)); }
  /** Loose grass over the lawns, denser along edges the mower misses. */
  grass(world: WorldModel, houses: House[], count: number) {
    const r = rng(77); for (let i = 0, tries = 0; i < count && tries < count * 4; tries++) { const x = -114 + r() * 208, z = -43 + r() * 86; if (world.surfaceAt(x, z, 0) !== 'grass' || houses.some((h) => h.rooms.some((q) => x > q.x0 - 0.2 && x < q.x1 + 0.2 && z > q.z0 - 0.2 && z < q.z1 + 0.2))) continue; const s = 0.7 + r() * 0.7; this.put('tuft', { x, z, y: -0.02, yaw: r() * 6.283, sx: s, sy: s, sz: s, tint: r() > 0.8 ? 0xd9d18a : 0xffffff }); i++; }
  }
  build() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const [name, all] of this.lists) {
      const b = this.models.get(name)!, parts: [MatId | 'solid', THREE.BufferGeometry][] = [...(extras.get(b) ?? [])], stem = b.casterGeometry('shell', false); for (const key of b.sinks.keys()) parts.push([key.split('/')[1].replace('+', '') as MatId, b.geometry(key, false)!]);
      const chunks = new Map<number, Inst[]>(); for (const i of all) { const k = Math.floor((i.x + 120) / 44) * 2 + (i.z > 0 ? 1 : 0), l = chunks.get(k); if (l) l.push(i); else chunks.set(k, [i]); }
      for (const [k, list] of chunks) for (const [mat, src] of parts) {
        const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv', 'color', 'aSurf']) if (src.hasAttribute(a)) g.setAttribute(a, src.getAttribute(a)); g.setIndex(src.getIndex()); const meta = new Uint16Array(list.length * 2); list.forEach((i, n) => { meta[n * 2] = i.slot; }); g.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 2));
        const mesh = new THREE.InstancedMesh(g, this.lib.get(mat), list.length); mesh.name = `foliage.${name}.${k}`; list.forEach((i, n) => { m.compose(new THREE.Vector3(i.x, i.y, i.z), q.setFromAxisAngle(up, i.yaw), new THREE.Vector3(i.sx, i.sy, i.sz)); mesh.setMatrixAt(n, m); mesh.setColorAt(n, c.set(mat === 'solid' || mat === 'dirt' ? 0xffffff : i.tint)); });
        mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.computeBoundingSphere(); this.group.add(mesh); if (name === 'tuft') this.tufts.push(mesh);
        if (mat === 'leaf' || mat === 'needle') this.shade(mesh, thin(g), mat, meta);
      }
      if (stem) for (const [k, list] of chunks) { const twin = this.group.children.find((o) => o.name === `foliage.${name}.${k}`) as THREE.InstancedMesh; this.shade(twin, stem.clone(), 'solid', new Uint16Array(list.length * 2)); }
    }
    this.lists.clear();
  }
  /** Shadow-only copy of an instanced batch with its own, simpler geometry. */
  private shade(of: THREE.InstancedMesh, g: THREE.BufferGeometry, mat: MatId | 'solid', meta: Uint16Array) {
    g.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 2)); const m = new THREE.InstancedMesh(g, mat === 'solid' ? this.lib.caster : this.lib.get(mat), of.count); m.instanceMatrix = of.instanceMatrix; m.name = `${of.name}.shadow`;
    m.castShadow = true; m.customDepthMaterial = this.lib.depth(mat); m.layers.set(SHADOW_OUT); m.matrixAutoUpdate = false; m.boundingSphere = of.boundingSphere; this.group.add(m);
  }
  /** Loose grass is left out when zoomed far out or on low quality. */
  setGrass(on: boolean) { for (const m of this.tufts) m.visible = on; }
  /** Fade trees that stand between the camera and the player, or in front of the open house. */
  update(dt: number, px: number, py: number, pz: number, cx: number, cz: number, open: House | null) {
    for (const t of this.trees) {
      // Follow the view ray through the crown down to the player's floor.
      const s = Math.max(0, t.h - py) / VIEW_TAN, gx = t.x - cx * s, gz = t.z - cz * s, f = open?.footprint; let hide = 0;
      const reach = t.r + 1.6, along = (px - gx) * cx + (pz - gz) * cz, side = (px - gx) * -cz + (pz - gz) * cx, ahead = (t.x - px) * cx + (t.z - pz) * cz;
      if (ahead > 0.3 && Math.abs(side) < reach && along > -t.r * 1.9 - 1.5 && along < s + 0.8) hide = 1;
      if (f && ahead > 0) { for (const k of [0, 0.5, 1]) { const x = t.x - cx * s * k, z = t.z - cz * s * k; if (x > f.x0 - t.r && x < f.x1 + t.r && z > f.z0 - t.r && z < f.z1 + t.r) hide = 1; } }
      const a = approach(t.alpha, hide ? 0.1 : 1, 6, 0.6, dt); if (a !== t.alpha) { t.alpha = a; this.slots.setAlpha(t.slot, a); }
    }
  }
}
