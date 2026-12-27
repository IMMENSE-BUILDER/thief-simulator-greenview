import { STORY_H, type Level, type Opening, type Spot } from '../core/types';
import type { WorldModel } from '../core/world';

export interface RouteDoor { opening: Opening; at: number; done: boolean; touched?: boolean }
/** A walkable polyline with real clearance from walls. Points cross doorways through their centre. */
export interface Route { x: number[]; z: number[]; level: Level[]; cum: number[]; length: number; doors: RouteDoor[] }

const CLEAR = 0.27, STEP = 0.28;
interface P { x: number; z: number; level: Level; pin: boolean; door?: Opening }

/** Path from the shared grid, then pulled off the walls and rounded so a body can follow it exactly without colliding. */
export function buildRoute(world: WorldModel, from: Spot, to: Spot, canPass: (o: Opening) => boolean, exact = false): Route | null {
  const path = world.findPath(from, to, canPass);
  if (!path) return null;
  const raw: P[] = [{ x: from.x, z: from.z, level: from.level, pin: true }];
  const lay = (x: number, z: number, level: Level) => {
    const a = raw[raw.length - 1];
    if (a.level === level) {
      const n = Math.floor(Math.hypot(x - a.x, z - a.z) / STEP);
      for (let i = 1; i < n; i++) raw.push({ x: a.x + ((x - a.x) * i) / n, z: a.z + ((z - a.z) * i) / n, level, pin: false });
    } else { a.pin = true; }
    raw.push({ x, z, level, pin: a.level !== level });
  };
  for (const p of path.points) if (Math.hypot(p.x - raw[raw.length - 1].x, p.z - raw[raw.length - 1].z) > 0.02 || p.level !== raw[raw.length - 1].level) lay(p.x, p.z, p.level);
  if (exact && raw[raw.length - 1].level === to.level && !world.hits(to.x, to.z, to.level, CLEAR - 0.03) && Math.hypot(raw[raw.length - 1].x - to.x, raw[raw.length - 1].z - to.z) < 0.9) lay(to.x, to.z, to.level);
  raw[raw.length - 1].pin = true;

  let pts = raw;
  for (const o of path.doors) {
    const nx = o.axis === 'x' ? 0 : 1, nz = 1 - nx;
    const depth = (p: P) => (p.x - o.x) * nx + (p.z - o.z) * nz, slide = (p: P) => Math.abs((p.x - o.x) * nz + (p.z - o.z) * nx);
    let i = -1;
    for (let k = 0; k + 1 < pts.length; k++) if (pts[k].level === o.level && pts[k + 1].level === o.level && depth(pts[k]) * depth(pts[k + 1]) <= 0 && Math.min(slide(pts[k]), slide(pts[k + 1])) < o.width / 2 + 0.2) { i = k; break; }
    if (i < 0) continue;
    let a = i, b = i + 1;
    const near = (p: P) => p.level === o.level && Math.abs(depth(p)) < 0.62 && slide(p) < o.width / 2 + 0.15;
    while (a > 0 && near(pts[a])) a--;
    while (b < pts.length - 1 && near(pts[b])) b++;
    const s = Math.sign(depth(pts[i + 1]) - depth(pts[i])) || 1, gate = (d: number, door?: Opening): P => ({ x: o.x + nx * d * s, z: o.z + nz * d * s, level: o.level, pin: true, door });
    pts = [...pts.slice(0, near(pts[a]) ? a : a + 1), gate(-0.55), gate(-0.25), gate(0, o), gate(0.25), gate(0.55), ...pts.slice(near(pts[b]) ? b + 1 : b)];
  }

  // Climb stairs along their centre line, entering and leaving square to the first step.
  for (let i = 0; i < pts.length; i++) {
    const st = world.stairT(pts[i].x, pts[i].z);
    if (!st) continue;
    const s = st.stair, alongX = s.dir[1] === 'x', up = s.dir[0] === '+', mid = alongX ? (s.z0 + s.z1) / 2 : (s.x0 + s.x1) / 2;
    if (i > 0) { if (alongX) pts[i].z = mid; else pts[i].x = mid; }
    pts[i].pin = true;
    const foot = (alongX ? (up ? s.x0 : s.x1) : up ? s.z0 : s.z1) + (up ? -0.45 : 0.45), q: P = { x: alongX ? foot : mid, z: alongX ? mid : foot, level: 0, pin: true };
    if (pts[i].level !== 0) continue;
    if (i > 0 && pts[i - 1].level === 0 && !world.stairT(pts[i - 1].x, pts[i - 1].z) && st.t < 0.5) { let k = i; while (k > 1 && !pts[k - 1].pin && Math.hypot(pts[k - 1].x - q.x, pts[k - 1].z - q.z) < 0.5) k--; pts.splice(k, i - k, q); i = k + 1; }
    else if (i + 1 < pts.length && pts[i + 1].level === 0 && !world.stairT(pts[i + 1].x, pts[i + 1].z) && st.t < 0.5) { let k = i + 1; while (k < pts.length - 1 && !pts[k].pin && Math.hypot(pts[k].x - q.x, pts[k].z - q.z) < 0.5) k++; pts.splice(i + 1, k - i - 1, q); }
  }

  for (let i = pts.length - 2; i >= 0; i--) {
    const a = pts[i], b = pts[i + 1], n = Math.floor(Math.hypot(b.x - a.x, b.z - a.z) / STEP);
    if (a.level === b.level && n > 1) pts.splice(i + 1, 0, ...Array.from({ length: n - 1 }, (_, k): P => ({ x: a.x + ((b.x - a.x) * (k + 1)) / n, z: a.z + ((b.z - a.z) * (k + 1)) / n, level: a.level, pin: false })));
  }

  const push = (p: P) => {
    if (p.pin || world.stairT(p.x, p.z)) return;
    const m = world.move(p.x, p.z, p.level, 1e-5, 0, CLEAR);
    if (m.level === p.level && Math.hypot(m.x - p.x, m.z - p.z) < 0.4) { p.x = m.x; p.z = m.z; }
  };
  for (const p of pts) push(p);
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i + 1 < pts.length; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1];
    if (p.pin || a.level !== b.level || world.stairT(p.x, p.z)) continue;
    p.x += (a.x + b.x - 2 * p.x) * 0.3; p.z += (a.z + b.z - 2 * p.z) * 0.3;
    push(p);
  }
  const r: Route = { x: [], z: [], level: [], cum: [], length: 0, doors: [] };
  for (const p of pts) {
    const n = r.x.length;
    if (n) { const d = Math.hypot(p.x - r.x[n - 1], p.z - r.z[n - 1]) * (p.level === r.level[n - 1] ? 1 : 1.15); if (d < 0.01 && !p.door && p.level === r.level[n - 1]) continue; r.length += d; }
    r.x.push(p.x); r.z.push(p.z); r.level.push(p.level); r.cum.push(r.length);
    if (p.door) r.doors.push({ opening: p.door, at: r.length, done: false });
  }
  return r;
}

