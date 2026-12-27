import * as THREE from 'three';
import { vi } from 'vitest';
import { createAi } from '../src/ai';
import { Mover, buildRoute } from '../src/ai/nav';
import type { Npc } from '../src/ai/npc';
import { blockAt, onDuty } from '../src/ai/schedule';
import { daylight } from '../src/core/clock';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { angleDiff, sightReach } from '../src/ai/perception';
import { Lights } from '../src/core/lights';
import { makeNoise } from '../src/core/noise';
import { freshState } from '../src/core/state';
import type { Furniture, GameEvents, House, HouseId, Loot, Opening, Spot, Surface } from '../src/core/types';
import { WorldModel } from '../src/core/world';
import { HOUSES, houseById } from '../src/data/compile';
import { ITEMS } from '../src/data/items';
import { BREAKER_SECONDS, JAM, METHODS, NOISE } from '../src/heist/rules';

/** Mulberry32: small, fast, and the same everywhere. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface Player {
  name: string;
  /** Picks the hour from the household's schedule instead of at random. */
  recon: boolean;
  /** Owns and uses breakers, jammer, glass cutter, pro picks, soft shoes. */
  tools: boolean;
  /** Share of the way walked crouched once on the property. */
  crouch: number;
  sprint: boolean;
  crowbar: boolean;
  /** Certainty in a watcher that makes them drop everything and get out of sight; 1 is never. */
  nerve: number;
  /** Chance of slipping a pin on each lock. */
  slip: number;
  takes: number;
}
export const PLAYERS = {
  careful: { name: 'careful', recon: true, tools: true, crouch: 1, sprint: false, crowbar: false, nerve: 0.12, slip: 0.15, takes: 5 },
  /** Same patience, starting kit, no homework. */
  unprepared: { name: 'unprepared', recon: false, tools: false, crouch: 1, sprint: false, crowbar: false, nerve: 0.12, slip: 0.3, takes: 5 },
  average: { name: 'average', recon: false, tools: false, crouch: 0.6, sprint: false, crowbar: false, nerve: 0.4, slip: 0.45, takes: 5 },
  reckless: { name: 'reckless', recon: false, tools: false, crouch: 0, sprint: true, crowbar: true, nerve: 1, slip: 0, takes: 8 },
} satisfies Record<string, Player>;

export type Outcome = 'clean' | 'reported' | 'caught' | 'empty';
export interface Heist { outcome: Outcome; hour: number; seconds: number; loot: number; why: string }

const STEP_NOISE: Record<Surface, number> = { grass: 1.6, carpet: 1.2, dirt: 2, concrete: 3, asphalt: 3, tile: 4.2, hardwood: 4.6, gravel: 7.5 };
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Quietest hour for the job: fewest people up and about, then fewest on duty, then the dark. */
function bestHour(h: House) {
  let best = 0, bs = Infinity;
  for (let t = 0; t < 24; t += 0.5) {
    let s = daylight(t * 60) * 0.7;
    for (let q = t; q < t + 2.6; q += 0.5) {
      for (const r of h.residents) { const b = blockAt(r, (q % 24) * 60); s += !b.spot ? 0 : b.activity === 'sleep' ? 0.9 : 4; }
      for (const g of h.guards) if (g.kind === 'guard' && onDuty(g, (q % 24) * 60)) s += 0.6 + daylight(q * 60) * 3;
    }
    if (s < bs) { bs = s; best = t; }
  }
  return best;
}

