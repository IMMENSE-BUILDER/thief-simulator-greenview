import { describe, expect, it } from 'vitest';
import { buildRoute, type Route } from '../src/ai/nav';
import type { Opening, Spot } from '../src/core/types';
import { WorldModel } from '../src/core/world';
import { HOUSES } from '../src/data/compile';

const world = new WorldModel(HOUSES);
const pass = (o: Opening) => o.kind !== 'garage' && o.kind !== 'vault';

/** Points of the route where a body of the given radius would be inside something solid. */
function clips(r: Route, radius = 0.2): string[] {
  const bad: string[] = [], shut = r.doors.filter((d) => !d.opening.open);
  shut.forEach((d) => { d.opening.open = true; });
  for (let i = 0; i + 1 < r.x.length; i++) if (r.level[i] === r.level[i + 1]) for (let k = 0; k <= 4; k++) {
    const x = r.x[i] + ((r.x[i + 1] - r.x[i]) * k) / 4, z = r.z[i] + ((r.z[i + 1] - r.z[i]) * k) / 4;
    if (world.hits(x, z, r.level[i], radius)) bad.push(`${x.toFixed(2)},${z.toFixed(2)},${r.level[i]}`);
  }
  shut.forEach((d) => { d.opening.open = false; });
  return bad;
}

describe.each(HOUSES.map((h) => [h.name, h] as const))('routes in %s', (_n, h) => {
  it('reach every scheduled spot and patrol point without touching walls or furniture', () => {
    const bad: string[] = [], legs: [string, Spot, Spot][] = [];
    for (const p of h.residents) { const s = p.schedule.flatMap((b) => (b.spot ? [b.spot] : [])); s.forEach((b, i) => { legs.push([p.name, world.nearestWalkable(s[(i || s.length) - 1].x, s[(i || s.length) - 1].z, s[(i || s.length) - 1].level)!, b]); legs.push([`${p.name} to street`, world.nearestWalkable(b.x, b.z, b.level)!, { x: h.id === 'h106' ? -60 : h.center.x, z: h.id === 'h106' ? 0 : Math.sign(h.center.z) * 6.4, level: 0 }]); }); }
    for (const g of h.guards) g.route.forEach((b, i) => legs.push([g.name, world.nearestWalkable(g.route[(i || g.route.length) - 1].x, g.route[(i || g.route.length) - 1].z, 0)!, b]));
    for (const [who, a, b] of legs) {
      const r = buildRoute(world, a, b, pass);
      if (!r) { bad.push(`${who}: no route ${JSON.stringify([a, b])}`); continue; }
      const c = clips(r); if (c.length) bad.push(`${who}: ${c.length}/${r.x.length} ${c[0]}`);
    }
    expect(bad).toEqual([]);
  });
});
