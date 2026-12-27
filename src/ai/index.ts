import type { GameContext } from '../core/context';
import type { AiService, System } from '../core/types';
import { blanketFor } from './blanket';
import { Dog } from './dog';
import { Effects } from './fx';
import { Guard } from './guard';
import type { Npc } from './npc';
import { PoliceForce } from './police';
import { Recon } from './recon';
import { Resident } from './resident';
import { Security } from './security';
import { Sim } from './sim';

/** Longest simulated slice. Fast-forwarding runs several slices per frame so nobody skips a doorway. */
const SLICE = 0.2;

export function createAi(ctx: GameContext): AiService & System {
  const sim = new Sim(ctx), police = (sim.police = new PoliceForce(sim));
  const residents = ctx.houses.flatMap((h) => h.residents.map((r, i) => new Resident(sim, r, i)));
  sim.npcs.push(...residents, ...ctx.houses.flatMap((h) => h.guards.map((g) => (g.kind === 'dog' ? new Dog(sim, g) : new Guard(sim, g)))));
  const placed = new Map<Npc, string>();
  for (const n of sim.npcs) ctx.view.add(n.rig.group, 0, null);
  for (const r of residents) blanketFor(r);
  const security = new Security(sim), recon = new Recon(sim, security, residents), fx = new Effects(sim);
  police.prepare(); fx.prepare(sim.npcs);

  /** Ease people apart when they share a spot, without pushing anyone into a wall. */
  const separate = (dt: number) => {
    for (const a of sim.npcs) {
      if (!a.present) continue;
      let px = 0, pz = 0;
      if (!a.seated) for (const b of sim.npcs) if (b !== a && b.present && b.level === a.level && !b.seated) { const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz); if (d < 0.62) { const k = (0.62 - d) * 0.5; px += (d > 0.02 ? dx / d : a.id < b.id ? 1 : -1) * k; pz += (d > 0.02 ? dz / d : 0) * k; } }
      if ((px || pz) && ctx.world.hits(a.x + px, a.z + pz, a.level, 0.2)) { px = 0; pz = 0; }
      const e = 1 - Math.exp(-dt * 7); a.ox += (px - a.ox) * e; a.oz += (pz - a.oz) * e;
    }
  };
  const animate = (dt: number) => {
    for (const n of sim.npcs) {
      const g = n.rig.group; if (!n.present) { g.visible = false; placed.delete(n); continue; }
      const key = `${ctx.world.houseAt(n.x, n.z, n.level)?.id ?? ''}/${n.level}`;
      if (placed.get(n) !== key) { placed.set(n, key); g.visible = true; ctx.view.setLevel(g, n.level, ctx.world.houseAt(n.x, n.z, n.level)?.id ?? null); }
      n.animate(dt);
    }
    police.animate(dt); security.animate(); fx.animate(dt);
  };
  const reset = () => {
    for (const l of ctx.lights.all) if (l.kind === 'room') l.on = false;
    police.reset(); sim.reset(); for (const n of sim.npcs) n.reset(); security.reset(); recon.reset(); fx.reset(); placed.clear(); sim.tendNightLamps();
  };
  reset();

  return {
    npcs: sim.npcs, cctv: security.cameras,
    get policeCars() { return police.cars.filter((c) => c.active && c.group.visible); },
    jamCamera: (id, s) => security.jam(id, s),
    callPolice: (houseId, reason) => { const p = ctx.state.player; police.call(houseId, reason, { x: p.x, z: p.z, level: p.level }); },
    tripAlarm: (houseId, reason) => security.trip(houseId, reason),
    reset,
    update(dt) {
      const total = dt * Math.max(1, ctx.state.timeScale), n = Math.max(1, Math.ceil(total / SLICE));
      sim.routesLeft = Math.max(2, Math.min(10, n * 2));
      sim.updateExposure(dt);
      let left = total;
      for (let i = 0; i < n && left > 1e-6; i++) {
        // Trouble drops the clock back to normal speed part-way through a frame.
        const s = ctx.state.timeScale > 1 || total === dt ? total / n : Math.min(left, dt / n); left -= total / n; sim.now += s;
        for (const a of [...sim.npcs]) a.step(s);
        police.step(s); security.step(s);
      }
      sim.tendNightLamps();
      recon.step(dt); separate(dt); animate(dt);
    },
  };
}
