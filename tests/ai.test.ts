import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { SPECS, collide, drive, pushFromBody, restingMotion } from '../src/heist/vehicles/physics';
import { createAi } from '../src/ai';
import { Cruiser } from '../src/ai/cruiser';
import type { Npc } from '../src/ai/npc';
import { createCharacter } from '../src/characters';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { Lights } from '../src/core/lights';
import { makeNoise } from '../src/core/noise';
import { freshState } from '../src/core/state';
import type { GameEvents } from '../src/core/types';
import { WorldModel } from '../src/core/world';
import { HOUSES, houseById } from '../src/data/compile';

/** The real AI on the real world, with rendering and the other subsystems stubbed out. */
function rig(hour: number) {
  for (const h of HOUSES) for (const o of h.openings) { o.open = o.kind === 'arch'; o.broken = false; o.locked = o.lock.type !== 'none'; }
  const state = freshState(), world = new WorldModel(HOUSES), bus = new EventBus(), log: string[] = [];
  state.mode = 'playing'; state.time = hour * 60; Object.assign(state.player, { x: 100, z: 20 });
  const ctx = {
    scene: new THREE.Scene(), state, world, bus, houses: HOUSES, lights: new Lights(world, HOUSES, state), createCharacter,
    view: { add() {}, setLevel() {}, remove() {}, project: () => ({ x: 0, y: 0, visible: false }) }, audio: { play() {}, loop() {} },
  } as unknown as GameContext;
  for (const k of ['playerCaught', 'policeCalled', 'alarmTripped', 'playerSpotted', 'laserTripped', 'policePhase'] as (keyof GameEvents)[]) bus.on(k, () => log.push(k));
  const ai = createAi(ctx);
  const run = (seconds: number, each?: (t: number) => void, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) { state.time += dt * state.timeScale; each?.(t); ai.update(dt); } };
  const put = (x: number, z: number, level: 0 | 1 = 0, more = {}) => Object.assign(state.player, { x, z, level, y: level * 3, ...more });
  return { ctx, state, world, bus, ai, run, put, log, npc: (id: string) => ai.npcs.find((n) => n.id === id) as Npc };
}
const vanish = { x: 100, z: 20 };

describe('daily life', () => {
  for (const scale of [1, 10, 60]) it(`keeps everyone on schedule and out of the walls at ${scale}x`, () => {
    const g = rig(4), bad = new Set<string>(), last = new Map<string, { x: number; z: number }>();
    const spots = new Map<string, Set<string>>();
    const span = scale === 1 ? 240 : (20 * 60) / scale;
    g.run(span, () => {
      g.state.timeScale = scale;
      for (const n of g.ai.npcs as Npc[]) {
        if (!n.present) { last.delete(n.id); continue; }
        const p = last.get(n.id); last.set(n.id, { x: n.x, z: n.z });
        if (p && scale === 1 && Math.hypot(p.x - n.x, p.z - n.z) > 0.2) bad.add(`${n.name} jumped ${Math.hypot(p.x - n.x, p.z - n.z).toFixed(2)} at ${n.x.toFixed(1)},${n.z.toFixed(1)},${n.level} (${n.mode})`);
        if (!n.seated && !g.world.stairT(n.x, n.z) && !(n as unknown as { seat: unknown }).seat && g.world.hits(n.x, n.z, n.level, 0.12)) bad.add(`${n.name} inside something at ${n.x.toFixed(1)},${n.z.toFixed(1)},${n.level}`);
        (spots.get(n.id) ?? spots.set(n.id, new Set()).get(n.id)!).add(n.activity);
      }
    });
    expect([...bad]).toEqual([]);
    if (scale > 1) for (const h of HOUSES) for (const r of h.residents) expect([r.name, spots.get(r.id)?.size ?? 0]).toEqual([r.name, expect.toSatisfy((v: number) => v >= 3)]);
  });
  it('places people by the clock on reset', () => {
    const g = rig(2), edith = g.npc('h101.p0');
    expect([edith.asleep, edith.present]).toEqual([true, true]);
    g.state.time = 12 * 60; g.ai.reset(); expect(edith.state).toBe('away');
    g.state.time = 20 * 60; g.ai.reset(); expect([edith.state, edith.activity]).toEqual(['routine', 'Watching TV']);
    expect(g.ctx.lights.room('h101.living')!.on).toBe(true);
  });
});

