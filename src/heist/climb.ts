import type { WorldModel } from '../core/world';
import type { Level, Opening } from '../core/types';

export interface Waypoint { x: number; y: number; z: number }
/** A scripted move: the player follows `points` and ends standing on `level`. */
export interface ClimbPath { points: Waypoint[]; level: Level; seconds: number; yaw: number; drop: boolean }

const FREE = 0.29;
/** Closest standing spot on one side of a window, or null when furniture fills the whole space under it. */
export function landing(world: WorldModel, o: Opening, side: 1 | -1, level: Level): { x: number; z: number } | null {
  const along = Math.max(0, o.width / 2 - 0.3);
  for (const d of [0.5, 0.65, 0.8, 1, 1.25]) for (const a of [0, along * 0.5, -along * 0.5, along, -along, along + 0.35, -along - 0.35]) {
    const x = o.x + (o.axis === 'x' ? a : side * d), z = o.z + (o.axis === 'x' ? side * d : a);
    if (!world.hits(x, z, level, FREE)) return { x, z };
  }
  // Something solid stands right behind the sill: step over it to the first free floor.
  for (const d of [1.45, 1.7, 1.95]) for (const a of [0, 0.4, -0.4, 0.8, -0.8]) {
    const x = o.x + (o.axis === 'x' ? a : side * d), z = o.z + (o.axis === 'x' ? side * d : a);
    if (!world.hits(x, z, level, FREE) && world.roomAt(x, z, level)?.id === world.roomAt(o.x + (o.axis === 'x' ? 0 : side * 0.3), o.z + (o.axis === 'x' ? side * 0.3 : 0), level)?.id) return { x, z };
  }
  return null;
}

/** Path through a window from where the player stands. Upstairs windows without a room outside lead down to the ground. */
export function windowPath(world: WorldModel, o: Opening, from: { x: number; z: number; y: number }): ClimbPath | null {
  const side: 1 | -1 = (o.axis === 'x' ? from.z - o.z : from.x - o.x) >= 0 ? -1 : 1, ox = o.axis === 'x' ? o.x : o.x + side * 0.5, oz = o.axis === 'x' ? o.z + side * 0.5 : o.z;
  const drop = o.level === 1 && !world.roomAt(ox, oz, 1);
  if (drop && world.roomAt(ox, oz, 0)) return null;
  const level: Level = drop ? 0 : o.level, land = landing(world, o, side, level);
  if (!land) return null;
  const base = o.level * 3, end = level * 3, cx = o.axis === 'x' ? Math.max(o.x - o.width / 2 + 0.3, Math.min(o.x + o.width / 2 - 0.3, from.x)) : o.x, cz = o.axis === 'x' ? o.z : Math.max(o.z - o.width / 2 + 0.3, Math.min(o.z + o.width / 2 - 0.3, from.z));
  const near = o.axis === 'x' ? { x: cx, z: cz - side * 0.42 } : { x: cx - side * 0.42, z: cz }, far = o.axis === 'x' ? { x: cx, z: cz + side * 0.4 } : { x: cx + side * 0.4, z: cz };
  const points: Waypoint[] = [{ x: from.x, y: from.y, z: from.z }, { ...near, y: base }, { ...near, y: base + 0.55 }, { x: cx, y: base + 0.88, z: cz }, { ...far, y: base + (drop ? 0.2 : 0.6) }];
  if (drop) points.push({ x: far.x, y: base - 0.9, z: far.z });
  points.push({ x: land.x, y: end, z: land.z });
  return { points, level, seconds: drop ? 1.9 : 1.25, yaw: Math.atan2(land.x - from.x, land.z - from.z), drop };
}

/** Position along a path at 0..1, eased so the start and landing are soft. */
export function along(p: ClimbPath, t: number, out: Waypoint): void {
  const e = t * t * (3 - 2 * t) * 0.6 + t * 0.4, n = p.points.length - 1, f = Math.min(n - 1e-6, Math.max(0, e * n)), i = Math.floor(f), k = f - i, a = p.points[i], b = p.points[i + 1];
  out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k;
}