export interface MoverHooks {
  /** Open a door in the way; false when this walker cannot, which drops the route. */
  open(o: Opening): boolean;
  /** Return true when the door should be shut again once passed. */
  shut(o: Opening): boolean;
  close(o: Opening): void;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const DOOR_WAIT = 0.35, DOOR_TOUCH = 0.3;

/** Follows a route by arc length, so it can never leave it, stall on a corner, or tunnel at high time scales. */
export class Mover {
  x = 0; z = 0; y = 0; level: Level = 0; yaw = 0;
  /** Current ground speed, eased. */
  speed = 0;
  route: Route | null = null;
  private s = 0; private i = 0; private wait = 0; private behind: Opening[] = [];
  constructor(private world: WorldModel, private hooks: MoverHooks) {}

  place(p: Spot, yaw = this.yaw) { this.x = p.x; this.z = p.z; this.level = p.level; this.y = this.world.groundY(p.x, p.z, p.level); this.yaw = yaw; this.stop(); this.speed = 0; }
  follow(r: Route) { this.route = r; this.s = 0; this.i = 0; }
  stop() { this.route = null; this.reaching = null; this.wait = 0; for (const o of this.behind) if (this.hooks.shut(o) && Math.hypot(o.x - this.x, o.z - this.z) > 0.6) this.hooks.close(o); this.behind.length = 0; }
  get remaining() { return this.route ? this.route.length - this.s : 0; }
  /** Between storeys: a new route must wait until this is false. */
  get climbing() { const r = this.route; return !!r && this.i + 1 < r.x.length && r.level[this.i] !== r.level[this.i + 1]; }
  /** Door whose handle the hand is on. */
  reaching: Opening | null = null;
  get waiting() { return this.wait > 0; }

