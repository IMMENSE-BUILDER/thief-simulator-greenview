import { STORY_H, type House, type HouseId, type Level, type Rect, type Room, type WallPiece } from '../core/types';
import { NO_CLIP, type Slots } from './slots';

/** Height left standing of a wall that would hide the room behind it. */
export const LOW_WALL = 0.95;
const FULL = STORY_H - 0.02;
/** Slope of a view ray above the ground: tan(35.264 deg). */
export const VIEW_TAN = Math.SQRT1_2;

export interface HouseSlots {
  house: House;
  /** Topmost point of the roof. */
  top: number;
  /** Roof over the highest storey, roofs of single-storey wings and porches, and contents per storey. */
  roof: number; lowRoof: number; /** Entrance roof on columns that reaches the upper storey. */ portico?: number; level: [number, number];
  /** Things hanging from the ceiling of each storey; they go when that ceiling is cut away. */ hung?: [number, number];
  walls: { wall: WallPiece; slot: number }[];
  /** Things fixed to a wall: they follow its clip. `max` caps the clip, for doors that rise behind the wall. */
  followers: { slot: number; wall: number; level: Level; max?: number }[];
}

/** Direction a wall faces to the outside, or away from the given room for interior walls; 0 when it bounds neither. */
export function facing(w: WallPiece, rooms: ReadonlyMap<string, Room>, from: string | null): -1 | 0 | 1 {
  if (w.kind === 'exterior') { const n = w.roomNeg ? rooms.get(w.roomNeg) : null; return n && n.kind !== 'balcony' ? 1 : -1; }
  if (from && w.roomNeg === from) return 1;
  if (from && w.roomPos === from) return -1;
  return 0;
}
/** Whether a wall on the active storey is lowered for a camera in horizontal direction (cx, cz) from the player. */
export function wallIsLow(w: WallPiece, rooms: ReadonlyMap<string, Room>, room: string | null, cx: number, cz: number): boolean {
  if (w.kind === 'rail') return false;
  const f = facing(w, rooms, room);
  return f === 0 || f * (w.axis === 'x' ? cz : cx) > 0.02;
}

/** Split a union of axis-aligned rectangles into few large ones, biggest first. */
export function largestRects(rects: Rect[]): Rect[] {
  const xs = [...new Set(rects.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b), zs = [...new Set(rects.flatMap((r) => [r.z0, r.z1]))].sort((a, b) => a - b);
  const nx = xs.length - 1, nz = zs.length - 1, full = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2; if (rects.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)) full[j * nx + i] = 1; }
  const out: Rect[] = [];
  for (;;) {
    let best: [number, number, number, number] | null = null, area = 1e-6;
    for (let j0 = 0; j0 < nz; j0++) for (let i0 = 0; i0 < nx; i0++) {
      let lim = nx;
      for (let j1 = j0; j1 < nz && lim > i0; j1++) {
        let i = i0; while (i < lim && full[j1 * nx + i]) i++;
        lim = i;
        if (lim > i0) { const a = (xs[lim] - xs[i0]) * (zs[j1 + 1] - zs[j0]); if (a > area + 1e-6) { area = a; best = [i0, j0, lim, j1 + 1]; } }
      }
    }
    if (!best) return out;
    const [i0, j0, i1, j1] = best;
    out.push({ x0: xs[i0], z0: zs[j0], x1: xs[i1], z1: zs[j1] });
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) full[j * nx + i] = 0;
  }
}
/** A rectangle with a hole cut out of it. */
export function minusRect(r: Rect, h: Rect): Rect[] {
  const x0 = Math.max(r.x0, h.x0), x1 = Math.min(r.x1, h.x1), z0 = Math.max(r.z0, h.z0), z1 = Math.min(r.z1, h.z1);
  if (x0 >= x1 || z0 >= z1) return [r];
  return [{ ...r, z1: z0 }, { ...r, z0: z1 }, { x0: r.x0, x1: x0, z0, z1 }, { x0: x1, x1: r.x1, z0, z1 }].filter((q) => q.x1 - q.x0 > 1e-4 && q.z1 - q.z0 > 1e-4);
}

/** Exponential approach with a minimum speed so it always finishes. */
export function approach(v: number, target: number, rate: number, min: number, dt: number): number {
  const d = target - v, s = Math.max(Math.abs(d) * (1 - Math.exp(-dt * rate)), min * dt);
  return Math.abs(d) <= s ? target : v + Math.sign(d) * s;
}