/** Plays one burglary against the real AI: real routes, real noise, real sight. The seed also decides Math.random. */
export function heist(id: HouseId, who: Player, seed: number, forceHour?: number, trace?: (line: string) => void): Heist {
  // Three.js draws mesh UUIDs from Math.random, and meshes are cached on first use, so it gets dice of its own.
  const rnd = seeded(seed), other = seeded(~seed);
  vi.spyOn(Math, 'random').mockImplementation(() => (new Error().stack!.split('\n', 5).some((l) => l.includes('/three/')) ? other() : rnd()));
  for (const h of HOUSES) for (const o of h.openings) { o.open = o.kind === 'arch'; o.broken = false; o.locked = o.lock.type !== 'none'; }
  const house = houseById[id], state = freshState(), world = new WorldModel(HOUSES), bus = new EventBus();
  for (const f of house.furniture) f.opened = false; for (const l of house.loot) l.taken = false;
  const hour = forceHour ?? (who.recon ? (bestHour(house) + rnd() * 0.4) % 24 : who.name === 'unprepared' ? (21 + rnd() * 7) % 24 : (18.5 + rnd() * 9.5) % 24);
  state.mode = 'playing'; state.time = hour * 60; const p = state.player;
  const side = Math.sign(house.center.z) || 1, van: Spot = id === 'h106' ? { x: -40, z: 0, level: 0 } : { x: house.center.x - 8, z: side * 3, level: 0 };
  Object.assign(p, { ...van, y: 0 });
  const ctx = {
    scene: new THREE.Scene(), state, world, bus, houses: [house], lights: new Lights(world, [house], state),
    view: { add() {}, setLevel() {}, remove() {}, project: () => ({ x: 0, y: 0, visible: false }) }, audio: { play() {}, loop() {} },
  } as unknown as GameContext;
  let why = '', reported = false, caught = false;
  bus.on('policeCalled' as keyof GameEvents, ((e: { reason: string }) => { reported = true; why ||= `${e.reason} at ${Math.round(t)}s (${(p.x - house.center.x).toFixed(1)}, ${(p.z - house.center.z).toFixed(1)}, ${p.level})`; }) as never);
  bus.on('playerCaught', (e) => { caught = true; why += ` caught by ${e.by}`; });
  const ai = createAi(ctx), npcs = ai.npcs as Npc[], DT = 1 / 15;
  let lag = 0, t = 0, stride = 0, taken = 0;
  const over = () => caught || t > 900;
  const noise = (kind: Parameters<typeof makeNoise>[1], r: number, at: { x: number; z: number } = p) => makeNoise(ctx, kind, at.x, at.z, p.level, r);
  const tick = () => { if (trace && Math.floor(t) !== Math.floor(t + DT)) trace(`${Math.round(t)} me ${(p.x - house.center.x).toFixed(1)},${(p.z - house.center.z).toFixed(1)},${p.level} c${+p.crouch} v${p.visibility.toFixed(2)} n${taken} | ${npcs.filter((n) => n.present).map((n) => `${n.id.slice(5)} ${n.mode}${n.asleep ? ' zz' : ''} ${(n.x - house.center.x).toFixed(1)},${(n.z - house.center.z).toFixed(1)},${n.level} d${n.detect.toFixed(2)}`).join(' | ')}`); t += DT; state.time += DT; ai.update(DT); };
  const pause = (s: number) => { p.speed = 0; for (let k = 0; k < s && !over(); k += DT) { tick(); } };
  const doorNoise = () => noise('door', who.sprint ? METHODS.free.noise * 1.4 : METHODS.free.noise * (p.crouch ? 0.6 : 1));
  const legs = new Mover(world, {
    open: (o) => {
      if (o.locked) { if (o.kind !== 'gate' && !world.houseAt(p.x, p.z, p.level)) return false; o.locked = false; lag = o.kind === 'gate' ? (who.crowbar ? 0.6 : 5) : 0.4; if (o.kind === 'gate' && who.crowbar) noise('crowbar', METHODS.force.noise); }
      o.open = true; doorNoise(); bus.emit('openingChanged', { opening: o, by: 'player', how: 'open' }); return true; },
    shut: (o) => who.nerve < 0.2 && o.kind !== 'arch' && !o.broken, close: (o) => { o.open = false; doorNoise(); bus.emit('openingChanged', { opening: o, by: 'player', how: 'close' }); },
  });
  /** A patrol close by with a clear view, whether or not it is looking this way yet. */
  const patrol = () => (who.nerve < 0.2 ? npcs.find((n) => n.present && n.kind === 'guard' && n.level === p.level && flat(n, p) < 11 && world.see(n.x, n.z, n.eye, p.x, p.z, 0.72, n.level)) : undefined);
  const danger = () => !!patrol() || npcs.some((n) => n.present && n.detect > who.nerve && n.state !== 'alert') || npcs.some((n) => n.present && n.state !== 'routine' && who.nerve < 0.2 && n.level === p.level && flat(n, p) < 9);
  /** Someone's drawn vision cone, or a camera's, lies across this spot. */
  const watched = (x: number, z: number) =>
    ai.cctv.some((c) => { const d = c.def, g = Math.hypot(d.x - x, d.z - z); return c.active && d.level === p.level && g < d.range + 0.3 && Math.abs(angleDiff(Math.atan2(x - d.x, z - d.z), c.yaw)) < d.fov / 2 + 0.16 && world.see(d.x + Math.sin(d.yaw) * 0.15, d.z + Math.cos(d.yaw) * 0.15, 2.4, x, z, 0.75, d.level); }) ||
    npcs.some((n) => { const g = Math.hypot(n.x - x, n.z - z); return n.present && !n.asleep && n.level === p.level && g < sightReach(n.range, Math.max(0.12, p.visibility)) * 0.95 && Math.abs(angleDiff(Math.atan2(x - n.x, z - n.z), n.yaw)) < n.fov / 2 + 0.15 && world.see(n.x, n.z, n.eye, x, z, 0.72, n.level); });
  let patience = 0;
  const jam = () => {
    if (!who.tools || t < jamAt) return;
    const c = ai.cctv.filter((k) => k.active && k.jammedFor <= 0 && k.def.level === p.level && flat(k.def, p) < JAM.range).sort((a, b) => flat(a.def, p) - flat(b.def, p))[0];
    if (c) { ai.jamCamera(c.def.id, JAM.seconds); jamAt = t + JAM.cooldown; }
  };
  let jamAt = 0, fleeing = false;
  const passable = (any: boolean) => { const indoors = !!world.houseAt(p.x, p.z, p.level); return (o: Opening) => o.kind !== 'vault' && o.kind !== 'garage' && (o.open || o.broken || !o.locked || (any && (indoors || o.kind === 'gate'))); };
  /** Walk there. False when something went wrong on the way. */
  const go = (to: Spot, any = false): boolean => {
    const r = buildRoute(world, { x: p.x, z: p.z, level: p.level }, to, passable(any));
    if (!r) return false;
    legs.place({ x: p.x, z: p.z, level: p.level }, p.yaw); legs.follow(r);
    let done = false, stuck = 0;
    while (!done && !over()) {
      const lot = world.lotAt(p.x, p.z)?.id === id || !!world.houseAt(p.x, p.z, p.level);
      p.crouch = lot && !fleeing && rnd() < 2 ? (Math.sin(t * 0.7) * 0.5 + 0.5) < who.crouch : false;
      p.sprint = who.sprint || fleeing;
      jam();
      if (!fleeing && who.nerve < 1 && danger()) { lieLow(); if (fleeing) return false; legs.place({ x: p.x, z: p.z, level: p.level }, p.yaw); const again = buildRoute(world, { x: p.x, z: p.z, level: p.level }, to, passable(any)); if (!again) return false; legs.follow(again); }
      // The patient wait at the edge of a cone until it has swept past.
      patience = Math.max(0, patience - DT * 0.3);
      if (who.nerve < 0.2 && !fleeing && lot && patience < 14 && watched(p.x + Math.sin(p.yaw) * 0.9, p.z + Math.cos(p.yaw) * 0.9) && !watched(p.x, p.z)) { patience += DT * 1.3; p.speed = 0; p.crouch = true; tick(); continue; }
      const x = p.x, z = p.z; done = legs.advance(DT, p.crouch ? 1.35 : p.sprint ? 4.9 : 2.6);
      p.x = legs.x; p.z = legs.z; p.y = legs.y; p.level = legs.level; p.yaw = legs.yaw;
      const moved = Math.hypot(p.x - x, p.z - z); p.speed = moved / DT; stride += moved;
      if (stride > (p.sprint ? 1.25 : p.crouch ? 0.6 : 0.8)) { stride = 0; noise('footstep', STEP_NOISE[world.surfaceAt(p.x, p.z, p.level)] * (p.crouch ? 0.4 : p.sprint ? 2.1 : 1) * (who.tools ? 0.6 : 1)); }
      if (lag > 0) { const s = lag; lag = 0; pause(s); }
      if (!legs.route && !done) return false;
      if (moved < 0.001 && (stuck += DT) > 6) return false; else if (moved > 0.001) stuck = 0;
      tick();
    }
    p.speed = 0; return !over();
  };
  /** Freeze, or slip into the nearest hiding place, until it is quiet again; run when that fails. */
  const lieLow = () => {
    p.speed = 0; p.crouch = true;
    const near = patrol(), seen = !!near || npcs.some((n) => n.present && n.sees), f = world.houseAt(p.x, p.z, p.level) || seen ? house.furniture.filter((q) => q.spec.hide && q.level === p.level && flat(q, p) < 5).sort((a, b) => flat(a, p) - flat(b, p))[0] : null;
    if (f && (!seen || (near && !near.sees && near.detect < 0.1 && flat(f, p) < 2.5))) { const back = { x: p.x, z: p.z }; p.hiddenIn = f.id; p.x = f.x; p.z = f.z; for (let k = 0, calm = 0; k < 70 && calm < 5 && !over(); k += DT) { tick(); calm = npcs.every((n) => !n.present || n.state === 'routine') ? calm + DT : 0; } p.hiddenIn = null; Object.assign(p, back); return; }
    if (seen) {
      // Step back out of the line of sight, the way the player came.
      const from = near ?? npcs.filter((n) => n.sees).sort((a, b) => flat(a, p) - flat(b, p))[0];
      let best: Spot | null = null, bd = Infinity;
      for (let a = 0; a < 12; a++) for (const d of [1.2, 2.2, 3.4]) { const x = p.x + Math.sin(a * 0.524) * d, z = p.z + Math.cos(a * 0.524) * d; if (world.walkable(x, z, p.level) && world.see(p.x, p.z, 0.4, x, z, 0.4, p.level) && !world.see(from.x, from.z, 1.6, x, z, 0.72, p.level) && d < bd) { bd = d; best = { x, z, level: p.level }; } }
      if (best) for (let k = 0; k < 3 && flat(p, best) > 0.15 && !over(); k += DT) { const g = flat(p, best), s = Math.min(1, (2.2 * DT) / g), m = world.move(p.x, p.z, p.level, (best.x - p.x) * s, (best.z - p.z) * s); p.x = m.x; p.z = m.z; p.speed = 2.2; tick(); }
    }
    p.speed = 0;
    for (let k = 0, calm = 0; k < 45 && calm < 2 && !over(); k += DT) { tick(); calm = danger() ? 0 : calm + DT; if (npcs.some((n) => n.present && n.state === 'alert')) { fleeing = true; return; } }
  };
  const cutPower = () => { for (const b of house.breakers.slice(0, 1)) { const s = world.nearestWalkable(b.x + Math.sin(b.yaw) * 0.65, b.z + Math.cos(b.yaw) * 0.65, 0, 2); if (!s || !go(s, true)) continue; pause(1.1); state.houses[id].powerOff[b.power] = BREAKER_SECONDS; noise('breaker', NOISE.breaker); bus.emit('powerChanged', { houseId: id, power: b.power, on: false }); } };
  /** Walk up to a way in and get through it by the quietest means owned. */
  const enter = (o: Opening): boolean => {
    const nx = o.axis === 'x' ? 0 : 1, nz = 1 - nx, s = world.houseAt(o.x + nx * 0.7, o.z + nz * 0.7, 0) ? -1 : 1;
    const out = world.nearestWalkable(o.x + nx * 0.6 * s, o.z + nz * 0.6 * s, 0, 1.2), into = world.nearestWalkable(o.x - nx * 0.7 * s, o.z - nz * 0.7 * s, 0, 1.4);
    if (!out || !into || world.houseAt(out.x, out.z, 0) || !world.findPath(into, world.nearestWalkable(house.loot[0].x, house.loot[0].z, house.loot[0].level) ?? into, (q) => !q.exterior && q.kind !== 'vault') || !go(out, true)) return false;
    let how: 'open' | 'break' | 'cut' = 'open';
    if (o.locked) {
      if (who.crowbar) { pause(0.6); noise(o.kind === 'door' ? 'crowbar' : 'glass', METHODS[o.kind === 'door' ? 'force' : 'smash'].noise); how = 'break'; }
      else if (o.kind === 'window') { pause(7); noise('glass', METHODS.cut.noise); how = 'cut'; }
      else { pause(3 + o.lock.tier * 2.5); while (rnd() < who.slip && !over()) { noise('pick_fail', who.tools ? NOISE.pickFailPro : NOISE.pickFail); pause(3); } }
      if (danger() && who.nerve < 1) lieLow();
    }
    if (over() || fleeing) return false;
    o.locked = false; if (how !== 'open') o.broken = true; if (o.kind !== 'window' || how === 'open') o.open = true;
    doorNoise(); bus.emit('openingChanged', { opening: o, by: 'player', how });
    if (o.kind === 'window') noise('footstep', NOISE.climb);
    pause(0.6); Object.assign(p, { x: into.x, z: into.z, level: into.level, y: into.level * 3 });
    if (o.kind !== 'window' && how === 'open' && who.nerve < 0.2) { o.open = false; bus.emit('openingChanged', { opening: o, by: 'player', how: 'close' }); }
    return !over();
  };
  const waysIn = house.openings.filter((o) => o.exterior && o.level === 0 && (o.kind === 'door' || o.kind === 'window' && (!o.locked || who.tools || who.crowbar)));
  const eyes = (o: { x: number; z: number }) => npcs.filter((n) => n.present && !n.asleep && n.kind !== 'dog').reduce((s, n) => s + Math.max(0, 14 - flat(n, o)), 0) + (house.alarm && who.tools ? flat(o, house.alarm) * 0.5 : 0);
  const loud = (o: Opening) => (o.kind === 'window' && o.locked ? 2 : 0) + (o.locked ? 1 : 0);
  waysIn.sort((a, b) => (who.nerve < 0.2 ? eyes(a) + loud(a) - eyes(b) - loud(b) : flat(a, van) - flat(b, van) + (who.crowbar ? 0 : 6 * (loud(a) - loud(b)))));

  // With the grounds dark, the best way in is the nearest one nobody is near.
  const awkward = (o: Opening) => eyes(o) * 0.6 + loud(o) * 2 + flat(o, p) * 0.3 + (house.alarm && state.houses[id].alarmArmed ? flat(o, house.alarm) * 1.6 : 0);
  const approach = () => waysIn.sort((a, b) => awkward(a) - awkward(b));
  /** Watch the patrols from across the street until they leave a way in clear, walk included. */
  const scout = () => {
    const guards = npcs.filter((n) => n.present && n.kind === 'guard'); if (!guards.length || !who.recon) return;
    const lanes = new Map(waysIn.map((o) => [o, (buildRoute(world, { x: p.x, z: p.z, level: p.level }, world.nearestWalkable(o.x, o.z, 0) ?? p, passable(true)))] as const));
    for (let k = 0; k < 150 && !over(); k += DT) {
      const gap = (o: Opening) => { const r = lanes.get(o); if (!r) return -1; let d = Infinity; for (const g of guards) { d = Math.min(d, flat(g, o)); for (let i = 0; i < r.x.length; i += 6) if (world.lotAt(r.x[i], r.z[i])) d = Math.min(d, Math.hypot(g.x - r.x[i], g.z - r.z[i])); } return d; };
      const o = [...waysIn].sort((a, b) => gap(b) - awkward(b) * 0.15 - gap(a) + awkward(a) * 0.15)[0];
      if (gap(o) > 13 - k * 0.06) { waysIn.splice(waysIn.indexOf(o), 1); waysIn.unshift(o); return; }
      p.speed = 0; tick();
    }
  };
  const wired = (l: Loot) => house.lasers.some((z) => z.level === l.level && ctx.lights.powered(id, z.power) && flat({ x: (z.x0 + z.x1) / 2, z: (z.z0 + z.z1) / 2 }, l) < 5.5);
  const work = () => {
    if (house.guards.some((g) => g.kind === 'dog') && who.tools) waysIn.sort((a, b) => b.z * side * -1 - a.z * side * -1);
    if (who.tools && house.cctv.length) { if (!npcs.some((n) => n.present && n.kind === 'guard')) cutPower(); approach(); scout(); }
    if (fleeing || over()) return;
    let inside = false; for (const o of waysIn.slice(0, 4)) { if (enter(o)) { inside = true; break; } if (fleeing || over()) return; }
    if (!inside) return;
    const a = house.alarm; if (a && state.houses[id].alarmArmed && !who.crowbar) { const s = world.nearestWalkable(a.x + Math.sin(a.yaw) * 0.6, a.z + Math.cos(a.yaw) * 0.6, a.level, 1.6); if (s && go(s)) { for (let tries = 0; tries < 2 && state.houses[id].alarmArmed && !state.houses[id].alarmTripped && !over(); tries++) { pause(4 + a.tier * 1.2 + (who.tools ? 0 : 3)); if (state.houses[id].alarmArmed && !state.houses[id].alarmTripped && rnd() > who.slip * 0.4) { state.houses[id].alarmArmed = false; state.houses[id].entryDelay = null; bus.emit('alarmDisarmed', { houseId: id }); } } } }
    const near = (l: Loot): Spot | null => { const f = l.container ? world.furniture.get(l.container) as Furniture : null, r = f ? f.spec.d / 2 + 0.45 : 0; return world.nearestWalkable(f ? f.x + Math.sin(f.yaw) * r : l.x, f ? f.z + Math.cos(f.yaw) * r : l.z, l.level, 1.6); };
    const sleepers = () => npcs.filter((n) => n.present && n.kind === 'resident');
    let left = house.loot.filter((l) => !ITEMS[l.item].heavy && ITEMS[l.item].category !== 'key' && ITEMS[l.item].category !== 'vehicle' && (!l.container || world.furniture.get(l.container)!.spec.container === 'search'));
    // The careful go for value and stay out of occupied rooms while they can.
    const cost = (l: Loot) => flat(l, p) + (l.level === p.level ? 0 : 10) + (who.nerve < 1 ? sleepers().reduce((s, n) => s + (n.level === l.level && flat(n, l) < 5 ? (n.asleep ? 7 : 30) : 0), 0) : 0) - (who.recon ? Math.min(10, ITEMS[l.item].value / 150) : 0);
    while (left.length && taken < who.takes && !fleeing && !over()) {
      if (who.recon) left = left.filter((l) => !wired(l)); if (!left.length) break;
      left.sort((x, y) => cost(x) - cost(y)); const l = left.shift()!; if (who.nerve < 0.2 && cost(l) > 34 && taken > 0) break;
      const s = near(l); if (!s || !go(s)) continue;
      if (l.container) { const f = world.furniture.get(l.container)!; if (!f.opened) { for (let k = 0; k < 2; k++) { pause(0.7); noise('search', NOISE.search * (p.crouch ? 0.7 : 1)); } f.opened = true; bus.emit('containerOpened', { furniture: f }); } }
      pause(who.sprint ? 1.2 : 2.2);
      if (over()) return;
      l.taken = true; taken++; bus.emit('lootTaken', { loot: l });
      if (reported && who.nerve < 1) fleeing = true;
    }
  };
  work();
  if (!over()) { fleeing ||= reported; if (!go(van, true) && !over()) { fleeing = true; go(van, true); } }
  return { outcome: caught ? 'caught' : reported ? 'reported' : taken ? 'clean' : 'empty', hour: Math.round(hour * 10) / 10, seconds: Math.round(t), loot: taken, why };
}
