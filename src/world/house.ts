import { HEAD_Y, SILL_Y, STORY_H, WALL_T, type AlarmDef, type BreakerDef, type FencePiece, type House, type LightSource, type Opening, type Rect, type Room, type WallPiece } from '../core/types';
import type { Builder } from './builder';
import { largestRects, minusRect, type HouseSlots } from './cutaway';
import type { MatId } from './materials';
import { chimney, crossGable, crossHip, dormer, flat, gable, hip, lookout, type RoofStyle } from './roofs';
import { NO_CLIP, type RoomTable, type Slots } from './slots';
import { hash2, rng, signRow, type SignText } from './textures';

type V3 = [number, number, number];
/** Slots of an opening's moving and swappable parts. */
export interface OpeningParts {
  opening: Opening;
  leaves: { slot: number; angle?: number; offset?: V3 }[];
  intact: number | null; cut: number | null; broken: number | null;
}
export interface Mounts { climbLeaves: { x: number; y: number; z: number; s: number; slot: number }[]; flowers: { x: number; z: number; c: number }[]; hedges: FencePiece[] }
export interface BuiltHouse {
  slots: HouseSlots;
  openings: OpeningParts[];
  lamps: { light: LightSource; slot: number }[];
  breakers: { def: BreakerDef; door: number; ok: number; bad: number; /** How far the cover has swung open. */ t?: number }[];
  alarm: { def: AlarmDef; armed: number; clear: number; screen: number } | null;
  mounts: Mounts;
  /** Whether its rooms are being drawn. */
  seen?: boolean;
}

interface Look {
  /** Material and colour of the upper storey and gables; falls back to the wall style. */
  upper?: [MatId, number]; roof: MatId; pitch: number; over: number; hip?: boolean; wing: 'gable' | 'hip' | 'flat';
  /** Cross gables on the front: [local x, width]. */
  gables: [number, number][];
  porch: 'cottage' | 'hood' | 'slab' | 'timber' | 'arcade' | 'portico';
  shutters?: number; chimney?: [number, number, MatId, number]; garage: number; quoins?: number; frame: number; solar?: boolean; /** Hipped bays on the front and back: [local x, width, side]. */ bays?: [number, number, 1 | -1][]; /** Dormers: [local x, side]. */ dormers?: [number, 1 | -1][]; tower?: [number, number]; muntins: number; skylights?: [number, number][];
}
const LOOKS: Record<House['id'], Look> = {
  h101: { roof: 'shingle', pitch: 0.56, over: 0.55, wing: 'gable', gables: [[-4.4, 5], [4, 3.6]], porch: 'cottage', shutters: 0x44584f, chimney: [3.4, -2.6, 'brick', 0x8e5a48], garage: 0xe6e2d8, frame: 0xf0ede4, muntins: 2 },
  h102: { roof: 'shingle', pitch: 0.5, over: 0.5, wing: 'gable', gables: [[-5.4, 6.4], [6.4, 4.6]], porch: 'hood', shutters: 0x2b3a44, chimney: [-1, -3.4, 'brick', 0x7d4a3c], garage: 0xd6d2c6, frame: 0xe8e4d9, muntins: 2 },
  h103: { upper: ['wood', 0x9a6a42], roof: 'sheet', pitch: 0.36, over: 0.65, wing: 'flat', gables: [], porch: 'slab', garage: 0x3a4148, frame: 0x24282d, solar: true, muntins: 0, skylights: [[5, 2.6], [-6.4, -3.2]] },
  h104: { upper: ['stucco', 0xc3b392], roof: 'slate', pitch: 0.72, over: 0.45, wing: 'gable', gables: [[-5, 5.4], [6, 3.8]], porch: 'timber', chimney: [-2.4, -4.4, 'stone', 0x8b8274], garage: 0x4a3325, frame: 0x3b2c20, muntins: 3 },
  h105: { roof: 'barreltile', pitch: 0.4, over: 0.7, hip: true, wing: 'hip', gables: [], porch: 'arcade', garage: 0x2e3236, frame: 0x2a2d31, muntins: 0, bays: [[-8.4, 5.6, 1], [8.2, 5.2, 1], [-8, 5.4, -1], [6.6, 6.4, -1]], tower: [0.4, 3.2], chimney: [-10, -5, 'stucco', 0xc8bda8] },
  h106: { roof: 'slate', pitch: 0.52, over: 0.6, hip: true, wing: 'hip', gables: [[-11, 7], [10.2, 7]], porch: 'portico', quoins: 0xd9d2c2, chimney: [-15.6, 4.5, 'stone', 0xb0a797], garage: 0x2b2420, frame: 0xe4dece, muntins: 3, dormers: [[-5.4, 1], [4.8, 1], [-12.4, -1], [-6.2, -1], [0, -1], [6.2, -1], [12.4, -1]] },
};
const FLOOR: Record<Room['floor'], [MatId, number]> = {
  hardwood: ['hardwood', 0x9a6a40], carpet: ['carpet', 0xa79c8c], tile: ['tile', 0xd4d1c8], concrete: ['concrete', 0xa3a19b], grass: ['lawn', 0x5a7a3c], asphalt: ['asphalt', 0x4a4d50], gravel: ['gravel', 0xb0a794], dirt: ['dirt', 0x5a4433],
};
const CARPETS = [0x8c8577, 0x6f7d8a, 0x8a6f66, 0x7c8570, 0x8f8a96];
const CURTAINS = [0xb7a88f, 0x7b8796, 0x9a6b5e, 0x7d8a6c, 0xcfc7b8, 0x5f6b7d];

export const outwardYaw = (h: House, o: Opening): number => {
  const w = h.walls.find((q) => q.openings.includes(o)), neg = w ? h.rooms.find((r) => r.id === w.roomNeg) : null, pos = w ? h.rooms.find((r) => r.id === w.roomPos) : null;
  const inNeg = !!neg && neg.kind !== 'balcony', inPos = !!pos && pos.kind !== 'balcony';
  // Interior doors open away from the lower-coordinate room; exterior ones face the outside.
  const plus = inNeg || !inPos;
  return o.axis === 'x' ? (plus ? 0 : Math.PI) : plus ? Math.PI / 2 : -Math.PI / 2;
};

/** Rooms worth panelling: big ones where people are received. */
const isGrand = (r: Room) => ['hall', 'gallery', 'library', 'living', 'dining', 'theater'].includes(r.kind) && (r.x1 - r.x0) * (r.z1 - r.z0) > 40;