describe('stealth', () => {
  let g: ReturnType<typeof rig>;
  beforeEach(() => { g = rig(20); });
  const inFront = (n: Npc, d: number) => { for (let k = d; k > 0.6; k -= 0.2) for (const a of [0, 0.3, -0.3, 0.5, -0.5]) { const x = n.x + Math.sin(n.yaw + a) * k, z = n.z + Math.cos(n.yaw + a) * k; if (!g.world.hits(x, z, n.level, 0.3)) return { x, z }; } throw new Error('no room'); };

  it('spots a player standing in a lit room, who then gets reported', () => {
    const n = g.npc('h101.p0'), p = inFront(n, 2.4);
    g.put(p.x, p.z); g.run(3); expect(g.log).toContain('playerSpotted');
    g.run(12, () => { const r = g.world.nearestWalkable(n.x + 2, n.z, 0); if (r) g.put(r.x, r.z); });
    expect(g.log).toContain('policeCalled'); expect(g.state.police.phase).toBe('countdown');
  });
  it('is not hidden by a flashlight beam that is also in view', () => {
    const n = g.npc('h101.p0'), p = inFront(n, 2.4);
    g.put(p.x, p.z, 0, { flashlight: true, yaw: Math.atan2(n.x - p.x, n.z - p.z) }); g.run(4); expect(g.log).toContain('playerSpotted');
  });
  it('drops the call when the player gets out of sight in time', () => {
    const n = g.npc('h101.p0'), p = inFront(n, 2.4);
    g.put(p.x, p.z); g.run(5, () => { if (g.log.includes('playerSpotted')) g.put(vanish.x, vanish.z); });
    g.run(15); expect(g.log).toContain('playerSpotted'); expect(g.log).not.toContain('policeCalled');
  });
  it('leaves a sleeper undisturbed by a quiet visitor but not by a crowbar', () => {
    g.state.time = 60; g.ai.reset();
    const n = g.npc('h101.p0'), bed = houseById.h101.rooms.find((r) => r.id === 'h101.bedroom')!;
    g.put((bed.x0 + bed.x1) / 2, (bed.z0 + bed.z1) / 2, 0, { crouch: true });
    g.run(10, (t) => { if (Math.floor(t * 30) % 30 === 0) makeNoise(g.ctx, 'footstep', g.state.player.x, g.state.player.z, 0, 0.5); });
    expect([n.asleep, n.state]).toEqual([true, 'routine']);
    makeNoise(g.ctx, 'crowbar', g.state.player.x, g.state.player.z, 0, 16); g.run(0.2); expect([n.asleep, n.state]).toEqual([false, 'suspicious']);
  });
  it('makes a crouched player by a bush at night nearly invisible', () => {
    g.state.time = 60; g.ai.reset(); const b = houseById.h104.furniture.filter((f) => f.type === 'bush').map((f) => ({ f, l: g.ctx.lights.at(f.x, f.z, 0) })).sort((p, q) => p.l - q.l)[0].f;
    g.put(b.x + 0.7, b.z, 0, { crouch: true }); g.run(1); expect(g.state.player.visibility).toBeLessThan(0.06);
  });
  it('keeps a hidden player safe unless someone watched them climb in', () => {
    const n = g.npc('h101.p0'), p = inFront(n, 2.4);
    g.put(p.x, p.z, 0, { hiddenIn: 'h101.f0' }); g.run(4); expect(g.log).not.toContain('playerSpotted');
  });
  it('keeps the dog out when a door is shut in its face', () => {
    g = rig(1); const dog = g.ai.npcs.find((n) => n.kind === 'dog') as Npc, door = houseById.h104.openings.filter((o) => o.exterior && o.level === 0 && (o.kind === 'door' || o.kind === 'glassdoor')).sort((p, q) => Math.hypot(p.x - dog.x, p.z - dog.z) - Math.hypot(q.x - dog.x, q.z - dog.z))[0];
    const nx = door.axis === 'x' ? 0 : 1, nz = 1 - nx, side = (s: number) => ({ x: door.x + nx * s, z: door.z + nz * s, level: 0 as const }), out = g.world.houseAt(side(1).x, side(1).z, 0) ? -1 : 1;
    door.open = true; dog.mover.place(side(out * 1.6)); dog.go(side(-out * 1.6), 1); const walk = dog as unknown as { travel(dt: number): boolean };
    for (let i = 0; i < 4; i++) { g.ai.update(0); walk.travel(1 / 30); }
    expect(dog.mover.route).not.toBeNull(); door.open = false; for (let i = 0; i < 90; i++) { g.ai.update(0); walk.travel(1 / 30); }
    expect(door.open).toBe(false); expect(g.world.houseAt(dog.x, dog.z, 0)).toBeNull();
  });
  it('finds an opened door, closes it and calms down', () => {
    const door = houseById.h101.openings.find((o) => o.kind === 'door' && o.exterior)!, n = g.npc('h101.p0');
    door.open = true; door.locked = false; g.bus.emit('openingChanged', { opening: door, by: 'player', how: 'open' });
    n.suspect({ x: door.x, z: door.z - 0.8, level: 0 }); g.run(25); expect([door.open, door.locked, n.state]).toEqual([false, true, 'routine']);
  });
});

