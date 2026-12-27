import type { HouseId } from '../core/types';
import type { Resident } from './resident';
import type { Security } from './security';
import { dist, type Sim } from './sim';

const LOOK = 1, PEEK_REACH = 1.7;

/** Fills the notebook from what the player actually watches through binoculars or a window. */
export class Recon {
  private readonly dwell = new Map<string, number>();
  private tick = 0;
  constructor(private sim: Sim, private security: Security, private residents: Resident[]) {}
  reset() { this.dwell.clear(); }

  step(dt: number) {
    if ((this.tick += dt) < 0.2) return;
    const t = this.tick; this.tick = 0;
    const { ctx } = this.sim, p = ctx.state.player, { world } = ctx;
    if (ctx.state.mode !== 'playing' || p.vehicle) return;
    const outside = !world.houseAt(p.x, p.z, p.level), sill = outside ? this.window() : null;
    if (!p.scoping && !sill) { if (this.dwell.size) this.dwell.clear(); return; }
    for (const r of this.residents) {
      const h = ctx.state.houses[r.def.houseId], key = `${r.def.id}:${r.block}`;
      if (h.recon.includes(key)) continue;
      const label = r.def.schedule[r.block].label;
      if (!r.away) { if (this.watch(key, this.seesPerson(r, sill), t)) { h.recon.push(key); ctx.bus.emit('reconLogged', { houseId: r.def.houseId, label: `${r.def.name}: ${label}` }); } } else {
        // Nobody home: watching the house for a while is enough to note the absence.
        const c = this.sim.house(r.def.houseId).center;
        if (this.watch(key, p.scoping ? this.framed(c.x, 1.5, c.z, 46) : sill === r.def.houseId, t, 3)) { h.recon.push(key); ctx.bus.emit('reconLogged', { houseId: r.def.houseId, label: `${r.def.name}: ${label}` }); }
      }
    }
    if (!p.scoping) return;
    const known = (houseId: HouseId, id: string, seen: boolean, label: string) => { const h = ctx.state.houses[houseId]; if (!h.securityKnown.includes(id) && this.watch(id, seen, t)) { h.securityKnown.push(id); ctx.bus.emit('reconLogged', { houseId, label }); } };
    for (const c of this.security.cameras) if (!ctx.world.houseAt(c.def.x + Math.sin(c.def.yaw) * 0.6, c.def.z + Math.cos(c.def.yaw) * 0.6, c.def.level)) known(c.def.houseId, c.def.id, this.framed(c.def.x, c.def.y, c.def.z, 40), 'Security camera marked');
    for (const n of this.sim.npcs) if (n.present && n.houseId && (n.kind === 'guard' || n.kind === 'dog')) known(n.houseId, n.id, this.framed(n.x, n.y + 1, n.z, 40), n.kind === 'dog' ? `Guard dog: ${n.name}` : `Guard: ${n.name}`);
  }
  private watch(key: string, on: boolean, t: number, need = LOOK) { if (!on) { this.dwell.delete(key); return false; } const v = (this.dwell.get(key) ?? 0) + t; this.dwell.set(key, v); return v >= need; }
  /** In the middle of the picture, within range of the glasses. */
  private framed(x: number, y: number, z: number, range: number) {
    const p = this.sim.player; if (Math.hypot(p.x - x, p.z - z) > range) return false;
    const s = this.sim.ctx.view.project(x, y, z), w = innerWidth, h = innerHeight;
    return s.visible && s.x > w * 0.12 && s.x < w * 0.88 && s.y > h * 0.1 && s.y < h * 0.9;
  }
  /** House whose window the player is standing at. */
  private window(): HouseId | null {
    const p = this.sim.player;
    for (const o of this.sim.ctx.world.openings) if (o.level === p.level && o.exterior && (o.kind === 'window' || o.kind === 'glassdoor') && Math.hypot(o.x - p.x, o.z - p.z) < PEEK_REACH) return o.houseId;
    return null;
  }
  private seesPerson(r: Resident, sill: HouseId | null): boolean {
    const { world } = this.sim.ctx, p = this.sim.player;
    if (sill === r.def.houseId && r.level === p.level && dist(r, p) < 11 && world.see(p.x, p.z, 1.5, r.x, r.z, 1.25, r.level)) return true;
    if (!p.scoping || !this.framed(r.x, r.y + 1, r.z, 46)) return false;
    const room = world.roomAt(r.x, r.z, r.level);
    // Glasses reach into any room with a window, and anyone in the open.
    return !room || room.kind === 'balcony' || world.openings.some((o) => o.exterior && (o.kind === 'window' || o.kind === 'glassdoor') && o.rooms.includes(room.id));
  }
}