export function buildHouse(b: Builder, h: House, slots: Slots, rooms: RoomTable): BuiltHouse {
  const L = LOOKS[h.id], S = h.style, q = (h.quarter * Math.PI) / 2, rand = rng(h.center.x * 31 + 7);
  const roomById = new Map(h.rooms.map((r) => [r.id, r]));
  const hs: HouseSlots = { house: h, top: 0, roof: slots.alloc(), lowRoof: slots.alloc(), level: [slots.alloc(), slots.alloc()], hung: [slots.alloc(), slots.alloc()], walls: [], followers: [] };
  const built: BuiltHouse = { slots: hs, openings: [], lamps: [], breakers: [], alarm: null, mounts: { climbLeaves: [], flowers: [], hedges: h.fences.filter((f) => f.kind === 'hedge') } };
  const skin = (level: number): [MatId, number] => (level === 1 && L.upper ? L.upper : [S.wall, S.color]);
  const local = (r: Rect): Rect => { const c = Math.round(Math.cos(q)), s = Math.round(Math.sin(q)); const f = (x: number, z: number) => { const dx = x - h.center.x, dz = z - h.center.z; return [dx * c - dz * s, dx * s + dz * c]; }; const [ax, az] = f(r.x0, r.z0), [bx, bz] = f(r.x1, r.z1); return { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) }; };
  const inHouse = (fn: () => void) => b.at(h.center.x, 0, h.center.z, q, fn);
  const frontYaw = Math.atan2(Math.sin(q), Math.cos(q)), isFront = (yaw: number) => Math.cos(yaw - frontYaw) > 0.9;
  const trimBox = (...a: Parameters<Builder['box']>) => b.use('paint', S.trim).box(...a);

  // ------------------------------------------------------------ floors
  for (const r of h.rooms) {
    let [mat, color] = FLOOR[r.floor];
    if (r.floor === 'carpet') color = CARPETS[Math.floor(hash2(r.x0 * 7, r.z0 * 5, r.level) * CARPETS.length)];
    if (r.kind === 'vault') { mat = 'metal'; color = 0x9aa3ab; } else if (r.floor === 'tile' && (h.difficulty >= 4 || r.kind === 'bath')) { mat = r.kind === 'kitchen' ? 'tile' : 'marble'; color = r.kind === 'bath' ? 0xd9dcd9 : 0xd8d0c2; }
    else if (r.floor === 'hardwood') color = [0x9a6a40, 0x8a5a38, 0xa67a4e, 0x7a4c30][(r.id.length + h.difficulty) % 4];
    const y = r.level * STORY_H, shell = r.kind === 'balcony';
    b.slot = shell ? hs.level[1] : hs.level[r.level]; b.room = shell ? 0 : rooms.of(r.id);
    let parts: Rect[] = [r];
    if (r.level === 1) for (const s of h.stairs) parts = parts.flatMap((p) => minusRect(p, s));
    for (const p of parts) {
      const w = p.x1 - p.x0, d = p.z1 - p.z0, x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2;
      b.use(mat, color).quad([p.x0, y, p.z1], [p.x1, y, p.z1], [p.x1, y, p.z0], [p.x0, y, p.z0]);
      if (r.level === 1) {
        // Joists and subfloor show in section when the storey below is open.
        const e = shell ? 0 : 0.11, inset = (v: number, edge: number) => (Math.abs(v - edge) < 1e-3 ? e : 0);
        const x0 = p.x0 + inset(p.x0, r.x0), x1 = p.x1 - inset(p.x1, r.x1), z0 = p.z0 + inset(p.z0, r.z0), z1 = p.z1 - inset(p.z1, r.z1);
        if (shell) b.use('paint', S.trim).box(x, y - 0.24, z, w + 0.1, 0.235, d + 0.1);
        else b.inRoom(0, () => b.use('wood', 0xa9875c).box((x0 + x1) / 2, y - 0.2, (z0 + z1) / 2, x1 - x0, 0.195, z1 - z0));
      }
    }
    if (shell) for (const [cx, cz] of [[r.x0 + 0.25, r.z0], [r.x1 - 0.25, r.z0], [r.x0 + 0.25, r.z1], [r.x1 - 0.25, r.z1]] as const) {
      const f = h.footprint; if (cx > f.x0 - 0.05 && cx < f.x1 + 0.05 && cz > f.z0 - 0.05 && cz < f.z1 + 0.05) continue;
      b.slot = hs.lowRoof; const px = cx, pz = cz - Math.sign(cz - (r.z0 + r.z1) / 2) * 0.12;
      if (h.difficulty >= 4) b.use('stucco', S.trim === 0x2c2f33 ? S.color : S.trim).lathe(px, 0, pz, [[0, 0], [0.2, 0], [0.2, 0.12], [0.14, 0.18], [0.12, 2.5], [0.18, 2.62], [0.2, 2.76], [0, 2.76]], 14);
      else b.use('wood', S.trim).box(px, 0, pz, 0.16, 2.76, 0.16);
    }
  }

  // Large rooms get an inlaid border on the floor and a chandelier where their light hangs.
  for (const r of h.rooms) if (isGrand(r)) {
    const y = r.level * STORY_H, X0 = r.x0 + 0.62, X1 = r.x1 - 0.62, Z0 = r.z0 + 0.62, Z1 = r.z1 - 0.62, lamp = h.lights.find((l) => l.roomId === r.id); b.chunk = `in${r.level}`; b.slot = hs.level[r.level]; b.room = rooms.of(r.id);
    if (r.floor !== 'carpet' && !h.stairs.some((s) => s.x0 < r.x1 && s.x1 > r.x0 && s.z0 < r.z1 && s.z1 > r.z0)) for (const [i, w] of [[0, 0.16], [0.26, 0.05]]) { b.use(r.floor === 'tile' ? 'marble' : 'hardwood', r.floor === 'tile' ? 0x4a4238 : 0x3d2415); const x0 = X0 + i, x1 = X1 - i, z0 = Z0 + i, z1 = Z1 - i, q = (a: number, c: number, e: number, f: number) => b.quad([a, y + 0.005, f], [c, y + 0.005, f], [c, y + 0.005, e], [a, y + 0.005, e]); q(x0, x1, z0, z0 + w); q(x0, x1, z1 - w, z1); q(x0, x0 + w, z0, z1); q(x1 - w, x1, z0, z1); }
    if (lamp && !h.stairs.some((q) => lamp.x > q.x0 - 0.7 && lamp.x < q.x1 + 0.7 && lamp.z > q.z0 - 0.7 && lamp.z < q.z1 + 0.7) && (r.x1 - r.x0) * (r.z1 - r.z0) > 48) b.at(lamp.x, y, lamp.z, 0.3, () => {
      b.slot = hs.hung![r.level]; b.casts = false; const big = (r.x1 - r.x0) * (r.z1 - r.z0) > 85, R = big ? 0.62 : 0.46; b.use('chrome', 0xc09a55).bar([0, 2.2, 0], [0, 2.69, 0], 0.014, 6).lathe(0, 1.98, 0, [[0, 0], [0.05, 0.02], [0.09, 0.1], [0.04, 0.2], [0.03, 0.26]], 12);
      for (let i = 0; i < (big ? 8 : 6); i++) { const a = (i / (big ? 8 : 6)) * 6.2832, cx = Math.cos(a), cz = Math.sin(a); b.use('chrome', 0xc09a55).bar([cx * 0.04, 2.08, cz * 0.04], [cx * R * 0.6, 2.0, cz * R * 0.6], 0.013, 5).bar([cx * R * 0.6, 2.0, cz * R * 0.6], [cx * R, 2.12, cz * R], 0.013, 5).cyl(cx * R, 2.12, cz * R, 0.035, 0.02, 8); b.use('paint', 0xf0e9d8).cyl(cx * R, 2.14, cz * R, 0.014, 0.09, 6); b.use('lamp', 0xffdca0).ball(cx * R, 2.265, cz * R, 0.026, 0.042, 0.026, 8); }
      b.casts = true;
    });
    b.chunk = 'shell';
  }

  // ------------------------------------------------------------ walls and openings
  const outerEnds = h.walls.filter((w) => w.kind === 'exterior');
  h.walls.forEach((w, wi) => {
    const slot = slots.alloc(); hs.walls.push({ wall: w, slot }); b.slot = slot;
    const y0 = w.level * STORY_H, neg = roomById.get(w.roomNeg ?? ''), pos = roomById.get(w.roomPos ?? '');
    if (w.kind === 'rail') { b.room = 0; rail(b, h, w, y0); return; }
    const inNeg = !!neg && neg.kind !== 'balcony', inPos = !!pos && pos.kind !== 'balcony';
    const hits = (a: number) => outerEnds.some((o) => o.level === w.level && o.axis !== w.axis && Math.abs(o.c - a) < 0.01 && o.a0 <= w.c + 0.01 && o.a1 >= w.c - 0.01);
    const lo = w.a0 - (w.kind === 'exterior' || !hits(w.a0) ? WALL_T / 2 - (w.kind === 'interior' ? 0.003 : 0) : 0), hi = w.a1 + (w.kind === 'exterior' || !hits(w.a1) ? WALL_T / 2 - (w.kind === 'interior' ? 0.003 : 0) : 0);
    const X = (a: number, y: number, side: number): V3 => (w.axis === 'x' ? [a, y, w.c + side] : [w.c + side, y, a]);
    const ht = WALL_T / 2, [om, oc] = skin(w.level);
    const paper = (r: Room): [MatId, number] => (r.kind === 'bath' ? ['tile', r.tint] : r.kind === 'garage' ? ['plaster', 0xb5b3ad] : r.kind === 'vault' ? ['metal', 0x848d96] : r.kind === 'library' ? ['wood', 0x6b4a30] : ['plaster', r.tint]);
    // One solid block of wall between two positions and heights. Every block is closed so a cut shows its section.
    const block = (a: number, c: number, yb: number, yt: number) => {
      if (c - a < 1e-4 || yt - yb < 1e-4) return;
      const face = (r: Room | undefined, inside: boolean, side: number) => {
        b.room = inside ? rooms.of(r!.id) : 0; const [m, k] = inside ? paper(r!) : [om, oc]; b.use(m, k);
        const f = (side > 0) === (w.axis === 'x'), p = X(a, yb, side), qq = X(c, yb, side), r2 = X(c, yt, side), s2 = X(a, yt, side);
        if (f) b.quad(p, qq, r2, s2); else b.quad(qq, p, s2, r2);
      };
      face(neg, inNeg, -ht); face(pos, inPos, ht);
      b.room = w.kind === 'exterior' ? 0 : rooms.of((inNeg ? neg : pos)!.id); const [m, k] = w.kind === 'exterior' ? [om, oc] : paper((inNeg ? neg : pos)!); b.use(m, k);
      const ends = w.axis === 'x' ? 1 : -1;
      const e0: V3[] = [X(a, yb, -ht), X(a, yb, ht), X(a, yt, ht), X(a, yt, -ht)], e1: V3[] = [X(c, yb, ht), X(c, yb, -ht), X(c, yt, -ht), X(c, yt, ht)], up: V3[] = [X(a, yt, ht), X(c, yt, ht), X(c, yt, -ht), X(a, yt, -ht)], dn: V3[] = [X(a, yb, -ht), X(c, yb, -ht), X(c, yb, ht), X(a, yb, ht)];
      for (const f of [e0, e1, up, dn]) { if (ends < 0) f.reverse(); b.quad(f[0], f[1], f[2], f[3]); }
    };
    const span = (o: Opening): [number, number] => { const c = w.axis === 'x' ? o.x : o.z; return [c - o.width / 2, c + o.width / 2]; };
    let at = lo;
    const base: [number, number][] = [];
    for (const o of w.openings) {
      const [a, c] = span(o); block(at, a, y0, y0 + STORY_H); base.push([at, a]); at = c;
      const head = o.kind === 'garage' ? 2.5 : o.kind === 'window' ? HEAD_Y : HEAD_Y + 0.05;
      block(a, c, y0 + head, y0 + STORY_H);
      if (o.kind === 'window') { block(a, c, y0, y0 + SILL_Y); base.push([a, c]); }
    }
    block(at, hi, y0, y0 + STORY_H); base.push([at, hi]);

    // Skirting inside, plinth, corner trim and storey band outside.
    const strip = (a: number, c: number, side: number, y: number, hgt: number, t: number) => { if (c - a < 0.02) return; const m = (a + c) / 2, off = side * (ht + t / 2); if (w.axis === 'x') b.box(m, y, w.c + off, c - a, hgt, t); else b.box(w.c + off, y, m, t, hgt, c - a); };
    const eRoom = (r: Room | undefined, ok: boolean, side: number) => {
      if (ok && r!.kind !== 'garage' && r!.kind !== 'vault' && r!.kind !== 'bath') { b.chunk = `in${w.level}`; b.room = rooms.of(r!.id); const dark = r!.kind === 'library' || (h.difficulty === 5 && r!.kind === 'gallery'), wood = dark ? 0x4d3423 : 0xe6e1d6; b.use('paint', wood); for (const [a, c] of base) strip(Math.max(a, w.a0 + ht), Math.min(c, w.a1 - ht), side, y0, 0.13, 0.022);
        if (isGrand(r!)) {
          // Panelled dado with a rail, and a cornice under the ceiling line.
          b.casts = false; for (const [a0, c0] of base) { const a = Math.max(a0, w.a0 + ht), c = Math.min(c0, w.a1 - ht); if (c - a < 0.12) continue; b.use('paint', dark ? 0x5a3c28 : 0xd9d3c6); strip(a, c, side, y0 + 0.13, 0.7, 0.01); b.use('paint', wood); strip(a, c, side, y0 + 0.83, 0.055, 0.04); strip(a, c, side, y0 + 0.13, 0.07, 0.024); strip(a, c, side, y0 + 0.75, 0.08, 0.024); const n = Math.max(1, Math.round((c - a) / 0.85)); for (let i = 0; i <= n; i++) { const p = a + ((c - a) * i) / n; strip(Math.max(a, p - 0.045), Math.min(c, p + 0.045), side, y0 + 0.13, 0.7, 0.024); } }
          strip(w.a0 + ht, w.a1 - ht, side, y0 + 2.5, 0.07, 0.03); strip(w.a0 + ht, w.a1 - ht, side, y0 + 2.57, 0.1, 0.055); b.casts = true;
        }
        b.chunk = 'shell'; }
      if (!ok) {
        b.room = 0;
        if (w.level === 0) { b.use(S.wall === 'siding' ? 'brick' : 'concrete', S.wall === 'siding' ? 0x7d6a60 : 0x918b80); for (const [a, c] of base) strip(a - (a === lo ? 0.03 : 0), c + (c === hi ? 0.03 : 0), side, 0, 0.36, 0.03); }
        else { b.use(L.upper?.[0] === 'stucco' ? 'wood' : 'paint', L.upper?.[0] === 'stucco' ? 0x46321f : S.trim); strip(lo - 0.04, hi + 0.04, side, y0 - 0.11, 0.2, 0.045); }
        if (L.upper?.[0] === 'stucco' && w.level === 1) {
          // Exposed timber frame.
          b.use('wood', 0x46321f); strip(lo - 0.03, hi + 0.03, side, y0 + 2.82, 0.16, 0.035); strip(lo, hi, side, y0 + 0.8, 0.12, 0.03);
          for (let p = lo + 0.08; p <= hi; p += 1.45) if (!w.openings.some((o) => { const [a, c] = span(o); return p > a - 0.2 && p < c + 0.2; })) strip(p - 0.07, p + 0.07, side, y0 + 0.09, 2.75, 0.035);
        }
        dress(w, lo, hi, side, y0, strip, span);
        for (const [e, sg] of [[lo, 1], [hi, -1]] as const) {
          const corner = !h.walls.some((o) => o !== w && o.level === w.level && o.axis === w.axis && Math.abs(o.c - w.c) < 0.01 && (Math.abs(o.a0 - w.a1) < 0.01 || Math.abs(o.a1 - w.a0) < 0.01) && (sg > 0 ? o.a1 < w.a0 + 0.1 : o.a0 > w.a1 - 0.1) && o.kind === 'exterior');
          if (!corner) continue;
          if (L.quoins) { b.use('stone', L.quoins); for (let k = 0; k < 7; k++) { const l = k % 2 ? 0.34 : 0.56; strip(Math.min(e - sg * 0.04, e + sg * l), Math.max(e - sg * 0.04, e + sg * l), side, y0 + 0.02 + k * 0.425, 0.4, 0.05); } }
          else if (S.wall === 'siding' && om === 'siding') { b.use('paint', S.trim); strip(Math.min(e - sg * 0.03, e + sg * 0.14), Math.max(e - sg * 0.03, e + sg * 0.14), side, y0 + (w.level ? 0.09 : 0.3), w.level ? 2.9 : 2.6, 0.035); }
        }
      }
    };
    eRoom(neg, inNeg, -1); eRoom(pos, inPos, 1);
    for (const o of w.openings) built.openings.push(opening(o, wi, y0));
  });
  for (const o of h.openings) if (o.kind === 'gate') built.openings.push(gate(o));

  /** Breaks up long blank stretches of outside wall the way each house would. */
  function dress(w: WallPiece, lo: number, hi: number, side: number, y0: number, strip: (a: number, c: number, side: number, y: number, h: number, t: number) => void, span: (o: Opening) => [number, number]) {
    const cuts = w.openings.map(span).sort((p, r) => p[0] - r[0]); let at = lo; const free: [number, number][] = []; for (const [a, c] of [...cuts, [hi, hi] as [number, number]]) { if (a - at > 1.7) free.push([at, a]); at = c; }
    const stone = S.wall === 'stone', fancy = S.wall === 'stucco' || h.id === 'h106', seed = Math.round(w.c * 7 + lo * 3 + w.level * 11);
    if (fancy) {
      const trim = h.id === 'h106' ? S.trim : 0xded3bd, mat: MatId = h.id === 'h106' ? 'concrete' : 'stucco';
      b.use(mat, trim); if (w.level === h.stories - 1) { strip(lo - 0.05, hi + 0.05, side, y0 + 2.72, 0.2, 0.07); strip(lo - 0.09, hi + 0.09, side, y0 + 2.88, 0.1, 0.13); }
      for (const [a, c] of free) {
        const n = Math.max(1, Math.round((c - a) / 3.1)), bw = (c - a) / n;
        for (let i = 0; i < n; i++) {
          const m = a + (i + 0.5) * bw, hw = Math.min(0.62, bw / 2 - 0.45), base = y0 + (w.level ? 0.75 : 0.85), top = y0 + (w.level ? 1.95 : 2.1);
          b.use(mat, trim); if (i || a > lo + 0.1) { const p = a + i * bw; strip(p - 0.17, p + 0.17, side, y0 + 0.3, 2.4, 0.07); strip(p - 0.22, p + 0.22, side, y0 + 0.3, 0.16, 0.1); strip(p - 0.23, p + 0.23, side, y0 + 2.52, 0.18, 0.11); }
          if (hw < 0.3) continue;
          // A blind arched window: recessed panel, moulded frame and sill, some with a grille of vine.
          b.use('stucco', h.id === 'h106' ? 0x6f6a60 : 0x9d8f78); strip(m - hw, m + hw, side, base, top - base, 0.012); for (let k = 0; k < 6; k++) { const q = (k + 0.5) / 6, r2 = hw * Math.sqrt(1 - q * q); strip(m - r2, m + r2, side, top + (k * hw * 0.8) / 6, (hw * 0.8) / 6, 0.012); }
          b.use(mat, trim); for (const e of [-1, 1]) strip(m + e * (hw + 0.05) - 0.06, m + e * (hw + 0.05) + 0.06, side, base, top - base, 0.06); strip(m - hw - 0.2, m + hw + 0.2, side, base - 0.1, 0.1, 0.13);
          for (let k = 0; k < 9; k++) { const t0 = (k / 9) * Math.PI, x = m + Math.cos(t0 + 0.17) * (hw + 0.05), y = top + Math.sin(t0 + 0.17) * (hw + 0.05) * 0.8; strip(x - 0.075, x + 0.075, side, y - 0.06, 0.13, 0.06); }
          if ((seed + i) % 3 === 0 && w.level === 0) for (let k = 0; k < 26; k++) { const x = m + (rand() - 0.5) * (hw * 2 + 0.7), y = 0.1 + rand() * rand() * 2.6, off = side * (WALL_T / 2 + 0.1); built.mounts.climbLeaves.push(w.axis === 'x' ? { x, y, z: w.c + off, s: 0.2 + rand() * 0.2, slot: b.slot } : { x: w.c + off, y, z: x, s: 0.2 + rand() * 0.2, slot: b.slot }); }
        }
      }
      return;
    }
    for (const [i, [a, c]] of free.entries()) {
      const kind = (seed + i * 2 + 40) % 4, m = (a + c) / 2;
      if (w.level === 1) { if (c - a > 3 && L.upper?.[0] !== 'stucco') { b.use('paint', S.trim); strip(m - 0.32, m + 0.32, side, y0 + 1.5, 0.52, 0.035); b.use('paint', 0x4d5257); for (let k = 0; k < 5; k++) strip(m - 0.25, m + 0.25, side, y0 + 1.57 + k * 0.08, 0.045, 0.05); } continue; }
      if (kind === 0) { b.use('metal', 0x8d959a); strip(m - 0.16, m + 0.16, side, 1.1, 0.42, 0.12); strip(m - 0.02, m + 0.02, side, 0, 1.1, 0.05); b.use('gloss', 0x9fb0b8); strip(m - 0.09, m + 0.09, side, 1.28, 0.18, 0.16); b.use('metal', 0x7a8186); strip(m + 0.2, m + 0.24, side, 0.3, 2.4, 0.05); }
      else if (kind === 1) { b.use('paint', 0x3f6b4a); for (let k = 0; k < 4; k++) strip(m - 0.2 + k * 0.03, m + 0.2 - k * 0.03, side, 0.75 + k * 0.07, 0.045, 0.16 - k * 0.02); b.use('metal', 0x8d959a); strip(m - 0.03, m + 0.03, side, 0.55, 0.2, 0.08); }
      else if (kind === 2 || stone) for (let k = 0; k < 40; k++) { const x = m + (rand() - 0.5) * Math.min(2.6, c - a - 0.4), y = 0.05 + rand() * rand() * 2.7, off = side * (WALL_T / 2 + 0.09); built.mounts.climbLeaves.push(w.axis === 'x' ? { x, y, z: w.c + off, s: 0.2 + rand() * 0.22, slot: b.slot } : { x: w.c + off, y, z: x, s: 0.2 + rand() * 0.22, slot: b.slot }); }
      if (c - a > 4.5) { b.use('paint', S.trim); strip(c - 0.34, c - 0.26, side, 0.3, 2.6, 0.08); }
    }
  }

  function follow(wall: number, level: 0 | 1, pivot?: V3, axis?: 0 | 1 | 2, max?: number): number { const s = slots.alloc(pivot, axis); hs.followers.push({ slot: s, wall, level, max }); return s; }

  function opening(o: Opening, wi: number, y0: number): OpeningParts {
    const yaw = outwardYaw(h, o), w = o.width, wallSlot = hs.walls[wi].slot, inner = roomById.get((o.axis === 'x' ? yaw === 0 : yaw > 0) ? h.walls[wi].roomNeg ?? '' : h.walls[wi].roomPos ?? ''), inR = rooms.of(inner?.id), outR = o.exterior ? 0 : rooms.of(o.rooms.find((r) => r !== inner?.id));
    const parts: OpeningParts = { opening: o, leaves: [], intact: null, cut: null, broken: null };
    b.slot = wallSlot; b.room = outR;
    b.at(o.x, y0, o.z, yaw, () => {
      const T = WALL_T, W = (x: number) => { const p = b.toWorld(x, 0, 0); return [p.x, y0, p.z] as V3; };
      const casing = (top: number, sill: number, color: number, wide = 0.1) => {
        for (const side of [1, -1]) {
          b.room = side > 0 ? outR : inR; b.use('paint', side > 0 || inner?.kind !== 'library' ? color : 0x4d3423);
          for (const sx of [-1, 1]) b.box(sx * (w / 2 + wide / 2 - 0.02), sill, side * (T / 2 + 0.012), wide, top - sill + wide, 0.035);
          b.box(0, top - 0.01, side * (T / 2 + 0.018), w + wide * 2 + 0.04, wide + 0.02, 0.045);
        }
        for (const sx of [-1, 1]) b.box(sx * (w / 2 - 0.02), sill, 0, 0.04, top - sill, T + 0.02);
        b.box(0, top - 0.04, 0, w, 0.04, T + 0.02);
      };
      const lite = (slot: number, room: number, x0: number, x1: number, a: number, c: number, z: number) => b.inSlot(slot, () => b.inRoom(room, () => b.use('pane', 0xa9c4d2).quad([x0, a, z], [x1, a, z], [x1, c, z], [x0, c, z])));
      const holed = (slot: number, x0: number, x1: number, a: number, c: number, z: number) => b.inSlot(slot, () => b.inRoom(inR, () => {
        const cx = (x0 + x1) / 2, cy = (a + c) / 2, r = Math.min(x1 - x0, c - a) * 0.36, n = 24, ring = (k: number, rr: number): V3 => [cx + Math.cos((k / n) * 6.2832) * rr, cy + Math.sin((k / n) * 6.2832) * rr, z];
        const edge = (k: number): V3 => { const t = (k / n) * 6.2832, dx = Math.cos(t), dy = Math.sin(t), m = Math.min((x1 - x0) / 2 / Math.max(1e-6, Math.abs(dx)), (c - a) / 2 / Math.max(1e-6, Math.abs(dy))); return [cx + dx * m, cy + dy * m, z]; };
        for (let k = 0; k < n; k++) { b.use('pane', 0xa9c4d2).quad(ring(k, r), edge(k), edge(k + 1), ring(k + 1, r)); b.use('paint', 0xe8f4f8).quad(ring(k, r - 0.008), ring(k, r + 0.008), ring(k + 1, r + 0.008), ring(k + 1, r - 0.008)); }
      }));
      const shards = (slot: number, x0: number, x1: number, a: number, c: number, z: number) => b.inSlot(slot, () => b.inRoom(inR, () => {
        const rr = rng(o.x * 13 + o.z * 7 + x0), W2 = x1 - x0, H = c - a; b.use('pane', 0xcfe4ec);
        for (let k = 0; k < 9; k++) { const t = k / 9, d = 0.1 + rr() * 0.28; b.poly([[x0 + W2 * t, a, z], [x0 + W2 * (t + 0.11), a, z], [x0 + W2 * (t + 0.05), a + H * d, z]]); b.poly([[x0 + W2 * (t + 0.11), c, z], [x0 + W2 * t, c, z], [x0 + W2 * (t + 0.05), c - H * d * 0.7, z]]); }
        b.use('glass', 0xdff0f5); for (let k = 0; k < 16; k++) { const px = x0 + rr() * W2, pz = -0.2 - rr() * 0.7, s = 0.03 + rr() * 0.06; b.poly([[px, 0.012 - (o.kind === 'window' ? 0 : 0), pz], [px + s, 0.012, pz + s * 0.4], [px + s * 0.3, 0.012, pz - s]]); }
      }));

      if (o.kind === 'arch') { casing(HEAD_Y, 0, inner?.kind === 'library' ? 0x4d3423 : 0xe6e1d6, 0.12); return; }
      if (o.kind === 'window') {
        casing(HEAD_Y, SILL_Y, L.frame, 0.11);
        b.room = 0; b.use('paint', L.frame).box(0, SILL_Y - 0.07, T / 2 + 0.05, w + 0.3, 0.08, 0.15, 0.012); b.room = inR; b.box(0, SILL_Y - 0.03, -T / 2 - 0.05, w + 0.16, 0.035, 0.12);
        if (L.shutters !== undefined && isFront(yaw)) { b.room = 0; for (const sx of [-1, 1]) { const x = sx * (w / 2 + 0.33); b.use('paint', L.shutters).box(x, SILL_Y - 0.02, T / 2 + 0.02, 0.4, 1.24, 0.035); for (let k = 0; k < 10; k++) b.tilt(x, SILL_Y + 0.05 + k * 0.11, T / 2 + 0.045, 0.55, 0, 0, () => b.box(0, 0, 0, 0.32, 0.085, 0.012)); } }
        if (h.style.wall === 'brick' || h.style.wall === 'stone') { b.room = 0; b.use(h.style.wall === 'brick' ? 'brick' : 'concrete', h.style.wall === 'brick' ? 0x9b6250 : 0xb9b09f).box(0, HEAD_Y + 0.1, T / 2 + 0.015, w + 0.44, 0.22, 0.04); b.box(0, HEAD_Y + 0.08, T / 2 + 0.03, 0.18, 0.28, 0.06); }
        const units = w > 1.45 ? 2 : 1, uw = w / units, mid = (SILL_Y + HEAD_Y) / 2;
        const sash = slots.alloc(); hs.followers.push({ slot: sash, wall: wi, level: o.level }); parts.leaves.push({ slot: sash, offset: [0, 0.5, 0] });
        parts.intact = follow(wi, o.level); parts.cut = follow(wi, o.level); parts.broken = follow(wi, o.level); parts.leaves.push({ slot: parts.intact, offset: [0, 0.5, 0] }, { slot: parts.cut, offset: [0, 0.5, 0] }, { slot: parts.broken, offset: [0, 0.5, 0] });
        for (let u = 0; u < units; u++) {
          const cx = -w / 2 + uw * (u + 0.5), hw = uw / 2 - 0.03;
          const sashFrame = (a: number, c: number, z: number) => {
            b.use('paint', L.frame); for (const sx of [-1, 1]) b.box(cx + sx * (hw - 0.02), a, z, 0.045, c - a, 0.04);
            b.box(cx, a, z, hw * 2, 0.045, 0.045).box(cx, c - 0.045, z, hw * 2, 0.045, 0.045);
            for (let k = 1; k < L.muntins; k++) b.box(cx - hw + (k * hw * 2) / L.muntins, a, z, 0.018, c - a, 0.02);
            if (L.muntins > 1) b.box(cx, (a + c) / 2 - 0.01, z, hw * 2, 0.018, 0.02);
          };
          b.room = 0; b.slot = wallSlot; if (units > 1 && u) b.use('paint', L.frame).box(-w / 2 + uw * u, SILL_Y, 0, 0.07, HEAD_Y - SILL_Y, T + 0.03);
          sashFrame(mid, HEAD_Y - 0.03, 0.035); lite(wallSlot, inR, cx - hw + 0.03, cx + hw - 0.03, mid + 0.03, HEAD_Y - 0.06, 0.035);
          b.slot = sash; sashFrame(SILL_Y + 0.01, mid + 0.04, -0.015); b.slot = wallSlot;
          const g = [cx - hw + 0.03, cx + hw - 0.03, SILL_Y + 0.05, mid, -0.015] as const;
          lite(parts.intact, inR, ...g); holed(parts.cut, ...g); shards(parts.broken, ...g);
        }
        // Curtains or a blind inside.
        if (inner && inner.kind !== 'garage' && inner.kind !== 'vault') {
          b.room = inR; const kind = inner.kind === 'study' || inner.kind === 'security' || inner.kind === 'gameroom' || inner.kind === 'bath' || inner.kind === 'kitchen';
          if (kind) { b.use('paint', 0xd8d4c9).box(0, HEAD_Y + 0.02, -T / 2 - 0.06, w + 0.1, 0.07, 0.07); for (let k = 0; k < 6; k++) b.tilt(0, HEAD_Y - 0.04 - k * 0.055, -T / 2 - 0.06, 0.5, 0, 0, () => b.box(0, 0, 0, w + 0.04, 0.045, 0.008)); }
          else {
            const cc = CURTAINS[Math.floor(hash2(inner.x0 * 3, inner.z0 * 3, 5) * CURTAINS.length)];
            b.use('metal', 0x5a4a38).bar([-w / 2 - 0.3, 2.3, -T / 2 - 0.1], [w / 2 + 0.3, 2.3, -T / 2 - 0.1], 0.014, 6);
            b.use('fabric', cc); for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) b.cyl(sx * (w / 2 + 0.22 - k * 0.085), 0.25, -T / 2 - 0.1 - (k % 2) * 0.025, 0.055, 2.05, 7, 0.045);
          }
        }
        return;
      }
      if (o.kind === 'door') {
        const top = HEAD_Y, dbl = w >= 1.4, ext = o.exterior, n = dbl ? 2 : 1, lw = (w - 0.06) / n, color = ext ? S.door : inner?.kind === 'library' || h.difficulty === 5 ? 0x5a3a26 : 0xe9e5da;
        casing(top, 0, ext ? S.trim : inner?.kind === 'library' ? 0x4d3423 : 0xe6e1d6, 0.11);
        b.room = outR; b.use('wood', 0x6e5138).box(0, 0, 0, w, 0.018, T + 0.04);
        for (let k = 0; k < n; k++) {
          const hinge = k ? w / 2 - 0.03 : -w / 2 + 0.03, dir = k ? -1 : 1, s = follow(wi, o.level, W(hinge), 0); parts.leaves.push({ slot: s, angle: dir * 1.62 });
          b.inSlot(s, () => {
            const cx = hinge + (dir * lw) / 2, wood = ext && (h.id === 'h104' || h.id === 'h106');
            for (const side of [1, -1]) {
              b.room = side > 0 ? outR : inR; b.use(wood || color === 0x5a3a26 ? 'wood' : 'paint', color);
              b.box(cx, 0.02, side * 0.0115, lw - 0.012, top - 0.07, 0.023);
              if (h.id === 'h103' && ext) { b.use('pane', 0xa9c4d2).box(cx, 0.35, side * 0.024, 0.16, 1.4, 0.008); b.use('paint', 0xffffff); }
              else for (const [py, ph] of ext ? [[0.18, 0.62], [0.95, 0.95]] : [[0.16, 0.7], [1.0, 0.92]]) for (const sx of [-1, 1]) { const pw = lw / 2 - 0.13; if (pw > 0.08) b.box(cx + sx * (pw / 2 + 0.035), py, side * 0.026, pw, ph, 0.014, 0.006); }
              b.use('chrome', ext ? 0xc9a86a : 0xb9b9b4); const hx = hinge + dir * (lw - 0.09); b.box(hx, 0.92, side * 0.028, 0.045, 0.2, 0.01, 0.004); b.ball(hx, 1.0, side * 0.075, 0.032, 0.032, 0.028, 10); b.bar([hx, 1.0, 0.02 * side], [hx, 1.0, 0.07 * side], 0.011, 6);
              if (ext) b.at(hx, 1.2, side * 0.03, side > 0 ? 0 : Math.PI, () => b.use('chrome', 0xc9a86a).tilt(0, 0, 0, Math.PI / 2, 0, 0, () => b.cyl(0, 0, 0, 0.028, 0.018, 12)));
            }
            if (ext && isFront(yaw)) { b.room = 0; b.use('chrome', 0xb08d52).box(cx, 1.52, 0.03, 0.09, 0.12, 0.018, 0.008).bar([cx - 0.035, 1.5, 0.045], [cx + 0.035, 1.5, 0.045], 0.008, 6); }
          });
        }
        parts.broken = follow(wi, o.level);
        b.inSlot(parts.broken, () => { b.room = outR; const r = rng(o.x * 5 + o.z); b.use('wood', 0xc79b62); for (let k = 0; k < 9; k++) b.tilt(w / 2 - 0.02 - r() * 0.05, 0.75 + r() * 0.5, (r() - 0.5) * 0.18, r() * 2 - 1, r() * 3, (r() - 0.5) * 1.6, () => b.box(0, 0, 0, 0.018, 0.12 + r() * 0.16, 0.012)); for (let k = 0; k < 8; k++) b.at(w / 2 - 0.1 - r() * 0.5, 0.004, -0.1 - r() * 0.7, r() * 6, () => b.box(0, 0, 0, 0.12 * r() + 0.04, 0.012, 0.02)); b.use('metal', 0x9a8a68).at(w / 2 - 0.25, 0.01, -0.35, 0.7, () => b.box(0, 0, 0, 0.05, 0.02, 0.16)); });
        return;
      }
      if (o.kind === 'garage') {
        casing(2.5, 0, S.trim, 0.14);
        const s = follow(wi, o.level, undefined, undefined, y0 + 2.5); parts.leaves.push({ slot: s, offset: [0, 2.42, 0] }); const bays = w > 5 ? 2 : 1, bw = w / bays;
        b.inSlot(s, () => {
          for (let u = 0; u < bays; u++) for (let k = 0; k < 4; k++) {
            const cx = -w / 2 + bw * (u + 0.5), y = 0.02 + k * 0.615, cols = Math.round(bw / 0.75);
            b.room = 0; b.use(h.id === 'h104' || h.id === 'h106' ? 'boards' : 'paint', L.garage).box(cx, y, 0.012, bw - 0.05, 0.6, 0.03, 0.01); b.inRoom(inR, () => b.box(cx, y, -0.02, bw - 0.05, 0.6, 0.03));
            for (let c = 0; c < cols; c++) { const x = cx - bw / 2 + ((c + 0.5) * bw) / cols, pw = bw / cols - 0.14; if (k === 3) { b.use('pane', 0xa9c4d2).box(x, y + 0.14, 0.03, pw, 0.32, 0.006); b.use('paint', L.garage).box(x, y + 0.11, 0.032, pw + 0.06, 0.03, 0.02).box(x, y + 0.46, 0.032, pw + 0.06, 0.03, 0.02).box(x, y + 0.13, 0.034, 0.02, 0.34, 0.012); } else b.use('paint', L.garage).box(x, y + 0.1, 0.028, pw, 0.4, 0.016, 0.008); }
          }
          b.use('chrome', 0xb0b0ac).box(0, 0.5, 0.05, 0.22, 0.035, 0.03, 0.01);
        });
        if (bays > 1) b.use('stone', S.trim).box(0, 0, 0.02, 0.3, 2.5, T + 0.1);
        parts.broken = follow(wi, o.level); b.inSlot(parts.broken, () => { b.room = 0; b.use('metal', 0x8c8c88); for (let k = 0; k < 4; k++) b.tilt(0.3 - k * 0.12, 0.05, 0.12 + k * 0.05, 0.3, k, 0.8, () => b.box(0, 0, 0, 0.03, 0.2, 0.02)); });
        return;
      }
      if (o.kind === 'glassdoor') {
        const fr = 0x2b2f33; b.use('paint', fr); for (const sx of [-1, 1]) b.box(sx * (w / 2 - 0.025), 0, 0, 0.06, HEAD_Y + 0.05, T + 0.05); b.box(0, HEAD_Y - 0.02, 0, w, 0.08, T + 0.05).box(0, 0, 0, w, 0.03, T);
        const panelOf = (x0: number, x1: number, z: number) => { b.use('paint', fr); for (const x of [x0 + 0.03, x1 - 0.03]) b.box(x, 0.03, z, 0.06, HEAD_Y - 0.05, 0.04); b.box((x0 + x1) / 2, 0.03, z, x1 - x0, 0.09, 0.04).box((x0 + x1) / 2, HEAD_Y - 0.09, z, x1 - x0, 0.07, 0.04); };
        b.room = 0; panelOf(-w / 2 + 0.02, 0.03, 0.03); lite(wallSlot, inR, -w / 2 + 0.07, 0, 0.12, HEAD_Y - 0.09, 0.03);
        const d = b.toWorld(-w / 2 + 0.06, 0, 0), o0 = b.toWorld(0, 0, 0), off: V3 = [d.x - o0.x, 0, d.z - o0.z], s = follow(wi, o.level); parts.leaves.push({ slot: s, offset: off });
        parts.intact = follow(wi, o.level); parts.cut = follow(wi, o.level); parts.broken = follow(wi, o.level); for (const g of [parts.intact, parts.cut, parts.broken]) parts.leaves.push({ slot: g, offset: off });
        b.slot = s; panelOf(-0.03, w / 2 - 0.02, -0.03); b.use('chrome', 0xb8b8b4).box(0.06, 0.95, 0.0, 0.03, 0.26, 0.03, 0.008);
        const g = [0.02, w / 2 - 0.07, 0.12, HEAD_Y - 0.09, -0.03] as const; lite(parts.intact, inR, ...g); holed(parts.cut, ...g); shards(parts.broken, ...g);
        b.slot = wallSlot; if (inner) { b.room = inR; b.use('fabric', CURTAINS[Math.floor(hash2(inner.x0, inner.z0, 8) * CURTAINS.length)]); for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) b.cyl(sx * (w / 2 + 0.26 - k * 0.08), 0.03, -T / 2 - 0.09 - (k % 2) * 0.03, 0.055, 2.25, 7, 0.045); }
        return;
      }
      // Vault: a thick steel door on heavy hinges with a wheel and locking bolts.
      for (const side of [1, -1]) { b.room = side > 0 ? outR : inR; b.use('metal', 0x6d757d); for (const sx of [-1, 1]) b.box(sx * (w / 2 + 0.09), 0, side * (T / 2 + 0.03), 0.22, HEAD_Y + 0.2, 0.08, 0.015); b.box(0, HEAD_Y, side * (T / 2 + 0.03), w + 0.4, 0.2, 0.08, 0.015); }
      const s = follow(wi, o.level, W(-w / 2 + 0.02), 0); parts.leaves.push({ slot: s, angle: 1.7 });
      b.inSlot(s, () => {
        b.room = outR; b.use('metal', 0x98a1a9).box(0, 0.03, 0.02, w - 0.05, HEAD_Y - 0.02, 0.2, 0.03); b.use('metal', 0x59626b).box(0, 0.18, 0.125, w - 0.32, HEAD_Y - 0.34, 0.03, 0.01);
        b.tilt(0.02, 1.05, 0.14, Math.PI / 2, 0, 0, () => { b.use('chrome', 0xd4d6d6).cyl(0, 0, 0, 0.05, 0.12, 14); }); b.use('chrome', 0xd4d6d6);
        for (let k = 0; k < 20; k++) { const a = (k / 20) * 6.2832, c = ((k + 1) / 20) * 6.2832; b.bar([0.02 + Math.cos(a) * 0.23, 1.05 + Math.sin(a) * 0.23, 0.25], [0.02 + Math.cos(c) * 0.23, 1.05 + Math.sin(c) * 0.23, 0.25], 0.017, 6); }
        for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.2832; b.bar([0.02, 1.05, 0.24], [0.02 + Math.cos(a) * 0.28, 1.05 + Math.sin(a) * 0.28, 0.25], 0.012, 6); }
        for (let k = 0; k < 5; k++) b.bar([w / 2 - 0.06, 0.35 + k * 0.38, 0.02], [w / 2 + 0.03, 0.35 + k * 0.38, 0.02], 0.03, 8);
      });
      b.room = outR; b.slot = wallSlot; keypad(b, w / 2 + 0.36, 1.25, T / 2 + 0.02); 
      parts.broken = follow(wi, o.level);
    });
    return parts;
  }

  function gate(o: Opening): OpeningParts {
    const f = h.fences.filter((g) => g.axis === o.axis && Math.abs(g.c - (o.axis === 'x' ? o.z : o.x)) < 0.01), kind = f[0]?.kind ?? 'wood', H = f[0]?.h ?? 1.8, w = o.width, dbl = w > 1.8, parts: OpeningParts = { opening: o, leaves: [], intact: null, cut: null, broken: null };
    b.room = 0; b.slot = 0;
    b.at(o.x, 0, o.z, o.axis === 'x' ? 0 : Math.PI / 2, () => {
      const post = kind === 'iron';
      for (const sx of [-1, 1]) { const x = sx * (w / 2 + (post ? 0.22 : 0.06)); if (post) { b.use('stone', S.wall === 'stucco' ? 0xb8ad98 : S.color).box(x, 0, 0, 0.44, H + 0.15, 0.44); b.use('concrete', 0xc4bcac).box(x, H + 0.15, 0, 0.56, 0.1, 0.56).box(x, H + 0.25, 0, 0.4, 0.07, 0.4); } else b.use('wood', 0x7d6248).box(x, 0, 0, 0.12, H + 0.1, 0.12); }
      const n = dbl ? 2 : 1, lw = w / n;
      for (let k = 0; k < n; k++) {
        const hx = k ? w / 2 : -w / 2, dir = k ? -1 : 1, p = b.toWorld(hx, 0, 0), s = slots.alloc([p.x, 0, p.z], 0); parts.leaves.push({ slot: s, angle: dir * 1.5 });
        b.inSlot(s, () => {
          if (post) {
            b.use('metal', 0x24282c); const top = (x: number) => H - 0.35 + 0.45 * Math.sin(((w / 2 - Math.abs(x)) / (w / 2)) * 1.57);
            for (let i = 0; i <= Math.round(lw / 0.13); i++) { const x = hx + (dir * i * lw) / Math.round(lw / 0.13), t = top(x); b.bar([x, 0.08, 0], [x, t, 0], 0.011, 5); b.cyl(x, t, 0, 0.022, 0.1, 5, 0.002); }
            for (const y of [0.12, 0.9, H - 0.5]) b.box(hx + (dir * lw) / 2, y, 0, lw, 0.045, 0.03);
            b.box(hx + dir * 0.03, 0.05, 0, 0.05, top(hx) + 0.05, 0.05).box(hx + dir * (lw - 0.03), 0.05, 0, 0.05, top(hx + dir * lw), 0.05);
          } else { b.use('boards', 0x9a7a58).box(hx + (dir * lw) / 2, 0.06, 0, lw - 0.03, H - 0.12, 0.035); b.use('wood', 0x7d6248); for (const y of [0.3, H - 0.45]) b.box(hx + (dir * lw) / 2, y, 0.03, lw - 0.05, 0.09, 0.03); b.tilt(hx + (dir * lw) / 2, 0.95, 0.03, 0, 0, dir * 0.86, () => b.box(0, -0.6, 0, 0.09, 1.3, 0.028)); b.use('metal', 0x33373b).box(hx + dir * (lw - 0.12), 1.0, 0.045, 0.14, 0.05, 0.03); }
        });
      }
    });
    return parts;
  }

  // ------------------------------------------------------------ stairs
  b.chunk = 'in0';
  for (const s of h.stairs) {
    const alongX = s.dir[1] === 'x', up = s.dir[0] === '+', len = alongX ? s.x1 - s.x0 : s.z1 - s.z0, w = alongX ? s.z1 - s.z0 : s.x1 - s.x0, yaw = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 }[s.dir], cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, n = 16;
    const lo = h.rooms.find((r) => r.level === 0 && cx > r.x0 && cx < r.x1 && cz > r.z0 && cz < r.z1), hiR = h.rooms.find((r) => r.level === 1 && cx > r.x0 && cx < r.x1 && cz > r.z0 && cz < r.z1);
    b.at(cx, 0, cz, yaw, () => {
      b.slot = hs.level[0]; b.room = rooms.of(lo?.id); const run = len / n, rise = STORY_H / n;
      for (let i = 0; i < n; i++) { const z = -len / 2 + run * (i + 0.5); b.use('paint', 0xe2ddd1).box(0, 0, z, w - 0.1, rise * (i + 1) - 0.035, run); b.use('wood', 0x7a4d2e).box(0, rise * (i + 1) - 0.035, z - 0.015, w - 0.06, 0.035, run + 0.035, 0.008); }
      const rl = (x: number) => { // Sloped balustrade.
        const y = (z: number) => ((z + len / 2) / len) * STORY_H; b.use('wood', 0x5d3a22); b.bar([x, y(-len / 2) + 0.98, -len / 2], [x, y(len / 2) + 0.98, len / 2], 0.034, 8);
        b.box(x, 0, -len / 2 + 0.03, 0.09, 1.15, 0.09, 0.012).ball(x, 1.2, -len / 2 + 0.03, 0.055); b.use('paint', 0xe2ddd1); for (let i = 0; i < n; i++) { const z = -len / 2 + run * (i + 0.5); b.bar([x, y(z), z], [x, y(z) + 0.96, z], 0.015, 6); }
        b.use('wood', 0x5d3a22).quad([x - 0.02, -0.02, -len / 2], [x + 0.02, -0.02, -len / 2], [x + 0.02, STORY_H - 0.05, len / 2], [x - 0.02, STORY_H - 0.05, len / 2]);
      };
      rl(w / 2 - 0.04); rl(-w / 2 + 0.04);
      b.slot = hs.level[1]; b.room = rooms.of(hiR?.id);
      const guard = (a: V3, c: V3) => { b.use('wood', 0x5d3a22).bar(a.map((v, i) => (i === 1 ? STORY_H + 0.95 : v)) as V3, c.map((v, i) => (i === 1 ? STORY_H + 0.95 : v)) as V3, 0.034, 8); const L2 = Math.hypot(c[0] - a[0], c[2] - a[2]), m = Math.max(2, Math.round(L2 / 0.14)); b.use('paint', 0xe2ddd1); for (let i = 1; i < m; i++) { const x = a[0] + ((c[0] - a[0]) * i) / m, z = a[2] + ((c[2] - a[2]) * i) / m; b.bar([x, STORY_H, z], [x, STORY_H + 0.95, z], 0.014, 5); } b.use('wood', 0x5d3a22); for (const e of [a, c]) b.box(e[0], STORY_H, e[2], 0.085, 1.08, 0.085, 0.012); };
      guard([w / 2, 0, -len / 2], [w / 2, 0, len / 2]); guard([-w / 2, 0, -len / 2], [-w / 2, 0, len / 2]); guard([-w / 2, 0, -len / 2], [w / 2, 0, -len / 2]);
    });
    void up;
  }
  b.chunk = 'shell';

  // ------------------------------------------------------------ roofs
  const rs: RoofStyle = { mat: L.roof, color: S.roof, trim: S.trim, wall: skin(h.stories - 1)[0], wallColor: skin(h.stories - 1)[1], pitch: L.pitch, over: L.over };
  const indoor = (l: number) => h.rooms.filter((r) => r.level === l && r.kind !== 'balcony').map(local);
  const main = largestRects(indoor(h.stories - 1)), under = largestRects(indoor(0));
  b.room = 0;
  const roofOver = (r: Rect, y: number, style: 'gable' | 'hip' | 'flat', st: RoofStyle, open?: 'x0' | 'x1' | 'z0' | 'z1'): number => {
    const w = r.x1 - r.x0 + WALL_T, d = r.z1 - r.z0 + WALL_T, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2; let rise = 0;
    // A wing's ridge runs into the wall it leans on; a free-standing roof has its ridge along the longer side.
    const alongX = open ? open[0] === 'x' : w >= d;
    b.at(cx, y, cz, alongX ? 0 : -Math.PI / 2, () => { const len = alongX ? w : d, sp = alongX ? d : w; rise = style === 'flat' ? flat(b, st, len, sp) : style === 'hip' && !open ? hip(b, st, len, sp) : gable(b, st, len, sp, [open === 'x0' || open === 'z0', open === 'x1' || open === 'z1']); });
    return rise;
  };
  inHouse(() => {
    const M = main[0], my = h.stories * STORY_H, big = Math.min(M.x1 - M.x0, M.z1 - M.z0) + WALL_T;
    b.slot = hs.roof; const rise = roofOver(M, my, L.hip ? 'hip' : 'gable', rs); hs.top = my + rise + 0.5;
    for (const [x, w] of L.gables) b.at(x, my, M.z1 + WALL_T / 2, 0, () => crossGable(b, { ...rs, wall: skin(h.stories - 1)[0] }, w, Math.min(big / 2, w / 2 + 0.6), rise));
    for (const [x, w, sd] of L.bays ?? []) b.at(x, my, sd > 0 ? M.z1 + WALL_T / 2 : M.z0 - WALL_T / 2, sd > 0 ? 0 : Math.PI, () => crossHip(b, rs, w, w / 2 + 1.4, 0.55));
    for (const [x, sd] of L.dormers ?? []) { const zz = sd > 0 ? M.z1 - 1.5 : M.z0 + 1.5; b.at(x, my + rise * (1.5 / (big / 2)) + 0.16, zz, sd > 0 ? 0 : Math.PI, () => dormer(b, { ...rs, wall: 'stucco', wallColor: 0xb9b2a4 }, 1.7, 1.25, L.pitch, 3)); }
    if (L.tower) b.at(L.tower[0], my + rise - 0.25, (M.z0 + M.z1) / 2, 0, () => { hs.top = Math.max(hs.top, my + rise + lookout(b, rs, L.tower![1], 1.5) + 0.3); });
    if (L.chimney) { const [x, z, m, c] = L.chimney; chimney(b, x, z, my + 0.1, my + rise + 0.75, m, c); hs.top = Math.max(hs.top, my + rise + 1.4); }
    const roofY = (z: number) => my + rise * (1 - Math.abs(z - (M.z0 + M.z1) / 2) / (big / 2)), pitch = Math.atan(rise / (big / 2)), mid = (M.z0 + M.z1) / 2;
    if (L.solar) for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { const z = mid + 1.7 + j * 1.8; b.tilt(-7.4 + i * 1.12, roofY(z) + 0.24, z, pitch, 0, 0, () => { b.use('metal', 0xaab0b5).box(0, 0, 0, 1.06, 0.045, 1.66); b.use('gloss', 0x0e1a30).box(0, 0.035, 0, 1.0, 0.02, 1.6); b.use('paint', 0x5f6f86); for (let k = 1; k < 4; k++) b.box(-0.5 + k * 0.25, 0.056, 0, 0.008, 0.002, 1.6); for (let k = 1; k < 6; k++) b.box(0, 0.056, -0.8 + (k * 1.6) / 6, 1, 0.002, 0.008); }); }
    for (const [x, z] of L.skylights ?? []) b.tilt(x, roofY(z) + 0.16, z, z > mid ? pitch : -pitch, 0, 0, () => { b.use('paint', 0x2a2d31).box(0, 0, 0, 1.2, 0.14, 0.9); b.use('gloss', 0x27405a).box(0, 0.12, 0, 1.06, 0.03, 0.76); });
    b.use('metal', 0x6f757a); const vz = mid - big * 0.2; for (const vx of [M.x0 + 2.6, M.x1 - 3.4]) b.cyl(vx, roofY(vz) - 0.1, vz, 0.07, 0.6, 8).cyl(vx, roofY(vz) + 0.5, vz, 0.1, 0.05, 8);
    if (h.id === 'h103' || h.id === 'h102') b.at(M.x1 - 1.6, roofY(mid - 1) + 0.1, mid - 1, 2.4, () => { b.use('metal', 0x9ba1a6).bar([0, 0, 0], [0, 0.6, 0], 0.025, 6); b.tilt(0, 0.7, 0.1, 1.0, 0, 0, () => b.use('paint', 0xc9ccce).lathe(0, 0, 0, [[0, 0], [0.16, 0.02], [0.32, 0.09], [0.33, 0.1], [0.3, 0.1], [0, 0.03]], 16)); });
    // Downspouts at the corners of the main block belong to the highest storey.
    b.use('paint', S.trim); for (const [x, z] of [[M.x0 - 0.14, M.z1 + 0.16], [M.x1 + 0.14, M.z0 - 0.16]]) { b.box(x, 0.1, z, 0.08, my - 0.2, 0.08); b.box(x, 0.02, z + Math.sign(z) * 0.12, 0.08, 0.08, 0.3); }
    // Single-storey wings: everything on the ground floor that the upper storey does not cover, or extra blocks of a bungalow.
    const wings = h.stories === 2 ? under.filter((r) => !main.some((m) => r.x0 >= m.x0 - 0.01 && r.x1 <= m.x1 + 0.01 && r.z0 >= m.z0 - 0.01 && r.z1 <= m.z1 + 0.01)) : main.slice(1);
    b.slot = h.stories === 2 ? hs.lowRoof : hs.roof;
    const ws: RoofStyle = { ...rs, wall: S.wall, wallColor: S.color, over: Math.min(L.over, 0.45), pitch: L.wing === 'hip' ? 0.42 : Math.min(L.pitch, 0.52) };
    for (const r of wings) { const open = Math.abs(r.x0 - M.x1) < 0.02 ? 'x0' : Math.abs(r.x1 - M.x0) < 0.02 ? 'x1' : Math.abs(r.z0 - M.z1) < 0.02 ? 'z0' : 'z1'; roofOver(r, STORY_H, L.wing === 'hip' ? 'gable' : L.wing, ws, L.wing === 'flat' ? undefined : open); }
  });

  // ------------------------------------------------------------ porches, steps and lanterns
  const firstFront = h.openings.find((o) => o.kind === 'door' && o.exterior && o.level === 0 && isFront(outwardYaw(h, o)));
  for (const o of h.openings) if (o.kind === 'door' && o.exterior && o.level === 0) b.at(o.x, 0, o.z, outwardYaw(h, o), () => {
    b.room = 0; const w = o.width, z = WALL_T / 2, front = isFront(outwardYaw(h, o));
    b.slot = hs.level[0]; b.use('fabric', front ? 0x5b4632 : 0x4a4d4a).box(0, 0.008, z + 0.42, w * 0.8, 0.018, 0.5, 0.006);
    b.slot = hs.lowRoof;
    if (!front) { b.use('paint', S.trim).box(0, 2.42, z + 0.42, w + 0.7, 0.07, 0.86); b.use(L.roof === 'sheet' ? 'sheet' : 'shingle', S.roof).tilt(0, 2.5, z + 0.42, 0.12, 0, 0, () => b.box(0, 0, 0, w + 0.78, 0.05, 0.94)); for (const sx of [-1, 1]) b.use('wood', S.trim).bar([sx * (w / 2 + 0.25), 2.4, z + 0.72], [sx * (w / 2 + 0.25), 1.95, z], 0.03, 5); return; }
    if (L.porch === 'portico') b.slot = hs.portico = slots.alloc();
    porch(b, L.porch, w, z, rs, S);
    if (o === firstFront) {
      b.slot = 0; const lx = -(w / 2 + 0.42); b.use('paint', L.frame === 0x24282d || h.difficulty >= 4 ? 0x23272b : 0x3a2c22).box(lx, 1.42, z + 0.02, 0.44, 0.22, 0.03, 0.01); b.use('sign', 0xf2e6c8).sign(signRow(h.number as SignText), lx, 1.53, z + 0.042, 1.5, 0.17);
    }
  });
  for (const l of h.lights) if (l.kind === 'porch' || l.kind === 'motion') {
    // Fixtures hang on the wall nearest to the light.
    const o = h.openings.filter((p) => p.exterior && p.level === 0 && p.kind !== 'gate').sort((p, r) => Math.hypot(p.x - l.x, p.z - l.z) - Math.hypot(r.x - l.x, r.z - l.z))[0], slot = slots.alloc(), on = hs.walls.findIndex(({ wall: p }) => p.level === 0 && p.kind === 'exterior' && Math.abs((p.axis === 'x' ? o.z : o.x) - p.c) < 0.1 && (p.axis === 'x' ? o.x : o.z) > p.a0 && (p.axis === 'x' ? o.x : o.z) < p.a1); built.lamps.push({ light: l, slot }); if (on >= 0) hs.followers.push({ slot, wall: on, level: 0 });
    const yaw = outwardYaw(h, o), nx = Math.sin(yaw), nz = Math.cos(yaw), d = (l.x - o.x) * nx + (l.z - o.z) * nz, wx = l.x - nx * d, wz = l.z - nz * d; b.room = 0;
    b.slot = slot; b.at(wx, 0, wz, yaw, () => {
      if (l.kind === 'porch') { b.use('metal', 0x2a2621).box(0, 1.92, 0.115, 0.1, 0.24, 0.03, 0.01).bar([0, 2.1, 0.12], [0, 2.14, 0.24], 0.012, 6).lathe(0, 1.88, 0.24, [[0, 0], [0.06, 0.01], [0.075, 0.03]], 6).lathe(0, 2.12, 0.24, [[0.1, 0], [0.03, 0.09], [0, 0.12]], 6); b.use('lamp', 0xffc98a).cyl(0, 1.91, 0.24, 0.06, 0.2, 6, 0.075); }
      else { b.use('paint', 0xdadcdc).box(0, 2.62, 0.13, 0.16, 0.12, 0.07, 0.01); for (const sx of [-1, 1]) b.tilt(sx * 0.13, 2.72, 0.22, 0.7, sx * 0.3, 0, () => { b.use('paint', 0xdadcdc).cyl(0, -0.02, 0, 0.05, 0.12, 10, 0.075); b.use('lamp', 0xeaf2ff).cyl(0, 0.1, 0, 0.068, 0.012, 10); }); b.use('gloss', 0x22262b).ball(0, 2.58, 0.17, 0.035, 0.03, 0.03, 8); }
    });
  }

  // ------------------------------------------------------------ climbs, fences, breaker boxes, keypad
  for (const c of h.climbs) {
    const dx = c.top.x - c.bottom.x, dz = c.top.z - c.bottom.z, l = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz), px = c.bottom.x + (dx / l) * 0.62, pz = c.bottom.z + (dz / l) * 0.62; b.room = 0; b.slot = 0;
    b.at(px, 0, pz, yaw, () => { b.use('wood', 0x8a7458); for (let i = 0; i <= 5; i++) b.box(-0.6 + i * 0.24, 0, 0, 0.035, 3.05, 0.03); for (let i = 0; i <= 12; i++) b.box(0, 0.12 + i * 0.24, -0.03, 1.28, 0.03, 0.03); for (const sx of [-1, 1]) b.box(sx * 0.64, 0, 0, 0.07, 3.12, 0.07); });
    for (let i = 0; i < 46; i++) { const t = rand(), a = (rand() - 0.5) * 1.3 * (1 - t * 0.3), p = b.at(px, 0, pz, yaw, () => { const v = b.toWorld(a, 0.15 + t * 2.8, -0.08 - rand() * 0.1); built.mounts.climbLeaves.push({ x: v.x, y: v.y, z: v.z, s: 0.24 + rand() * 0.2, slot: 0 }); }); void p; }
  }
  b.slot = 0; b.room = 0;
  h.fences.forEach((f, i) => { b.vary(i); fence(b, f, S.wall === 'stucco' ? ['stucco', 0xb9ae99] : ['stone', S.color]); }); b.vary(0);
  for (const def of h.breakers) {
    const w = b.at(def.x, 0, def.z, def.yaw, () => 0), p = (() => { let v: V3 = [0, 0, 0]; b.at(def.x, 0, def.z, def.yaw, () => { const t = b.toWorld(-0.24, 0, 0.14); v = [t.x, 0, t.z]; }); return v; })(); void w;
    const door = slots.alloc(p, 0), ok = slots.alloc(), bad = slots.alloc(); built.breakers.push({ def, door, ok, bad });
    b.at(def.x, 0, def.z, def.yaw, () => {
      b.slot = 0; b.use('metal', 0x7d868c).box(0, 1.0, 0.02, 0.5, 0.8, 0.2, 0.015); b.use('paint', 0x23272a).box(0, 1.05, 0.115, 0.42, 0.7, 0.012); b.use('metal', 0x8f979c).bar([-0.12, 0, 0], [-0.12, 1.0, 0], 0.03, 8).bar([0.12, 1.8, 0], [0.12, 2.7, 0], 0.03, 8);
      b.use('paint', 0x4a5054); for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) b.box(sx * 0.08, 1.12 + i * 0.09, 0.128, 0.11, 0.05, 0.02); b.use('paint', 0xc0392b).box(0, 1.67, 0.13, 0.1, 0.05, 0.03);
      b.slot = door; b.use('metal', 0x8b949a).box(0, 1.0, 0.14, 0.5, 0.8, 0.025, 0.008); b.use('paint', 0xd8b12e).box(0, 1.42, 0.155, 0.3, 0.2, 0.006); b.use('sign', 0x111111).sign(signRow('DANGER  HIGH VOLTAGE'), 0, 1.52, 0.162, 0.29, 0.05); b.use('paint', 0x16181a).poly([[-0.05, 1.43, 0.162], [0.05, 1.43, 0.162], [0, 1.5, 0.162]]); b.use('chrome', 0xb9bdbf).box(0.19, 1.3, 0.165, 0.025, 0.1, 0.02, 0.006);
      b.slot = ok; b.use('led', 0x35ff6a).box(0.16, 1.72, 0.157, 0.03, 0.03, 0.012); b.slot = bad; b.use('led', 0xff3020).box(0.2, 1.72, 0.157, 0.03, 0.03, 0.012);
    });
  }
  if (h.alarm) {
    const a = h.alarm, wi = hs.walls.reduce((best, w, i) => { const d = (k: number) => { const q2 = hs.walls[k].wall; return q2.level === a.level && q2.kind !== 'rail' ? Math.abs((q2.axis === 'x' ? a.z : a.x) - q2.c) + (((q2.axis === 'x' ? a.x : a.z) < q2.a0 - 0.1 || (q2.axis === 'x' ? a.x : a.z) > q2.a1 + 0.1) ? 9 : 0) : 99; }; return d(i) < d(best) ? i : best; }, 0);
    const armed = follow(wi, a.level), clear = follow(wi, a.level), screen = follow(wi, a.level), body = follow(wi, a.level); built.alarm = { def: a, armed, clear, screen };
    const r = h.rooms.find((q2) => q2.level === a.level && a.x > q2.x0 && a.x < q2.x1 && a.z > q2.z0 && a.z < q2.z1); b.room = rooms.of(r?.id);
    b.at(a.x, a.level * STORY_H, a.z, a.yaw, () => { b.slot = body; keypad(b, 0, 1.38, -0.035, 1.5); b.slot = screen; b.use('led', 0x4fb6e8).box(0, 1.475, 0.0, 0.15, 0.06, 0.006); b.slot = armed; b.use('led', 0xff2a1c).box(0.06, 1.55, 0.0, 0.022, 0.022, 0.012); b.slot = clear; b.use('led', 0x3dff70).box(-0.06, 1.55, 0.0, 0.022, 0.022, 0.012); });
  }

  // ------------------------------------------------------------ ground surfaces of the lot
  b.slot = 0; b.room = 0;
  for (const p of h.surfaces) {
    let r: Rect = p; const [m, c] = p.surface === 'concrete' ? (['slab', 0xa9a69c] as [MatId, number]) : p.surface === 'tile' ? (['tile', p.use === 'patio' ? 0xb9ab95 : 0xc2b8a4] as [MatId, number]) : FLOOR[p.surface];
    if (p.use === 'driveway' || p.use === 'path') { if (h.quarter === 0 && Math.abs(p.z1 - h.lot.z1) < 0.1) r = { ...p, z1: -3.95 }; else if (h.quarter === 2 && Math.abs(p.z0 - h.lot.z0) < 0.1) r = { ...p, z0: 3.95 }; }
    const y = p.use === 'planting' ? 0.004 : p.use === 'driveway' ? 0.002 : 0; b.use(m, c).quad([r.x0, y, r.z1], [r.x1, y, r.z1], [r.x1, y, r.z0], [r.x0, y, r.z0]);
    if (p.use === 'planting') {
      b.use('stone', 0x9d9689); const w = r.x1 - r.x0, d = r.z1 - r.z0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, n = (v: number) => Math.max(1, Math.round(v / 0.34));
      for (let i = 0; i < n(w); i++) for (const z of [r.z0, r.z1]) if (Math.abs(z - h.footprint.z0) > 0.05 && Math.abs(z - h.footprint.z1) > 0.05) b.at(r.x0 + ((i + 0.5) * w) / n(w), 0, z, hash2(i, z * 10) * 0.3, () => b.box(0, 0, 0, w / n(w) - 0.03, 0.09 + hash2(i, 4) * 0.04, 0.14, 0.02));
      for (let i = 0; i < n(d); i++) for (const x of [r.x0, r.x1]) if (Math.abs(x - h.footprint.x0) > 0.05 && Math.abs(x - h.footprint.x1) > 0.05) b.at(x, 0, r.z0 + ((i + 0.5) * d) / n(d), hash2(i, x * 10) * 0.3, () => b.box(0, 0, 0, 0.14, 0.09 + hash2(i, 5) * 0.04, d / n(d) - 0.03, 0.02));
      for (let i = 0; i < w * d * 3.2; i++) built.mounts.flowers.push({ x: cx + (rand() - 0.5) * (w - 0.5), z: cz + (rand() - 0.5) * (d - 0.4), c: Math.floor(rand() * 5) });
    }
  }
  // Soft darkening where walls meet the ground.
  b.use('decal-shadow', 0xffffff); const f = h.footprint; for (const [x, z, w, d] of [[(f.x0 + f.x1) / 2, f.z1, f.x1 - f.x0 + 1.4, 1.6], [(f.x0 + f.x1) / 2, f.z0, f.x1 - f.x0 + 1.4, 1.6], [f.x0, (f.z0 + f.z1) / 2, 1.6, f.z1 - f.z0 + 1.4], [f.x1, (f.z0 + f.z1) / 2, 1.6, f.z1 - f.z0 + 1.4]]) b.soft('box', x, 0.012, z, w, d);
  // Light falling out of lit windows onto the ground.
  for (const o of h.openings) if (o.exterior && o.level === 0 && (o.kind === 'window' || o.kind === 'glassdoor')) { const yaw = outwardYaw(h, o), w = h.walls.find((p) => p.openings.includes(o))!, inn = [w.roomNeg, w.roomPos].find((r) => r && roomById.get(r)!.kind !== 'balcony'); b.room = rooms.of(inn); b.use('decal-light', 0x4a4038); b.at(o.x, 0.016, o.z, yaw, () => b.soft('spill', 0, 0, 1.55, o.width * 1.9, 2.9)); }
  b.room = 0;
  slots.setClip(hs.roof, NO_CLIP);
  return built;
}