describe('household and guards', () => {
  it('does not let a guard in the garden spot an emptied drawer through the window', () => {
    const drawer = houseById.h106.furniture.find((f) => f.id === 'h106.f31')!;
    const reacts = (x: number) => {
      const g = rig(1), n = g.npc('h106.g1'); g.bus.emit('containerOpened', { furniture: drawer });
      for (let i = 0; i < 90 && n.state === 'routine'; i++) { n.mover.place({ x, z: drawer.z, level: 0 }, Math.atan2(drawer.x - x, 0)); g.run(1 / 30); }
      return n.state !== 'routine';
    };
    expect([reacts(drawer.x + 2.9), reacts(drawer.x - 2.9)]).toEqual([false, true]);
  });
  it('lights the room people are using before the street gets dark', () => {
    const g = rig(19.65); g.run(2);
    expect([g.ctx.lights.room('h102.living')!.on, g.ctx.lights.room('h102.dining')!.on]).toEqual([true, true]);
    g.state.time = 13 * 60; g.ai.reset(); expect(g.ctx.lights.all.filter((l) => l.kind === 'room' && l.on)).toEqual([]);
  });
  it('notices a missing television on coming home', () => {
    const g = rig(14.9), tv = houseById.h101.loot.find((l) => l.item === 'tv32' || l.item === 'tv65')!, n = g.npc('h101.p0');
    expect(n.present).toBe(false); g.bus.emit('lootTaken', { loot: tv }); g.run(120);
    expect(n.present).toBe(true); expect(g.log).toContain('policeCalled');
  });
  it('sends a housemate to look in on someone who was startled', () => {
    const g = rig(19.7), a = g.npc('h102.p0'), b = g.npc('h102.p1');
    a.suspect({ x: a.x + 1, z: a.z, level: 0 }); g.run(0.1); expect(b.mode).toBe('check'); g.run(45); expect([a.mode, b.mode]).toEqual(['routine', 'routine']);
  });
  it('has a second guard cover the first', () => {
    const g = rig(23), [a, b, c] = g.ai.npcs.filter((n) => n.houseId === 'h106' && n.kind === 'guard') as Npc[];
    a.suspect({ x: a.x + 2, z: a.z, level: a.level }); expect([b.mode, c.mode].filter((m) => m === 'cover').length).toBe(1);
  });
});

