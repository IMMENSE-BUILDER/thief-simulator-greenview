import * as THREE from 'three';
import type { GameContext } from '../core/context';
import type { AlarmDef, BreakerDef, Climb, Furniture, House, Loot, Opening } from '../core/types';
import { ITEMS } from '../data/items';
import { BODY_POINT, SPECS } from './vehicles/physics';
import type { LootView } from './loot';

export type Target =
  | { kind: 'loot'; ref: Loot } | { kind: 'dropped'; ref: number } | { kind: 'opening'; ref: Opening } | { kind: 'furniture'; ref: Furniture } | { kind: 'breaker'; ref: BreakerDef } | { kind: 'alarm'; ref: AlarmDef }
  | { kind: 'climb'; ref: Climb; up: boolean } | { kind: 'cab'; ref: string } | { kind: 'trunk'; ref: string };
export interface Found { target: Target; id: string; x: number; y: number; z: number; score: number }

const pos = new THREE.Vector3();
const inHouse = (r: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number) => x > r.x0 - 2 && x < r.x1 + 2 && z > r.z0 - 2 && z < r.z1 + 2;

/** True for a thing standing on furniture that still has something to search. */
const onUnsearched = (h: House, l: Loot) => {
  for (const f of h.furniture) {
    if (f.level !== l.level || f.opened || f.spec.container !== 'search') continue;
    const w = (f.quarter % 2 ? f.spec.d : f.spec.w) / 2, d = (f.quarter % 2 ? f.spec.w : f.spec.d) / 2;
    if (Math.abs(l.x - f.x) <= w + 0.05 && Math.abs(l.z - f.z) <= d + 0.05) return true;
  }
  return false;
};

/** True for a painting swung clear of a safe that is still shut. */
const besideShutSafe = (h: House, frame: Furniture | null) => !!frame?.moved && h.furniture.some((f) => f.id === frame.conceals && !f.opened);

/** Picks what `E` applies to: near beats far, in front beats behind, small things on a table beat the table, and the table's drawers beat a heavy thing on it, as does a safe the painting beside it was hiding: once it is lifted, no hand is free to search. */
export function findTargets(ctx: GameContext, loot: LootView, usable: (t: Target) => boolean): Found | null {
  const { state, world, houses } = ctx, p = state.player, room = world.roomAt(p.x, p.z, p.level), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  let best: Found | null = null;
  const offer = (target: Target, id: string, x: number, y: number, z: number, d: number, bias: number) => {
    const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz), front = l < 0.2 ? 1 : (dx * fx + dz * fz) / l, score = d + (1 - front) * 0.5 + bias;
    if (best && score >= best.score) return;
    if (!usable(target)) return;
    best = { target, id, x, y, z, score };
  };
  for (const h of houses) {
    if (!inHouse(h.lot, p.x, p.z)) continue;
    for (const l of h.loot) {
      if (l.level !== p.level || l.roomId !== room?.id || !loot.visible(l) || (l.container && !world.furniture.get(l.container)!.opened)) continue;
      loot.at(l, pos); const d = Math.hypot(pos.x - p.x, pos.z - p.z); if (d < 1.8) offer({ kind: 'loot', ref: l }, l.id, pos.x, pos.y, pos.z, d, !ITEMS[l.item].heavy ? -0.4 : besideShutSafe(h, loot.frameOf(l)) ? 0.4 : onUnsearched(h, l) ? 0.25 : -0.4);
    }
    for (const o of h.openings) {
      if (o.level !== p.level || o.kind === 'arch') continue;
      const half = Math.max(0, o.width / 2 - 0.2), qx = o.axis === 'x' ? Math.max(o.x - half, Math.min(o.x + half, p.x)) : o.x, qz = o.axis === 'x' ? o.z : Math.max(o.z - half, Math.min(o.z + half, p.z)), d = Math.hypot(qx - p.x, qz - p.z);
      if (d < 1.2) offer({ kind: 'opening', ref: o }, o.id, o.kind === 'garage' || o.kind === 'gate' ? qx : o.x, o.level * 3 + (o.kind === 'window' ? 1.45 : 1.1), o.kind === 'garage' || o.kind === 'gate' ? qz : o.z, d, o.open && o.kind !== 'window' ? 0.55 : 0);
    }
    for (const f of h.furniture) {
      if (f.level !== p.level || (!f.spec.hide && (!f.spec.container || f.opened)) || f.roomId !== (room?.id ?? null)) continue;
      const w = (f.quarter % 2 ? f.spec.d : f.spec.w) / 2, dd = (f.quarter % 2 ? f.spec.w : f.spec.d) / 2, qx = Math.max(f.x - w, Math.min(f.x + w, p.x)), qz = Math.max(f.z - dd, Math.min(f.z + dd, p.z)), d = Math.hypot(qx - p.x, qz - p.z);
      if (d > (f.spec.y !== undefined ? 1.4 : 0.85)) continue;
      if (f.type === 'wall_safe' && h.furniture.some((q) => q.conceals === f.id && !q.moved)) continue;
      offer({ kind: 'furniture', ref: f }, f.id, f.x, f.level * 3 + (f.spec.y !== undefined ? f.spec.y + f.spec.h / 2 : Math.min(1.3, f.spec.h * 0.75)), f.z, d, f.spec.y !== undefined ? 0 : f.spec.hide === 'behind' ? 0.35 : 0.3);
    }
    if (p.level === 0) for (const b of h.breakers) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < 1.4 && !room) offer({ kind: 'breaker', ref: b }, b.id, b.x, 1.4, b.z, d, -0.1); }
    if (h.alarm && h.alarm.level === p.level) { const a = h.alarm, d = Math.hypot(a.x - p.x, a.z - p.z); if (d < 1.4 && room) offer({ kind: 'alarm', ref: a }, a.id, a.x, a.level * 3 + 1.4, a.z, d, -0.25); }
    for (const c of h.climbs) { const up = p.level === 0, s = up ? c.bottom : c.top, d = Math.hypot(s.x - p.x, s.z - p.z); if (d < 1.1) offer({ kind: 'climb', ref: c, up }, c.id, s.x, p.level * 3 + 1.2, s.z, d, 0.2); }
  }
  state.dropped.forEach((q, i) => { if (q.level !== p.level) return; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 1.6) offer({ kind: 'dropped', ref: i }, q.item.uid, q.x, q.level * 3 + 0.5, q.z, d, -0.1); });
  if (p.level === 0) for (const v of Object.values(state.vehicles)) {
    if (!v.available || Math.abs(v.x - p.x) > 6 || Math.abs(v.z - p.z) > 6) continue;
    const s = SPECS[v.kind], rear = BODY_POINT(v, 0, -s.halfL - 0.6), d = Math.hypot(rear.x - p.x, rear.z - p.z);
    if (v.kind === 'van' && d < 1.5) offer({ kind: 'trunk', ref: v.id }, `${v.id}.trunk`, v.x - Math.sin(v.yaw) * s.halfL, 1.1, v.z - Math.cos(v.yaw) * s.halfL, d * 0.6, -0.2);
    for (const side of [1, -1]) { const q = BODY_POINT(v, side * (s.halfW + 0.4), v.kind === 'van' ? 1.1 : 0), e = Math.hypot(q.x - p.x, q.z - p.z); if (e < 1.35) { const m = BODY_POINT(v, side * s.halfW, v.kind === 'van' ? 1.1 : 0); offer({ kind: 'cab', ref: v.id }, `${v.id}.cab${side}`, m.x, 1.1, m.z, e * 0.8, 0); } }
  }
  return best;
}