/** Wall-mounted keypad with a screen and twelve keys, facing local +z. */
function keypad(b: Builder, x: number, y: number, z: number, k = 1) {
  b.use('paint', 0xd9dcdd).box(x, y - 0.05 * k, z, 0.14 * k, 0.2 * k, 0.03, 0.008); b.use('gloss', 0x10161c).box(x, y + 0.08 * k, z + 0.014, 0.11 * k, 0.045 * k, 0.006);
  b.use('paint', 0x5c6468); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.box(x + (j - 1) * 0.034 * k, y - 0.035 * k + i * 0.027 * k, z + 0.016, 0.026 * k, 0.019 * k, 0.008);
}

function rail(b: Builder, h: House, w: WallPiece, y: number) {
  const n = Math.max(2, Math.round((w.a1 - w.a0) / 0.13)), P = (a: number): V3 => (w.axis === 'x' ? [a, y, w.c] : [w.c, y, a]), at = (a: number, dy: number): V3 => { const p = P(a); return [p[0], y + dy, p[2]]; };
  if (h.id === 'h106') { b.use('stone', 0xd9d2c2); const m = Math.round((w.a1 - w.a0) / 0.24); for (let i = 0; i <= m; i++) { const p = P(w.a0 + ((w.a1 - w.a0) * i) / m); b.lathe(p[0], y + 0.1, p[2], [[0.05, 0], [0.035, 0.08], [0.075, 0.28], [0.03, 0.6], [0.055, 0.75]], 8); } const c = P((w.a0 + w.a1) / 2), l = w.a1 - w.a0 + 0.2; for (const [dy, hh, t] of [[0, 0.1, 0.18], [0.85, 0.12, 0.22]]) b.box(c[0], y + dy, c[2], w.axis === 'x' ? l : t, hh, w.axis === 'x' ? t : l, 0.01); return; }
  b.use('metal', h.id === 'h105' ? 0x24282c : 0x2f2a26); for (let i = 0; i <= n; i++) b.bar(at(w.a0 + ((w.a1 - w.a0) * i) / n, 0.05), at(w.a0 + ((w.a1 - w.a0) * i) / n, 0.95), 0.012, 5);
  b.bar(at(w.a0, 0.1), at(w.a1, 0.1), 0.018, 6); b.use('wood', h.id === 'h105' ? 0x3a3f44 : 0x5d3a22); const c = P((w.a0 + w.a1) / 2), l = w.a1 - w.a0 + 0.08; b.box(c[0], y + 0.95, c[2], w.axis === 'x' ? l : 0.09, 0.055, w.axis === 'x' ? 0.09 : l, 0.012);
}