  turn(to: number, dt: number, rate = 6) { const d = wrap(to - this.yaw); this.yaw = wrap(this.yaw + Math.sign(d) * Math.min(Math.abs(d), rate * dt * (0.35 + Math.min(1, Math.abs(d))))); return Math.abs(d); }

  /** Advance along the route at up to `pace` m/s. Returns true on arrival. */
  advance(dt: number, pace: number): boolean {
    const r = this.route;
    if (!r) { this.speed = 0; return true; }
    if (this.wait > 0) { this.wait -= dt; this.speed = 0; if (this.reaching) this.turn(Math.atan2(this.reaching.x - this.x, this.reaching.z - this.z), dt, 5); if (this.wait > 0) return false; }
    let limit = r.length;
    for (const d of r.doors) if (!d.done) {
      if (d.opening.open || (d.opening.broken && d.opening.kind === 'glassdoor')) { if (d.at < this.s) d.done = true; continue; }
      if (d.at < this.s) { d.done = true; continue; }
      if (d.at - this.s < 0.66) {
        if (!d.touched) { d.touched = true; this.reaching = d.opening; this.wait = DOOR_TOUCH; this.speed = 0; return false; }
        if (!this.hooks.open(d.opening)) { this.stop(); this.speed = 0; return false; } this.behind.push(d.opening); d.done = true; this.reaching = d.opening; this.wait = DOOR_WAIT; this.speed = 0; return false; }
      limit = Math.min(limit, d.at - 0.62); break;
    }
    this.reaching = null;
    const left = r.length - this.s, target = pace * Math.min(1, 0.35 + left * 0.9);
    this.speed += (target - this.speed) * (1 - Math.exp(-dt * 7));
    const ahead = this.sample(Math.min(r.length, this.s + 0.3)), face = Math.atan2(ahead.x - this.x, ahead.z - this.z), hop = Math.hypot(ahead.x - this.x, ahead.z - this.z);
    const off = hop > 0.02 ? this.turn(face, dt, 5 + pace * 1.6) : 0;
    this.s = Math.min(limit, this.s + this.speed * dt * (off > 1.2 ? 0.25 : off > 0.6 ? 0.65 : 1));
    while (this.i + 2 < r.x.length && r.cum[this.i + 1] <= this.s) this.i++;
    const p = this.sample(this.s); this.x = p.x; this.z = p.z; this.level = p.level; this.y = p.y;
    for (let k = this.behind.length - 1; k >= 0; k--) { const o = this.behind[k]; if (Math.hypot(o.x - this.x, o.z - this.z) > 0.85 && r.doors.some((d) => d.opening === o && d.at < this.s)) { this.behind.splice(k, 1); if (this.hooks.shut(o)) this.hooks.close(o); } }
    if (this.s >= r.length - 0.02) { this.speed = 0; this.stop(); return true; }
    return false;
  }

  private out = { x: 0, z: 0, y: 0, level: 0 as Level };
  private sample(s: number) {
    const r = this.route!, o = this.out;
    let i = this.i;
    while (i + 2 < r.x.length && r.cum[i + 1] < s) i++;
    if (r.x.length === 1) { o.x = r.x[0]; o.z = r.z[0]; o.level = r.level[0]; o.y = this.world.groundY(o.x, o.z, o.level); return o; }
    const span = r.cum[i + 1] - r.cum[i], t = span > 1e-6 ? Math.min(1, Math.max(0, (s - r.cum[i]) / span)) : 1;
    o.x = r.x[i] + (r.x[i + 1] - r.x[i]) * t; o.z = r.z[i] + (r.z[i + 1] - r.z[i]) * t;
    if (r.level[i] === r.level[i + 1]) { o.level = r.level[i]; o.y = this.world.groundY(o.x, o.z, o.level); } else {
      const a = this.world.groundY(r.x[i], r.z[i], r.level[i]), b = this.world.groundY(r.x[i + 1], r.z[i + 1], r.level[i + 1]);
      // The upper storey starts at the top step, wherever the grid happened to change level.
      const st = this.world.stairT(o.x, o.z); o.level = st && st.t < 0.9 ? 0 : 1;
      o.y = Math.min(STORY_H, a + (b - a) * Math.min(1, r.level[i] === 0 ? t * 1.9 : Math.max(0, t * 1.9 - 0.9)));
    }
    return o;
  }
}
