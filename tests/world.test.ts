import { describe, expect, it } from 'vitest';
import { WorldModel } from '../src/core/world';
import { HOUSES, STREET } from '../src/data/compile';

const world = new WorldModel(HOUSES);
const street = { x: STREET.vanStart.x, z: 0, level: 0 as const };
const any = () => true;

describe.each(HOUSES.map((h) => [h.name, h] as const))('%s', (_n, h) => {
  it('has every room reachable from the street', () => {
    const bad = h.rooms.filter((r) => !world.findPath(street, { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, level: r.level }, any)).map((r) => r.id);
    expect(bad).toEqual([]);
  });
  it('has every piece of loot within arm reach of reachable floor', () => {
    const bad = h.loot.filter((l) => { const p = world.nearestWalkable(l.x, l.z, l.level); return !p || Math.hypot(p.x - l.x, p.z - l.z) > 1.7 || !world.findPath(street, p, any); }).map((l) => `${l.item}@${l.roomId}`);
    expect(bad).toEqual([]);
  });
  it('keeps furniture clear of doors and other furniture', () => {
    const bad: string[] = [];
    const solid = h.furniture.filter((f) => f.spec.solid !== false).map((f) => { const w = f.quarter % 2 ? f.spec.d : f.spec.w, d = f.quarter % 2 ? f.spec.w : f.spec.d; return { f, x0: f.x - w / 2, x1: f.x + w / 2, z0: f.z - d / 2, z1: f.z + d / 2 }; });
    for (const a of solid) {
      const r = a.f.roomId ? h.rooms.find((q) => q.id === a.f.roomId)! : null;
      if (r && (a.x0 < r.x0 || a.x1 > r.x1 || a.z0 < r.z0 || a.z1 > r.z1)) bad.push(`${a.f.type} outside ${r.id}`);
      for (const b of solid) if (a.f.id < b.f.id && a.f.level === b.f.level && a.x0 < b.x1 - 0.02 && a.x1 > b.x0 + 0.02 && a.z0 < b.z1 - 0.02 && a.z1 > b.z0 + 0.02) bad.push(`${a.f.type} x ${b.f.type} in ${a.f.roomId ?? 'yard'}`);
      for (const o of h.openings) if (o.level === a.f.level) {
        const hw = o.width / 2 - 0.05, dp = o.kind === 'window' ? 0 : 0.6;
        const x0 = o.x - (o.axis === 'x' ? hw : dp), x1 = o.x + (o.axis === 'x' ? hw : dp), z0 = o.z - (o.axis === 'x' ? dp : hw), z1 = o.z + (o.axis === 'x' ? dp : hw);
        if (dp && a.x0 < x1 && a.x1 > x0 && a.z0 < z1 && a.z1 > z0) bad.push(`${a.f.type} blocks ${o.kind} ${o.id} in ${a.f.roomId ?? 'yard'}`);
      }
      for (const s of h.stairs) if (a.x0 < s.x1 && a.x1 > s.x0 && a.z0 < s.z1 && a.z1 > s.z0 && a.f.roomId) bad.push(`${a.f.type} on stairs in ${a.f.roomId}`);
    }
    expect(bad).toEqual([]);
  });
  it('lets residents and guards walk their day', () => {
    const bad: string[] = [];
    for (const p of h.residents) { const spots = p.schedule.map((s) => s.spot).filter((s) => s !== null); spots.forEach((s, i) => { if (!world.findPath(spots[(i || spots.length) - 1], s, any)) bad.push(`${p.name} -> ${p.schedule[i].label}`); }); }
    for (const g of h.guards) g.route.forEach((s, i) => { if (!world.findPath(g.route[(i || g.route.length) - 1], s, (o) => !o.exterior || o.kind !== 'gate')) bad.push(`${g.name} leg ${i}`); });
    expect(bad).toEqual([]);
  });
});

it('walks up and down stairs with the player mover', () => {
  for (const s of world.stairs) {
    const alongX = s.dir[1] === 'x', sg = s.dir[0] === '+' ? 1 : -1, mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2;
    const lo = alongX ? (sg > 0 ? s.x0 : s.x1) - sg * 0.5 : (sg > 0 ? s.z0 : s.z1) - sg * 0.5;
    let p = { x: alongX ? lo : mx, z: alongX ? mz : lo, level: 0 as 0 | 1, y: 0 };
    const len = (alongX ? s.x1 - s.x0 : s.z1 - s.z0) + 0.9;
    for (let i = 0; i < 100; i++) p = world.move(p.x, p.z, p.level, alongX ? (sg * len) / 100 : 0, alongX ? 0 : (sg * len) / 100);
    expect([s.houseId, p.level, p.y]).toEqual([s.houseId, 1, 3]);
    for (let i = 0; i < 100; i++) p = world.move(p.x, p.z, p.level, alongX ? (-sg * len) / 100 : 0, alongX ? 0 : (-sg * len) / 100);
    expect([s.houseId, p.level, Math.round(p.y)]).toEqual([s.houseId, 0, 0]);
  }
});