function porch(b: Builder, kind: Look['porch'], w: number, z: number, rs: RoofStyle, S: House['style']) {
  const post = (x: number, pz: number, hgt: number, t: number, turned = false) => { if (turned) b.lathe(x, 0, pz, [[t * 0.9, 0], [t * 0.9, 0.5], [t * 0.5, 0.56], [t * 0.62, 1.2], [t * 0.5, hgt - 0.4], [t * 0.9, hgt - 0.34], [t * 0.9, hgt]], 12); else b.box(x, 0, pz, t, hgt, t, 0.01); };
  if (kind === 'cottage') {
    const W = w + 2.4, D = 1.9, px = W / 2 - 0.15; b.use('paint', S.trim); for (const sx of [-1, 1]) { post(sx * px, z + D - 0.15, 2.35, 0.13, true); post(sx * px, z + 0.08, 2.35, 0.1); }
    b.box(0, 2.35, z + D - 0.15, W, 0.2, 0.14).box(-px, 2.35, z + D / 2, 0.12, 0.2, D - 0.1).box(px, 2.35, z + D / 2, 0.12, 0.2, D - 0.1);
    for (const sx of [-1, 1]) { b.bar([sx * px, 0.82, z + 0.1], [sx * px, 0.82, z + D - 0.15], 0.03, 6); for (let i = 1; i < 11; i++) b.bar([sx * px, 0.1, z + 0.1 + (i * (D - 0.25)) / 11], [sx * px, 0.82, z + 0.1 + (i * (D - 0.25)) / 11], 0.016, 5); b.tilt(sx * (px - 0.18), 2.3, z + D - 0.15, 0, 0, sx * 0.8, () => b.box(0, -0.15, 0, 0.05, 0.4, 0.05)); }
    b.at(0, 2.55, z + D, 0, () => crossGable(b, { ...rs, pitch: 0.5, over: 0.3 }, W, D + 0.15, 9));
  } else if (kind === 'hood') {
    const W = w + 0.9, D = 1.15; b.use('wood', S.trim); for (const sx of [-1, 1]) { b.box((sx * W) / 2.2, 1.7, z + 0.05, 0.1, 0.85, 0.1); b.box((sx * W) / 2.2, 2.45, z + D / 2, 0.1, 0.1, D); b.bar([(sx * W) / 2.2, 1.78, z + 0.06], [(sx * W) / 2.2, 2.45, z + D - 0.15], 0.045, 6); }
    b.at(0, 2.55, z + D, 0, () => crossGable(b, { ...rs, pitch: 0.62, over: 0.22 }, W, D + 0.1, 9));
  } else if (kind === 'slab') {
    b.use('metal', 0x2a2e33).box(0.3, 2.5, z + 0.95, w + 2.4, 0.16, 1.9, 0.01); b.use('wood', 0x9a6a42).box(0.3, 2.47, z + 0.95, w + 2.3, 0.03, 1.8); for (const x of [-0.9, 1.6]) b.use('metal', 0x2a2e33).box(x + (x > 0 ? 0.35 : -0.05), 0, z + 1.75, 0.07, 2.5, 0.07);
    b.use('wood', 0x9a6a42); for (let i = 0; i < 9; i++) b.box(w / 2 + 0.35 + i * 0.13, 0, z + 1.72, 0.05, 2.48, 0.05);
  } else if (kind === 'timber') {
    const W = w + 1.7, D = 1.7, px = W / 2 - 0.12; b.use('stone', S.color); for (const sx of [-1, 1]) b.box(sx * px, 0, z + D - 0.2, 0.42, 0.95, 0.42); b.use('wood', 0x46321f); for (const sx of [-1, 1]) { b.box(sx * px, 0.95, z + D - 0.2, 0.2, 1.5, 0.2, 0.015); b.box(sx * px, 2.42, z + D / 2, 0.18, 0.18, D); b.bar([sx * px, 1.95, z + D - 0.2], [sx * (px - 0.5), 2.45, z + D - 0.2], 0.06, 6); }
    b.box(0, 2.42, z + D - 0.2, W, 0.2, 0.2, 0.015); b.at(0, 2.62, z + D, 0, () => crossGable(b, { ...rs, wall: 'wood', wallColor: 0x5d432b, pitch: 0.75, over: 0.3 }, W, D + 0.15, 9));
  } else if (kind === 'arcade') {
    const W = 5.2, D = 2.1; b.use('stucco', S.color); for (const x of [-W / 2, -1.25, 1.25, W / 2]) { b.lathe(x, 0, z + D, [[0, 0], [0.24, 0], [0.24, 0.14], [0.17, 0.2], [0.15, 1.9], [0.22, 2.02], [0.24, 2.15], [0, 2.15]], 14); }
    const arch = (x0: number, x1: number) => { const n = 12, r = (x1 - x0) / 2 - 0.12, cx = (x0 + x1) / 2, rh = Math.min(r, 0.62); for (let i = 0; i < n; i++) { const a = Math.PI - (i / n) * Math.PI, c = Math.PI - ((i + 1) / n) * Math.PI, xa = cx + Math.cos(a) * r, xc = cx + Math.cos(c) * r, ya = 2.15 + Math.sin(a) * rh, yc = 2.15 + Math.sin(c) * rh; for (const s of [1, -1]) { const zz = z + D + s * 0.17; if (s > 0) b.quad([xa, ya, zz], [xc, yc, zz], [xc, 2.95, zz], [xa, 2.95, zz]); else b.quad([xc, yc, zz], [xa, ya, zz], [xa, 2.95, zz], [xc, 2.95, zz]); } b.quad([xa, ya, z + D - 0.17], [xc, yc, z + D - 0.17], [xc, yc, z + D + 0.17], [xa, ya, z + D + 0.17]); } for (const x of [x0 + 0.06, x1 - 0.06]) b.box(x, 2.15, z + D, 0.12, 0.8, 0.34); };
    arch(-W / 2, -1.25); arch(-1.25, 1.25); arch(1.25, W / 2); b.use('concrete', 0xb5aa95).box(0, 2.95, z + D / 2, W + 0.6, 0.14, D + 0.6); b.use('barreltile', S.roof).tilt(0, 3.07, z + D / 2, 0.14, 0, 0, () => b.box(0, 0, 0, W + 0.7, 0.08, D + 0.75));
  } else {
    const W = 6.4, D = 2.6; b.use('stone', S.trim); for (const x of [-W / 2, -1.35, 1.35, W / 2]) b.lathe(x, 0, z + D, [[0, 0], [0.36, 0], [0.36, 0.16], [0.29, 0.22], [0.3, 0.3], [0.25, 0.36], [0.22, 5.2], [0.3, 5.3], [0.27, 5.36], [0.38, 5.5], [0.38, 5.6], [0, 5.6]], 20);
    b.use('concrete', S.trim).box(0, 5.6, z + D / 2, W + 1, 0.4, D + 0.7, 0.02).box(0, 6.0, z + D / 2, W + 1.2, 0.1, D + 0.9, 0.02); b.at(0, 6.1, z + D + 0.3, 0, () => crossGable(b, { ...rs, wall: 'stucco', wallColor: S.trim, pitch: 0.42, over: 0.35 }, W + 0.9, D + 3.4, 9));
    b.use('metal', 0x2a2621).bar([0, 5.6, z + D / 2], [0, 4.4, z + D / 2], 0.015, 6).lathe(0, 3.8, z + D / 2, [[0, 0], [0.2, 0.05], [0.26, 0.55], [0.1, 0.66], [0, 0.68]], 6);
  }
}