/** How far the view ray from a point toward the camera stays below the roof line of a building outside `skip`. */
export function houseHides(h: House, top: number, x: number, y: number, z: number, cx: number, cz: number): boolean {
  const f = h.footprint, wall = h.stories * STORY_H;
  for (let s = 0.4; s < 16; s += 0.5) {
    const px = x + cx * s, pz = z + cz * s, ry = y + s * VIEW_TAN;
    if (px < f.x0 - 0.5 || px > f.x1 + 0.5 || pz < f.z0 - 0.5 || pz > f.z1 + 0.5) continue;
    const edge = Math.min(px - f.x0, f.x1 - px, pz - f.z0, f.z1 - pz) + 0.5;
    if (ry < Math.min(top, wall + edge * 0.5)) return true;
  }
  return false;
}

/** Eases every wall, roof and storey of the houses towards what the camera needs to see. */
export class Cutaway {
  readonly cut: { houseId: HouseId | null; level: Level } = { houseId: null, level: 0 };
  private slice = new Map<HouseId, number>();
  private wallY = new Map<HouseId, Float32Array>();
  private porticoY = new Map<HouseId, number>();
  private room: string | null = null;
  private pending: string | null = null;
  private pendingFor = 0;

  constructor(private slots: Slots, readonly houses: HouseSlots[], private rooms: ReadonlyMap<string, Room>) {
    for (const h of houses) { this.slice.set(h.house.id, h.top + 0.3); this.wallY.set(h.house.id, Float32Array.from(h.walls, (w) => w.wall.level * STORY_H + FULL)); }
  }
  /** Height above which this house is currently open. */
  sliceOf(id: HouseId): number { return this.slice.get(id)!; }
  wallClip(id: HouseId, i: number): number { return this.wallY.get(id)![i]; }

  update(dt: number, house: HouseId | null, level: Level, room: string | null, cx: number, cz: number) {
    this.cut.houseId = house; this.cut.level = level;
    // Standing on a threshold must not make walls flicker between two rooms.
    if (room !== this.pending) { this.pending = room; this.pendingFor = 0; }
    this.pendingFor += dt;
    if (this.pendingFor > 0.12 || this.room === null) this.room = room;
    for (const h of this.houses) {
      const id = h.house.id, active = id === house, closed = h.top + 0.3, target = active ? (level + 1) * STORY_H - 0.3 : closed;
      const old = this.slice.get(id)!, s = approach(old, target, 7, 5, dt), wy = this.wallY.get(id)!;
      this.slice.set(id, s);
      const done = s <= target && active;
      this.slots.setClip(h.roof, s >= closed ? NO_CLIP : s); this.slots.setAlpha(h.roof, done ? 0 : 1);
      const low = active && level === 0;
      this.slots.setClip(h.lowRoof, low && s < closed ? s : NO_CLIP);
      if (!low && active) this.slots.setAlpha(h.lowRoof, approach(this.slots.alpha(h.lowRoof), 1, 6, 1, dt)); else this.slots.setAlpha(h.lowRoof, low && done ? 0 : 1);
      if (h.portico !== undefined) { const p = this.porticoY.get(id) ?? closed, q = approach(p, active ? (level === 1 ? STORY_H : LOW_WALL) : closed, 7, 5, dt); this.porticoY.set(id, q); this.slots.setClip(h.portico, q >= closed ? NO_CLIP : q); }
      this.slots.setClip(h.level[1], s >= closed ? NO_CLIP : low || s < 5 ? s : NO_CLIP); this.slots.setAlpha(h.level[1], low && done ? 0 : 1);
      h.hung?.forEach((slot, l) => { const gap = s - ((l + 1) * STORY_H - 0.3); this.slots.setClip(slot, gap >= 1 ? NO_CLIP : l * STORY_H + 1.9 + 0.85 * gap); });
      h.walls.forEach((w, i) => {
        const base = w.wall.level * STORY_H, t = base + (active && w.wall.level === level && wallIsLow(w.wall, this.rooms, this.room, cx, cz) ? LOW_WALL : FULL);
        wy[i] = approach(wy[i], t, 9, 1.5, dt);
        const above = w.wall.level === 1 && s < base + FULL && s < closed;
        this.slots.setClip(w.slot, above ? Math.min(s, wy[i]) : wy[i] >= base + FULL ? base + STORY_H + 0.001 : wy[i]);
        this.slots.setAlpha(w.slot, above && low && done ? 0 : 1);
      });
      for (const f of h.followers) { const w = h.walls[f.wall].slot, c = this.slots.clip(w); this.slots.setClip(f.slot, f.max !== undefined ? Math.min(c, f.max) : c); }
    }
  }
  /** Visibility of a dynamic object standing at height y in a house. */
  shows(houseId: HouseId | null, level: Level, y: number, wall: number): boolean {
    if (!houseId || houseId !== this.cut.houseId) return !houseId || level === 0 || y < this.slice.get(houseId)!;
    if (level > this.cut.level) return y < this.slice.get(houseId)!;
    if (wall >= 0 && level === this.cut.level) return y < this.wallY.get(houseId)![wall];
    return true;
  }
}
