import { HEAD_Y, SILL_Y, STORY_H, WALL_T, type Furniture, type House, type HouseId, type Level, type Opening, type Rect, type Room, type Stair, type Surface } from './types';
import { STREET } from '../data/compile';

export interface Box extends Rect {
  level: Level;
  /** Vertical extent above the floor. */
  y0: number; y1: number;
  move: boolean; sight: boolean;
  /** Present for door leaves; the box only counts while the opening is closed. */
  opening?: Opening;
  /** Full-height building wall; muffles sound. */
  wall?: boolean;
  stamp: number;
}
export interface PathPoint { x: number; z: number; level: Level }
export interface Path { points: PathPoint[]; doors: Opening[]; length: number }

/** Treads in every staircase. */
export const STEPS = 16;
const CELL = 0.4, HASH = 2, NPC_R = 0.24;
const inRect = (r: Rect, x: number, z: number, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;

/** Collision, visibility, sound and navigation over the compiled houses. Contains no rendering. */
export class WorldModel {
  readonly boxes: Box[] = [];
  readonly rooms = new Map<string, Room>();
  readonly openings: Opening[];
  readonly furniture = new Map<string, Furniture>();
  readonly stairs: Stair[];
  readonly bounds = STREET.bounds;
  private hash = new Map<number, Box[]>();
  private stampNo = 0;

  private readonly nx = Math.ceil((STREET.bounds.x1 - STREET.bounds.x0) / CELL);
  private readonly nz = Math.ceil((STREET.bounds.z1 - STREET.bounds.z0) / CELL);
  private readonly nn = this.nx * this.nz;
  private blocked = new Uint8Array(this.nn * 2);
  private doorCell = new Int16Array(this.nn * 2).fill(-1);
  private links = new Map<number, number>();

  constructor(readonly houses: House[]) {
    this.openings = houses.flatMap((h) => h.openings);
    this.stairs = houses.flatMap((h) => h.stairs);
    for (const h of houses) this.buildHouse(h);
    this.buildNav();
  }

  // ------------------------------------------------------------ build

  addBox(b: Omit<Box, 'stamp'>): Box {
    const box: Box = { ...b, stamp: 0 };
    this.boxes.push(box);
    for (let i = Math.floor(box.x0 / HASH); i <= Math.floor(box.x1 / HASH); i++) for (let j = Math.floor(box.z0 / HASH); j <= Math.floor(box.z1 / HASH); j++) {
      const k = this.key(i, j, box.level), list = this.hash.get(k);
      if (list) list.push(box); else this.hash.set(k, [box]);
    }
    return box;
  }
  private key(i: number, j: number, level: Level) { return ((i + 512) * 1024 + (j + 512)) * 2 + level; }

  private buildHouse(h: House) {
    const strip = (axis: 'x' | 'z', c: number, a0: number, a1: number, t: number): Rect => (axis === 'x' ? { x0: a0, x1: a1, z0: c - t / 2, z1: c + t / 2 } : { x0: c - t / 2, x1: c + t / 2, z0: a0, z1: a1 });
    for (const r of h.rooms) this.rooms.set(r.id, r);
    for (const w of h.walls) {
      if (w.kind === 'rail') { this.addBox({ ...strip(w.axis, w.c, w.a0, w.a1, 0.12), level: w.level, y0: 0, y1: 1, move: true, sight: false }); continue; }
      let at = w.a0 - WALL_T / 2;
      const solid = (a: number, b: number) => { if (b > a) this.addBox({ ...strip(w.axis, w.c, a, b, WALL_T), level: w.level, y0: 0, y1: STORY_H, move: true, sight: true, wall: true }); };
      for (const o of w.openings) {
        const c = w.axis === 'x' ? o.x : o.z, a = c - o.width / 2, b = c + o.width / 2, r = strip(w.axis, w.c, a, b, WALL_T);
        solid(at, a);
        at = b;
        if (o.kind === 'window') {
          this.addBox({ ...r, level: w.level, y0: 0, y1: SILL_Y, move: true, sight: true });
          this.addBox({ ...r, level: w.level, y0: HEAD_Y, y1: STORY_H, move: false, sight: true });
        } else {
          if (o.kind !== 'garage') this.addBox({ ...r, level: w.level, y0: HEAD_Y + 0.05, y1: STORY_H, move: false, sight: true });
          if (o.kind !== 'arch') this.addBox({ ...r, level: w.level, y0: 0, y1: o.kind === 'garage' ? STORY_H : HEAD_Y + 0.05, move: true, sight: o.kind !== 'glassdoor', opening: o });
        }
      }
      solid(at, w.a1 + WALL_T / 2);
    }
    for (const f of h.fences) this.addBox({ ...strip(f.axis, f.c, f.a0, f.a1, f.kind === 'hedge' ? 0.8 : 0.16), level: 0, y0: 0, y1: f.h, move: true, sight: f.kind !== 'iron' });
    for (const o of h.openings) if (o.kind === 'gate') {
      const iron = h.fences.some((f) => f.kind === 'iron' && f.axis === o.axis && Math.abs(f.c - (o.axis === 'x' ? o.z : o.x)) < 0.01);
      this.addBox({ ...strip(o.axis, o.axis === 'x' ? o.z : o.x, (o.axis === 'x' ? o.x : o.z) - o.width / 2, (o.axis === 'x' ? o.x : o.z) + o.width / 2, 0.12), level: 0, y0: 0, y1: 1.8, move: true, sight: !iron, opening: o });
    }
    for (const f of h.furniture) {
      this.furniture.set(f.id, f);
      if (f.spec.solid === false) continue;
      const w = f.quarter % 2 ? f.spec.d : f.spec.w, d = f.quarter % 2 ? f.spec.w : f.spec.d;
      this.addBox({ x0: f.x - w / 2, x1: f.x + w / 2, z0: f.z - d / 2, z1: f.z + d / 2, level: f.level, y0: 0, y1: f.spec.h, move: true, sight: f.spec.h > 0.7 });
    }
    for (const s of h.stairs) {
      const alongX = s.dir[1] === 'x', up = s.dir[0] === '+';
      const side = (level: Level, h1: number, sight: boolean) => {
        if (alongX) for (const z of [s.z0, s.z1]) this.addBox({ x0: s.x0, x1: s.x1, z0: z - 0.05, z1: z + 0.05, level, y0: 0, y1: h1, move: true, sight });
        else for (const x of [s.x0, s.x1]) this.addBox({ x0: x - 0.05, x1: x + 0.05, z0: s.z0, z1: s.z1, level, y0: 0, y1: h1, move: true, sight });
      };
      const cap = (atTop: boolean, level: Level) => {
        const hi = atTop === up, out = 0.1;
        const r: Rect = alongX ? (hi ? { x0: s.x1, x1: s.x1 + out, z0: s.z0, z1: s.z1 } : { x0: s.x0 - out, x1: s.x0, z0: s.z0, z1: s.z1 }) : hi ? { x0: s.x0, x1: s.x1, z0: s.z1, z1: s.z1 + out } : { x0: s.x0, x1: s.x1, z0: s.z0 - out, z1: s.z0 };
        this.addBox({ ...r, level, y0: 0, y1: 1, move: true, sight: false });
      };
      side(0, 1.6, false); side(1, 1, false); cap(true, 0); cap(false, 1);
    }
  }

  // ------------------------------------------------------------ queries

  roomAt(x: number, z: number, level: Level): Room | null {
    for (const h of this.houses) if (inRect(h.lot, x, z)) for (const r of h.rooms) if (r.level === level && inRect(r, x, z)) return r;
    return null;
  }
  /** House whose building contains the point. */
  houseAt(x: number, z: number, level: Level): House | null { const r = this.roomAt(x, z, level); return r ? this.houses.find((h) => h.id === r.houseId)! : null; }
  /** House whose property contains the point. */
  lotAt(x: number, z: number): House | null { return this.houses.find((h) => inRect(h.lot, x, z)) ?? null; }
  onRoad(x: number, z: number, pad = 0): boolean {
    const b = STREET.bulb;
    return (x >= STREET.x0 && x <= STREET.x1 && Math.abs(z) <= STREET.halfWidth + pad) || Math.hypot(x - b.x, z - b.z) <= b.r + pad;
  }
  surfaceAt(x: number, z: number, level: Level): Surface {
    const room = this.roomAt(x, z, level);
    if (room) return room.floor;
    const lot = this.lotAt(x, z);
    if (lot) for (const s of lot.surfaces) if (inRect(s, x, z)) return s.surface;
    if (this.onRoad(x, z)) return 'asphalt';
    if (this.onRoad(x, z, STREET.verge + STREET.sidewalk) && !this.onRoad(x, z, STREET.verge)) return 'concrete';
    for (const h of this.houses) for (const s of h.surfaces) if (s.use !== 'patio' && s.use !== 'planting') {
      const q = h.quarter % 2, near = q ? z >= s.z0 && z <= s.z1 && Math.abs(x - h.lot.x1) < 4 : x >= s.x0 && x <= s.x1 && Math.abs(z) < Math.abs(h.center.z);
      if (near) return s.surface;
    }
    return 'grass';
  }
  /** 0-1 progress up a stair, or null when outside every stair. */
  stairT(x: number, z: number): { stair: Stair; t: number; length: number } | null {
    for (const s of this.stairs) if (inRect(s, x, z)) {
      const alongX = s.dir[1] === 'x', length = alongX ? s.x1 - s.x0 : s.z1 - s.z0, v = alongX ? x - s.x0 : z - s.z0;
      return { stair: s, length, t: s.dir[0] === '+' ? v / length : 1 - v / length };
    }
    return null;
  }
  /** Surface under a foot near a stair: the tread itself rather than the smooth slope bodies follow. */
  tread = (x: number, z: number, y: number): number => {
    const s = this.stairT(x, z);
    return s ? Math.min(STEPS, Math.floor(s.t * STEPS) + 1) * (STORY_H / STEPS) : y > STORY_H / 2 ? STORY_H : 0;
  };
  groundY(x: number, z: number, level: Level): number {
    if (level === 1) return STORY_H;
    const s = this.stairT(x, z);
    return s ? Math.min(1, s.t) * STORY_H : 0;
  }

  private near(x0: number, z0: number, x1: number, z1: number, level: Level, visit: (b: Box) => void) {
    const stamp = ++this.stampNo;
    for (let i = Math.floor(x0 / HASH); i <= Math.floor(x1 / HASH); i++) for (let j = Math.floor(z0 / HASH); j <= Math.floor(z1 / HASH); j++) {
      const list = this.hash.get(this.key(i, j, level));
      if (list) for (const b of list) if (b.stamp !== stamp) { b.stamp = stamp; visit(b); }
    }
  }
  private static solid(b: Box) { return !b.opening || !(b.opening.open || (b.opening.broken && b.opening.kind === 'glassdoor')); }

  /** Move a circle with sliding collision; handles stairs and level changes. */
  move(x: number, z: number, level: Level, dx: number, dz: number, radius = 0.3): PathPoint & { y: number } {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * 0.5)));
    for (let s = 0; s < steps; s++) {
      x += dx / steps; z += dz / steps;
      for (let pass = 0; pass < 2; pass++) this.near(x - radius, z - radius, x + radius, z + radius, level, (b) => {
        if (!b.move || b.y0 > 1.7 || !WorldModel.solid(b)) return;
        const px = Math.min(Math.max(x, b.x0), b.x1), pz = Math.min(Math.max(z, b.z0), b.z1), ex = x - px, ez = z - pz, d2 = ex * ex + ez * ez;
        if (d2 >= radius * radius) return;
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (radius - d) / d; x += ex * k; z += ez * k; return; }
        const l = x - b.x0, r = b.x1 - x, n = z - b.z0, f = b.z1 - z, m = Math.min(l, r, n, f);
        if (m === l) x = b.x0 - radius; else if (m === r) x = b.x1 + radius; else if (m === n) z = b.z0 - radius; else z = b.z1 + radius;
      });
      const st = this.stairT(x, z);
      if (st) { if (level === 0 && st.t > 1 - 0.36 / st.length) level = 1; else if (level === 1 && st.t < 1 - 0.5 / st.length) level = 0; }
    }
    const b = this.bounds;
    x = Math.min(b.x1 - radius, Math.max(b.x0 + radius, x)); z = Math.min(b.z1 - radius, Math.max(b.z0 + radius, z));
    return { x, z, level, y: this.groundY(x, z, level) };
  }
  /** True when a circle at the point overlaps something solid. */
  hits(x: number, z: number, level: Level, radius: number): boolean {
    let hit = false;
    this.near(x - radius, z - radius, x + radius, z + radius, level, (b) => {
      if (hit || !b.move || b.y0 > 1.7 || !WorldModel.solid(b)) return;
      const ex = x - Math.min(Math.max(x, b.x0), b.x1), ez = z - Math.min(Math.max(z, b.z0), b.z1);
      hit = ex * ex + ez * ez < radius * radius;
    });
    return hit;
  }

  // Runs hundreds of times a frame for vision cones, so it must not allocate.
  private cast(ax: number, az: number, ay: number, bx: number, bz: number, by: number, level: Level, visit: (b: Box, t: number) => boolean) {
    const dx = bx - ax, dz = bz - az, dy = by - ay, len = Math.hypot(dx, dz), stamp = ++this.stampNo, n = Math.max(1, Math.ceil(len / (HASH * 0.45)));
    const px = Math.abs(dx) < 1e-9, pz = Math.abs(dz) < 1e-9, py = Math.abs(dy) < 1e-9;
    let lastX = NaN, lastZ = NaN;
    for (let k = 0; k <= n; k++) {
      const cx = Math.floor((ax + (dx * k) / n) / HASH), cz = Math.floor((az + (dz * k) / n) / HASH);
      if (cx === lastX && cz === lastZ) continue;
      lastX = cx; lastZ = cz;
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
        const list = this.hash.get(this.key(i, j, level));
        if (!list) continue;
        for (let m = 0; m < list.length; m++) {
          const b = list[m];
          if (b.stamp === stamp) continue;
          b.stamp = stamp;
          let t0 = 0, t1 = 1;
          if (px) { if (ax < b.x0 || ax > b.x1) continue; }
          else { const p = (b.x0 - ax) / dx, q = (b.x1 - ax) / dx; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); if (t0 > t1) continue; }
          if (pz) { if (az < b.z0 || az > b.z1) continue; }
          else { const p = (b.z0 - az) / dz, q = (b.z1 - az) / dz; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); if (t0 > t1) continue; }
          if (py) { if (ay < b.y0 || ay > b.y1) continue; }
          else { const p = (b.y0 - ay) / dy, q = (b.y1 - ay) / dy; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); if (t0 > t1) continue; }
          if (visit(b, t0)) return;
        }
      }
    }
  }
  /** Line of sight between two points on one floor. Heights are above that floor (standing eye 1.6, crouched 0.7). */
  see(ax: number, az: number, ay: number, bx: number, bz: number, by: number, level: Level): boolean {
    let clear = true;
    this.cast(ax, az, ay, bx, bz, by, level, (b) => { if (b.sight && WorldModel.solid(b)) clear = false; return !clear; });
    return clear;
  }
  /** Distance a sight ray travels before it is blocked, capped at `range`. Used for vision cones. */
  sightRange(x: number, z: number, y: number, yaw: number, range: number, level: Level, yEnd = 0.9): number {
    let best = 1;
    this.cast(x, z, y, x + Math.sin(yaw) * range, z + Math.cos(yaw) * range, yEnd, level, (b, t) => { if (b.sight && WorldModel.solid(b)) best = Math.min(best, t); return false; });
    return best * range;
  }

  /** Effective distance a sound travels: straight through walls with muffling, or around through openings, whichever is shorter. */
  soundDistance(a: PathPoint, b: PathPoint): number {
    let walls = 0;
    if (a.level === b.level) this.cast(a.x, a.z, 1.2, b.x, b.z, 1.2, a.level, (x) => { if ((x.wall || x.opening) && WorldModel.solid(x)) walls += x.wall ? 1 : 0.6; return false; });
    const direct = Math.hypot(a.x - b.x, a.z - b.z) + (a.level === b.level ? walls * 6 : 8);
    const ra = this.roomAt(a.x, a.z, a.level), rb = this.roomAt(b.x, b.z, b.level);
    if (!ra && !rb) return direct;
    const region = (id: string | null) => (id && this.rooms.get(id)!.kind !== 'balcony' ? id : 'out');
    const goal = region(rb?.id ?? null), ids = new Set([ra?.houseId, rb?.houseId]);
    interface Node { r: string; x: number; z: number; d: number }
    const open: Node[] = [{ r: region(ra?.id ?? null), x: a.x, z: a.z, d: 0 }], done = new Set<string>();
    let best = direct;
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].d < open[bi].d) bi = i;
      const n = open.splice(bi, 1)[0];
      if (n.d >= best) break;
      if (done.has(n.r)) continue;
      done.add(n.r);
      if (n.r === goal) best = Math.min(best, n.d + Math.hypot(n.x - b.x, n.z - b.z));
      for (const h of this.houses) {
        if (!ids.has(h.id)) continue;
        for (const o of h.openings) {
          if (o.kind === 'gate') continue;
          const p = region(o.rooms[0]), q = region(o.rooms[1]);
          if (p !== n.r && q !== n.r) continue;
          open.push({ r: p === n.r ? q : p, x: o.x, z: o.z, d: n.d + Math.hypot(n.x - o.x, n.z - o.z) + (o.open || o.broken ? 0 : o.kind === 'window' || o.kind === 'vault' ? 8 : 5) });
        }
        for (const s of h.stairs) {
          const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2, lo = this.roomAt(x, z, 0)?.id, hi = this.roomAt(x, z, 1)?.id;
          if (lo && hi && (n.r === lo || n.r === hi)) open.push({ r: n.r === lo ? hi : lo, x, z, d: n.d + Math.hypot(n.x - x, n.z - z) + 2 });
        }
      }
    }
    return best;
  }

  // ------------------------------------------------------------ navigation

  private cell(x: number, z: number, level: Level) {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.bounds.x0) / CELL))), j = Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.bounds.z0) / CELL)));
    return level * this.nn + j * this.nx + i;
  }
  private center(c: number): PathPoint {
    const level = (c >= this.nn ? 1 : 0) as Level, k = c - level * this.nn;
    return { x: this.bounds.x0 + ((k % this.nx) + 0.5) * CELL, z: this.bounds.z0 + (Math.floor(k / this.nx) + 0.5) * CELL, level };
  }
  private buildNav() {
    this.blocked.fill(1, this.nn);
    const each = (r: Rect, level: Level, pad: number, fn: (c: number) => void) => {
      for (let j = Math.max(0, Math.floor((r.z0 - pad - this.bounds.z0) / CELL)); j < this.nz; j++) {
        const z = this.bounds.z0 + (j + 0.5) * CELL;
        if (z > r.z1 + pad) break;
        for (let i = Math.max(0, Math.floor((r.x0 - pad - this.bounds.x0) / CELL)); i < this.nx; i++) {
          const x = this.bounds.x0 + (i + 0.5) * CELL;
          if (x > r.x1 + pad) break;
          if (inRect(r, x, z, pad)) fn(level * this.nn + j * this.nx + i);
        }
      }
    };
    for (const h of this.houses) for (const r of h.rooms) if (r.level === 1) each(r, 1, 0, (c) => { this.blocked[c] = 0; });
    for (const b of this.boxes) if (b.move && b.y0 < 1.7 && !b.opening) each(b, b.level, NPC_R, (c) => { this.blocked[c] = 1; });
    this.openings.forEach((o, i) => {
      if (o.kind === 'window' || o.kind === 'arch') return;
      const half = o.width / 2 - 0.22, deep = WALL_T / 2 + NPC_R;
      each(o.axis === 'x' ? { x0: o.x - half, x1: o.x + half, z0: o.z - deep, z1: o.z + deep } : { x0: o.x - deep, x1: o.x + deep, z0: o.z - half, z1: o.z + half }, o.level, 0, (c) => { if (!this.blocked[c]) this.doorCell[c] = i; });
    });
    for (const s of this.stairs) {
      each(s, 1, 0.1, (c) => { this.blocked[c] = 1; });
      const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2, sign = s.dir[0] === '+' ? 1 : -1, alongX = s.dir[1] === 'x';
      const end = alongX ? (sign > 0 ? s.x1 : s.x0) : sign > 0 ? s.z1 : s.z0;
      const lo = alongX ? this.cell(end - sign * 0.35, mz, 0) : this.cell(mx, end - sign * 0.35, 0);
      const hi = alongX ? this.cell(end + sign * 0.45, mz, 1) : this.cell(mx, end + sign * 0.45, 1);
      this.blocked[lo] = 0; this.blocked[hi] = 0;
      this.links.set(lo, hi); this.links.set(hi, lo);
    }
  }
  walkable(x: number, z: number, level: Level) { return !this.blocked[this.cell(x, z, level)]; }
  /** Closest walkable cell centre, staying in the same room when the point is in one. */
  nearestWalkable(x: number, z: number, level: Level, maxR = 3): PathPoint | null {
    const room = this.roomAt(x, z, level);
    let best: PathPoint | null = null, bd = Infinity;
    for (let dz = -maxR; dz <= maxR; dz += CELL) for (let dx = -maxR; dx <= maxR; dx += CELL) {
      const c = this.cell(x + dx, z + dz, level);
      if (this.blocked[c] || this.doorCell[c] >= 0) continue;
      const p = this.center(c), d = Math.hypot(p.x - x, p.z - z);
      if (d < bd && this.roomAt(p.x, p.z, level) === room) { bd = d; best = p; }
    }
    return best;
  }

  private g = new Float32Array(this.nn * 2);
  private from = new Int32Array(this.nn * 2);
  private seen = new Uint32Array(this.nn * 2);
  private closed = new Uint32Array(this.nn * 2);
  private run = 0;
  /** A* over both floors. `canPass` decides whether a closed opening may be used; default: any that is not locked. */
  findPath(a: PathPoint, b: PathPoint, canPass: (o: Opening) => boolean = (o) => !o.locked || o.open || o.broken): Path | null {
    const s = this.nearestWalkable(a.x, a.z, a.level) ?? a, e = this.nearestWalkable(b.x, b.z, b.level);
    if (!e) return null;
    const start = this.cell(s.x, s.z, s.level), goal = this.cell(e.x, e.z, e.level), run = ++this.run;
    const h = (c: number) => { const p = this.center(c); return Math.hypot(p.x - e.x, p.z - e.z) + (p.level === e.level ? 0 : 3); };
    const heap: number[] = [], pri: number[] = [];
    const push = (c: number, f: number) => { let i = heap.length; heap.push(c); pri.push(f); while (i) { const p = (i - 1) >> 1; if (pri[p] <= f) break; heap[i] = heap[p]; pri[i] = pri[p]; i = p; } heap[i] = c; pri[i] = f; };
    const pop = () => {
      const top = heap[0], c = heap.pop()!, f = pri.pop()!;
      if (heap.length) { let i = 0; for (;;) { let k = i * 2 + 1; if (k >= heap.length) break; if (k + 1 < heap.length && pri[k + 1] < pri[k]) k++; if (pri[k] >= f) break; heap[i] = heap[k]; pri[i] = pri[k]; i = k; } heap[i] = c; pri[i] = f; }
      return top;
    };
    this.g[start] = 0; this.seen[start] = run; this.from[start] = -1;
    push(start, h(start));
    const pass = (c: number) => !this.blocked[c] && (this.doorCell[c] < 0 || canPass(this.openings[this.doorCell[c]]));
    let found = false;
    while (heap.length) {
      const c = pop();
      if (c === goal) { found = true; break; }
      if (this.closed[c] === run) continue;
      this.closed[c] = run;
      const lv = c >= this.nn ? this.nn : 0, k = c - lv, i = k % this.nx, j = (k / this.nx) | 0;
      const relax = (n: number, cost: number) => {
        const g = this.g[c] + cost + (this.doorCell[n] >= 0 ? 0.4 : 0);
        if (this.seen[n] === run && this.g[n] <= g) return;
        this.seen[n] = run; this.g[n] = g; this.from[n] = c; push(n, g + h(n));
      };
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || j + dj < 0 || i + di >= this.nx || j + dj >= this.nz) continue;
        const n = c + dj * this.nx + di;
        if (!pass(n) || (di && dj && (!pass(c + di) || !pass(c + dj * this.nx)))) continue;
        relax(n, di && dj ? CELL * Math.SQRT2 : CELL);
      }
      const link = this.links.get(c);
      if (link !== undefined) relax(link, 1);
    }
    if (!found) return null;
    const cells: number[] = [];
    for (let c = goal; c >= 0; c = this.from[c]) cells.push(c);
    cells.reverse();
    const doors: Opening[] = [];
    for (const c of cells) { const d = this.doorCell[c]; if (d >= 0 && !doors.includes(this.openings[d])) doors.push(this.openings[d]); }
    const pts = cells.map((c) => this.center(c)), points: PathPoint[] = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      while (j + 1 < pts.length && pts[j + 1].level === pts[i].level && this.straight(pts[i], pts[j + 1], pass)) j++;
      points.push(pts[j]); i = j;
    }
    return { points, doors, length: this.g[goal] };
  }
  private straight(a: PathPoint, b: PathPoint, pass: (c: number) => boolean) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL * 0.4));
    for (let k = 0; k <= n; k++) if (!pass(this.cell(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, a.level))) return false;
    return true;
  }
  /** Opening closest to a point, for doors an NPC is walking into. */
  openingNear(x: number, z: number, level: Level, radius: number): Opening | null {
    let best: Opening | null = null, bd = radius;
    for (const o of this.openings) if (o.level === level) { const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  houseIdOf(x: number, z: number): HouseId | null { return this.lotAt(x, z)?.id ?? null; }
}
