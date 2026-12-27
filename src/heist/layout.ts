import { HOUSES } from '../data/compile';
import { itemGeometry, variantOf } from './props/items';
import type { Furniture, Loot } from '../core/types';

/** Where a piece of loot is drawn and reached for. Authored positions stack everything at the furniture's centre; this spreads it out. */
export interface Seat { x: number; y: number; z: number; yaw: number; scale: number }

const SHELVES: Partial<Record<Furniture['type'], { ys: number[]; w: number; z: number }>> = {
  wall_safe: { ys: [0.05, 0.27], w: 0.36, z: 0.02 }, floor_safe: { ys: [0.16, 0.52, 0.88], w: 0.6, z: 0.16 }, wardrobe: { ys: [0.62, 1.05], w: 1.1, z: 0.14 }, server_rack: { ys: [1.0, 0.7], w: 0.4, z: 0.4 },
};
const extent = (l: Loot) => { const b = itemGeometry(l.item, variantOf(l.id)).boundingBox!; return { w: b.max.x - b.min.x, d: b.max.z - b.min.z }; };

export function seatAll(houses = HOUSES): Map<string, Seat> {
  const out = new Map<string, Seat>();
  for (const h of houses) {
    const byFurniture = new Map<Furniture, Loot[]>();
    for (const l of h.loot) {
      const f = h.furniture.find((q) => (l.container ? q.id === l.container : q.roomId === l.roomId && q.level === l.level && Math.hypot(q.x - l.x, q.z - l.z) < Math.max(q.spec.w, q.spec.d) / 2 && Math.abs((q.spec.y ?? q.spec.top ?? q.spec.h * 0.5) + q.level * 3 - l.y) < 1e-3));
      out.set(l.id, { x: l.x, y: l.y, z: l.z, yaw: l.yaw, scale: 1 });
      if (f) { const a = byFurniture.get(f); if (a) a.push(l); else byFurniture.set(f, [l]); }
    }
    for (const [f, items] of byFurniture) {
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw), put = (l: Loot, lx: number, lz: number, y: number, scale = 1, turn = 0) => { const q = out.get(l.id)!; q.x = f.x + lx * c + lz * s; q.z = f.z - lx * s + lz * c; q.y = y; q.scale = scale; q.yaw = f.yaw + turn; };
      const base = f.level * 3, shelf = SHELVES[f.type];
      if (f.spec.y !== undefined && f.type !== 'wall_safe') { for (const l of items) put(l, 0, 0.012, l.y); continue; }
      if (shelf) {
        const wide = f.type === 'wall_safe', per = Math.max(1, Math.ceil(items.length / shelf.ys.length));
        items.forEach((l, i) => { const row = Math.floor(i / per), n = Math.min(per, items.length - row * per), e = extent(l), k = Math.min(1, (shelf.w / per) / e.w, wide ? 0.62 : 1); put(l, n > 1 ? ((i % per) / (n - 1) - 0.5) * shelf.w * (1 - 1 / per) : 0, shelf.z, base + (f.spec.y ?? 0) + shelf.ys[row] + 0.004, k); });
        continue;
      }
      if (f.type === 'crate') { items.forEach((l) => put(l, 0, 0, base + 0.3)); continue; }
      // Open tops: authored props keep their place, found ones take the clearest spot near the front edge.
      const placed: { x: number; z: number; w: number; d: number }[] = [], hw = f.spec.w / 2, hd = f.spec.d / 2, top = base + (f.spec.top ?? f.spec.h * 0.5) + 0.004;
      const shown = items.filter((l) => !l.container), found = items.filter((l) => l.container);
      shown.forEach((l) => { const q = out.get(l.id)!, dx = q.x - f.x, dz = q.z - f.z, e = extent(l), narrow = found.length > 0 && e.w < hw * 0.9 && shown.length === 1; let lx = dx * c - dz * s; if (narrow) lx = -Math.min(hw - e.w / 2 - 0.03, hw * 0.45); const lz = f.type === 'tv_stand' ? -0.04 : 0; put(l, lx, lz, top); placed.push({ x: lx, z: lz, w: e.w, d: e.d }); });
      for (const l of found) {
        const e = extent(l); let best = Infinity, bx = 0, bz = 0; const mx = Math.max(0, hw - e.w / 2 - 0.02), mz = Math.max(0, hd - e.d / 2 - 0.02);
        for (let i = 0; i <= 12; i++) for (let j = 0; j <= 6; j++) {
          const x = (i / 6 - 1) * mx, z = (j / 3 - 1) * mz; let over = 0;
          for (const p of placed) { const ox = Math.min(x + e.w / 2, p.x + p.w / 2) - Math.max(x - e.w / 2, p.x - p.w / 2) + 0.02, oz = Math.min(z + e.d / 2, p.z + p.d / 2) - Math.max(z - e.d / 2, p.z - p.d / 2) + 0.02; if (ox > 0 && oz > 0) over += ox * oz; }
          const score = over * 100 + Math.abs(x) * 0.1 - z * 0.15; if (score < best) { best = score; bx = x; bz = z; }
        }
        put(l, bx, bz, top, 1, (variantOf(l.id) % 7) * 0.05 - 0.15); placed.push({ x: bx, z: bz, w: e.w, d: e.d });
      }
    }
  }
  return out;
}