describe('security', () => {
  it('still draws a guard who first heard the alarm too faintly to act', () => {
    const g = rig(2), n = g.npc('h105.g0');
    const ring = (radius: number) => makeNoise(g.ctx, 'alarm', n.x + 0.5, n.z, n.level, radius, false), heard = () => (n as unknown as { heard: number }).heard;
    ring(0.6); expect([n.state, heard() > 0]).toEqual(['routine', true]);
    for (let k = 0; k < 4 && n.state === 'routine'; k++) { ring(30); g.run(0.5); }
    expect(n.state).not.toBe('routine');
  });
  it('trips an entry alarm unless it is disarmed first', () => {
    for (const disarm of [false, true]) {
      const g = rig(1), door = houseById.h103.openings.find((o) => o.kind === 'door' && o.exterior)!, s = g.state.houses.h103;
      g.state.time = 3 * 60; g.ai.reset(); g.run(1); expect(s.alarmArmed).toBe(true);
      door.open = true; g.bus.emit('openingChanged', { opening: door, by: 'player', how: 'open' }); expect(s.entryDelay).toBeGreaterThan(5);
      g.run(4); if (disarm) { s.alarmArmed = false; s.entryDelay = null; g.bus.emit('alarmDisarmed', { houseId: 'h103' }); }
      g.run(25); expect(g.log.includes('alarmTripped')).toBe(!disarm);
    }
  });
  it('blinds a camera while jammed or unpowered, and restores the power', () => {
    const g = rig(1), c = g.ai.cctv.find((k) => k.def.houseId === 'h103')!;
    g.ai.jamCamera(c.def.id, 5); g.run(1); expect(c.active).toBe(false); g.run(5); expect(c.active).toBe(true);
    g.state.houses.h103.powerOff.main = 6; g.bus.emit('powerChanged', { houseId: 'h103', power: 'main', on: false }); g.run(1); expect(c.active).toBe(false); g.run(7); expect(c.active).toBe(true);
    const d = c.def; g.put(d.x + Math.sin(d.yaw) * 5, d.z + Math.cos(d.yaw) * 5); g.run(12); expect(g.log.filter((k) => k === 'policeCalled').length).toBe(1);
  });
  it('lets a crouched player under a raised laser only', () => {
    const g = rig(1), l = houseById.h105.lasers[1], seen: boolean[] = [];
    for (let t = 0; t < 8; t++) { g.log.length = 0; g.ai.reset(); g.put((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2, 0, { crouch: true }); g.run(0.05); seen.push(g.log.includes('laserTripped')); g.put(vanish.x, vanish.z); g.run(0.8); }
    expect(new Set(seen).size).toBe(2);
  });
});

describe('surroundings', () => {
  it('lights the porch when someone walks up, not when they creep', () => {
    const g = rig(1), l = houseById.h102.lights.find((k) => k.kind === 'motion')!, w = g.world.nearestWalkable(l.x, l.z, 0)!;
    g.put(w.x, w.z, 0, { crouch: true, speed: 1.2 }); g.run(0.5); expect(l.on).toBe(false);
    g.put(w.x, w.z, 0, { crouch: false, speed: 2.2 }); g.run(0.5); expect(l.on).toBe(true);
    g.put(vanish.x, vanish.z, 0, { speed: 0 }); g.run(13); expect(l.on).toBe(false);
  });
  it('logs a routine block by peeking through the window, but not from across the lawn', () => {
    const g = rig(20), o = houseById.h101.openings.find((k) => k.id === 'h101.o9')!, known = g.state.houses.h101.recon;
    g.put(o.x, o.z + 8, 0, { crouch: true }); g.run(3); expect(known).toEqual([]);
    g.put(o.x, o.z + 0.8, 0, { crouch: true }); g.run(3); expect(known.length).toBe(1); expect(known[0]).toMatch(/^h101\.p0:/);
  });
  it('does not let officers find a player who hid unseen on another property', () => {
    const g = rig(1), h = houseById.h101; g.ai.callPolice('h103', 'test'); g.put(h.center.x, h.center.z, 0, { hiddenIn: 'h101.f0' });
    g.run(260, undefined, 1 / 20); expect(g.log).not.toContain('playerCaught'); expect(g.state.police.phase).toBe('none');
  });
});

describe('police', () => {
  it('arrive, search, seal the gate, give up and leave', () => {
    const g = rig(1), phases: string[] = []; let sealed = false, atGate = false;
    g.bus.on('policePhase', ({ phase }) => phases.push(phase));
    g.ai.callPolice('h103', 'test'); g.state.police.lastKnown = null;
    g.run(260, () => { if (g.state.police.roadblock && !sealed) { sealed = true; atGate = g.ai.policeCars.filter((c) => Math.abs(c.x - 86) < 5).length === 2; } }, 1 / 20);
    expect(phases).toEqual(['countdown', 'responding', 'searching', 'leaving', 'none']); expect([sealed, atGate]).toEqual([true, true]); expect(g.state.police.roadblock).toBe(false); expect(g.ai.policeCars.length).toBe(0);
  });
  it('leave time to drive out before the roadblock', () => {
    const g = rig(1); g.ai.callPolice('h101', 'test'); let t0 = 0; g.run(200, (t) => { if (!t0 && g.state.police.roadblock) t0 = t; }, 1 / 20); expect(t0).toBeGreaterThan(55);
  });
  it('catch a player standing in the open on the property', () => {
    const g = rig(1), h = houseById.h103; g.put(h.center.x, h.lot.z1 - 3); g.ai.callPolice('h103', 'test'); g.run(120, undefined, 1 / 20); expect(g.log).toContain('playerCaught');
  });
  it('reach the estate at the end of the road without driving off it', () => {
    const g = rig(1); const off = new Set<string>(); g.ai.callPolice('h106', 'test'); g.run(260, () => { for (const c of g.ai.policeCars) if (!g.world.onRoad(c.x, c.z, 0.6)) off.add(`${c.x.toFixed()},${c.z.toFixed(1)} ${g.state.police.phase}`); }, 1 / 20); expect([...off]).toEqual([]); expect(g.state.police.phase).toBe('none');
  });
  describe('meeting the van head-on', () => {
    /** Puts the occupied van in a responding cruiser's way, driven by the real vehicle physics. */
    const meet = (z: number, throttle: number, seconds: number) => {
      const g = rig(1), v = g.state.vehicles.van, m = restingMotion(69.6, z, Math.PI / 2), out = { x: 0, z: 0 }, spec = SPECS.van;
      g.state.player.vehicle = 'van'; g.ai.callPolice('h103', 'test');
      const res = { m, passed: false, arrived: 0, worst: 0 };
      const resolve = (x: number, z2: number, r: number, o: { x: number; z: number }) => { const w = g.world.move(x, z2, 0, 0, 0, r); o.x = w.x; o.z = w.z; for (const c of g.ai.policeCars) if (pushFromBody(c, SPECS.sports, o.x, o.z, r, out)) { o.x = out.x; o.z = out.z; } };
      const sync = () => { Object.assign(v, { x: m.x, z: m.z, yaw: m.yaw, speed: m.speed }); g.put(m.x, m.z); };
      sync();
      g.run(seconds, () => {
        const near = g.ai.policeCars.some((c) => Math.abs(c.x - m.x) < 9);
        const steer = Math.max(-1, Math.min(1, (m.yaw - Math.PI / 2) * -3));
        if (near || m.speed) { drive(m, spec, { throttle, steer: throttle ? steer : 0, handbrake: false }, 1 / 30, 0); collide(m, spec, resolve); }
        sync();
        for (const c of g.ai.policeCars) for (const k of [-1.4, 0, 1.4]) { const x = m.x + Math.sin(m.yaw) * k, z2 = m.z + Math.cos(m.yaw) * k; if (pushFromBody(c, SPECS.sports, x, z2, 0.8, out)) res.worst = Math.max(res.worst, Math.hypot(out.x - x, out.z - z2)); }
        res.arrived = g.ai.policeCars.filter((c) => c.x < m.x - 6).length;
        if (m.x > 80) res.passed = true;
      });
      return res;
    };
    for (const z of [-0.95, -0.5, 0, 0.5, 0.95]) {
      it(`gets by a van standing at z ${z}`, () => { const r = meet(z, 0, 80); expect(r.arrived).toBeGreaterThanOrEqual(2); expect(r.worst).toBeLessThan(0.15); });
      it(`makes way for a van pressing on at z ${z}`, () => { const r = meet(z, 0.5, 80); expect([r.passed, r.m.x > 80]).toEqual([true, true]); expect(r.worst).toBeLessThan(0.3); });
    }
    it('always comes to rest by a van at any angle, whichever side of it the stop is on', () => {
      const out = { x: 0, z: 0 }, stuck: string[] = [];
      for (const dir of [-1, 1]) for (const goal of [3, 6, 14, 40]) for (const z of [-1.6, -0.8, 0, 0.8, 1.6]) for (const yaw of [0, 0.4, 0.8, 1.57, 2.4]) {
        const c = new Cruiser(), van = { x: 30, z, yaw, r: 1.15, stop: true }; let worst = 0;
        c.place(30 - dir * 32, dir * 1.85, (dir * Math.PI) / 2);
        c.drive([{ x: 30 + dir * goal, z: dir * 1.85 }, { x: 30 + dir * (goal + 9), z: dir * 1.85 }], (dir * Math.PI) / 2, true);
        for (let k = 0; k < 80 * 30 && !c.arrived; k++) { c.step(1 / 30, [van]); for (const j of [-1.4, 0, 1.4]) { const x = 30 + Math.sin(yaw) * j, q = z + Math.cos(yaw) * j; if (pushFromBody(c, SPECS.sports, x, q, 0.8, out)) worst = Math.max(worst, Math.hypot(out.x - x, out.z - q)); } }
        if (!c.arrived || worst > 0.15) stuck.push(`${dir} ${goal} ${z} ${yaw}`);
      }
      expect(stuck).toEqual([]);
    });
    it('takes the time it needs to get round a van instead of parking in the middle of it', () => {
      const short: string[] = [];
      for (const z of [-0.95, -0.5, 0, 0.5, 0.95]) for (const wait of [0, 15, 20, 24]) {
        const c = new Cruiser(), van = { x: 30, z, yaw: Math.PI / 2, r: 1.15, stop: true };
        c.place(62, -1.85, -Math.PI / 2); c.drive([{ x: -20, z: -1.85 }, { x: -29, z: -1.85 }], -Math.PI / 2, true);
        // People on foot beside the van hold it up halfway, then step aside.
        for (let k = 0; k < 90 * 30 && !c.arrived; k++) c.step(1 / 30, k > 8 * 30 && k < wait * 30 ? [van, { x: 33, z: -3, r: 0.5, stop: true }, { x: 33, z: 3, r: 0.5, stop: true }] : [van]);
        if (c.x > -25) short.push(`${z} ${wait} parked at ${c.x.toFixed(1)}`);
      }
      expect(short).toEqual([]);
    });
    it('gives up on a van it cannot get past even when backing off takes it out of range', () => {
      const c = new Cruiser(), van = (x: number) => ({ x, z: 0, yaw: Math.PI / 2, r: 1.15, stop: true });
      c.place(62, -1.85, -Math.PI / 2); c.drive([{ x: -20, z: -1.85 }, { x: -29, z: -1.85 }], -Math.PI / 2, true);
      // The van closes the gap each time and retreats with the cruiser out of sight behind it.
      for (let k = 0; k < 120 * 30 && !c.arrived; k++) c.step(1 / 30, [van(c.speed < -0.5 ? c.x - 17 : c.x - 5.2)]);
      expect(c.arrived).toBe(true);
    });
  });
});