function fence(b: Builder, f: FencePiece, wall: [MatId, number]) {
  const len = f.a1 - f.a0, mid = (f.a0 + f.a1) / 2, yaw = f.axis === 'x' ? 0 : Math.PI / 2; if (len < 0.05) return;
  // Local x runs along the fence.
  b.at(f.axis === 'x' ? mid : f.c, 0, f.axis === 'x' ? f.c : mid, yaw, () => {
    const bays = Math.max(1, Math.round(len / 2.4)), bw = len / bays;
    if (f.kind === 'wood') {
      b.use('boards', 0x94765a).box(0, 0.05, 0.012, len, f.h - 0.12, 0.028); b.use('wood', 0x7f6449); for (const y of [0.35, f.h - 0.5]) b.box(0, y, -0.03, len, 0.09, 0.05); b.box(0, f.h - 0.08, 0, len, 0.035, 0.14);
      for (let i = 0; i <= bays; i++) b.box(-len / 2 + i * bw, 0, -0.03, 0.11, f.h + 0.04, 0.11).cyl(-len / 2 + i * bw, f.h + 0.04, -0.03, 0.085, 0.06, 4, 0.01);
    } else if (f.kind === 'iron') {
      b.use(...wall).box(0, 0, 0, len, 0.42, 0.26); b.use('concrete', 0xb5ad9d).box(0, 0.42, 0, len, 0.07, 0.34, 0.015);
      b.use('metal', 0x24282c); const n = Math.round(len / 0.14); for (let i = 0; i < n; i++) { const x = -len / 2 + ((i + 0.5) * len) / n; b.bar([x, 0.48, 0], [x, f.h - 0.08, 0], 0.011, 4); b.cyl(x, f.h - 0.1, 0, 0.022, 0.11, 4, 0.002); } for (const y of [0.62, f.h - 0.22]) b.box(0, y, 0, len, 0.035, 0.035);
      const pn = Math.max(1, Math.round(len / 5)); for (let i = 1; i < pn; i++) { const x = -len / 2 + (i * len) / pn; b.use(...wall).box(x, 0, 0, 0.42, f.h + 0.05, 0.42); b.use('concrete', 0xc4bcac).box(x, f.h + 0.05, 0, 0.54, 0.1, 0.54, 0.02); }
    } else if (f.kind === 'stone') {
      b.use(...wall).box(0, 0, 0, len, f.h - 0.06, 0.22); b.use('concrete', 0xb5ad9d).box(0, f.h - 0.06, 0, len, 0.09, 0.34, 0.02);
      const pn = Math.max(1, Math.round(len / 5.5)); for (let i = 0; i <= pn; i++) { const x = -len / 2 + (i * len) / pn; b.use(...wall).box(x, 0, 0, 0.44, f.h + 0.08, 0.44); b.use('concrete', 0xc4bcac).box(x, f.h + 0.08, 0, 0.56, 0.1, 0.56, 0.02); }
    }
    b.use('decal-shadow', 0xffffff).soft('box', 0, 0.012, 0, len + 0.3, 0.9);
  });
}
