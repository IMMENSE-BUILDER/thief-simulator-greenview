import { describe, expect, it } from 'vitest';
import { WorldModel } from '../src/core/world';
import type { GearId, HeldItem, ItemId } from '../src/core/types';
import { HOUSES } from '../src/data/compile';
import { FURNITURE } from '../src/data/furniture';
import { ITEMS } from '../src/data/items';
import { landing, windowPath } from '../src/heist/climb';
import { seatAll } from '../src/heist/layout';
import { CUT, GlassCutModel, HACK, HackModel, LockpickModel, SafeModel, seeded } from '../src/heist/minigames/models';
import { itemGeometry } from '../src/heist/props/items';
import { containerVerdict, openingVerdict, packBlocked, packUse, trunkSlots, trunkUse, type Kit } from '../src/heist/rules';
import { packBay, VAN_BAY } from '../src/heist/vehicles/packing';
import { collide, drive, pushFromBody, restingMotion, SPECS } from '../src/heist/vehicles/physics';

const world = new WorldModel(HOUSES);
const held = (item: ItemId, i = 0): HeldItem => ({ uid: `${item}${i}`, item, lootId: null, houseId: null });
const kit = (gear: GearId[], active: Kit['active'] = 'lockpick', extra: Partial<Kit> = {}): Kit => ({ gear, active, keycard: false, handsFull: false, ...extra });
const door = (tier: number, kind: 'door' | 'window' | 'glassdoor' | 'vault' = 'door', type: 'pins' | 'keypad' = 'pins') => ({ kind, locked: true, exterior: true, lock: { type, tier } });

describe('entry rules', () => {
  it('needs the right tool for each opening', () => {
    expect(openingVerdict({ ...door(1), locked: false }, false, kit([]))).toEqual({ method: 'free' });
    expect(openingVerdict(door(3), true, kit([]))).toEqual({ method: 'latch' });
    expect(openingVerdict(door(2), false, kit(['lockpick_basic']))).toEqual({ method: 'pick' });
    expect(openingVerdict(door(3), false, kit(['lockpick_basic']))).toHaveProperty('blocked');
    expect(openingVerdict(door(3), false, kit(['lockpick_basic', 'lockpick_pro']))).toEqual({ method: 'pick' });
    expect(openingVerdict(door(3), false, kit(['crowbar'], 'crowbar'))).toEqual({ method: 'force' });
    expect(openingVerdict(door(1, 'window'), false, kit(['lockpick_basic', 'crowbar']))).toHaveProperty('blocked');
    expect(openingVerdict(door(1, 'window'), false, kit(['crowbar'], 'crowbar'))).toEqual({ method: 'smash' });
    expect(openingVerdict(door(1, 'window'), false, kit(['glasscutter']))).toEqual({ method: 'cut' });
    expect(openingVerdict(door(2, 'vault', 'keypad'), false, kit([], null, { keycard: true }))).toEqual({ method: 'keycard' });
    expect(openingVerdict(door(3, 'vault', 'keypad'), false, kit([], null, { keycard: true }))).toHaveProperty('blocked');
    expect(openingVerdict(door(1), false, kit(['lockpick_basic'], null, { handsFull: true }))).toEqual({ blocked: 'Hands full' });
  });
  it('gates the hardest safes behind a stethoscope and cases behind a cutter', () => {
    expect(containerVerdict({ spec: FURNITURE.wall_safe, tier: 2 }, kit([]))).toEqual({ method: 'dial' });
    expect(containerVerdict({ spec: FURNITURE.floor_safe, tier: 3 }, kit([]))).toHaveProperty('blocked');
    expect(containerVerdict({ spec: FURNITURE.floor_safe, tier: 3 }, kit(['stethoscope']))).toEqual({ method: 'dial' });
    expect(containerVerdict({ spec: FURNITURE.display_case, tier: 1 }, kit([]))).toHaveProperty('blocked');
  });
});

describe('inventory', () => {
  it('counts slots and weight, bundling bills and ignoring keys', () => {
    expect(packUse([held('cash_small'), held('cash_stack'), held('keycard'), held('ring')]).slots).toBe(2);
    expect(packBlocked(Array.from({ length: 8 }, (_, i) => held('ring', i)), 'ring', [])).toContain('Pack full');
    expect(packBlocked(Array.from({ length: 8 }, (_, i) => held('ring', i)), 'ring', ['backpack_2'])).toBeNull();
    expect(packBlocked(Array.from({ length: 4 }, (_, i) => held('coffee_machine', i)).slice(0, 2), 'coffee_machine', [])).toContain('Too heavy');
  });
  it('measures trunk use', () => {
    expect(trunkUse([held('tv65'), held('painting_small'), held('ring')])).toBe(3);
    expect([trunkSlots([]), trunkSlots(['trunk_2']), trunkSlots(['trunk_2', 'trunk_3'])]).toEqual([6, 9, 12]);
  });
  it('stacks a full van without overlaps or floating outside the walls', () => {
    const load: ItemId[] = ['tv65', 'painting_large', 'microwave', 'small_safe', 'gaming_rig', 'painting_master', 'stereo', 'guitar', 'bronze_bust'];
    const seats = packBay(load.map((i) => ITEMS[i].size)), box = seats.map((s, i) => { const [w, h, d] = ITEMS[load[i]].size, x = (s.turn ? d : w) / 2, z = (s.turn ? w : d) / 2; return [s.x - x, s.y, s.z - z, s.x + x, s.y + h, s.z + z]; });
    for (const b of box) { expect(b[0]).toBeGreaterThanOrEqual(-1e-6); expect(b[2]).toBeGreaterThanOrEqual(-1e-6); expect(b[3]).toBeLessThanOrEqual(VAN_BAY.w + 1e-6); expect(b[4]).toBeLessThanOrEqual(VAN_BAY.h + 1e-6); expect(b[5]).toBeLessThanOrEqual(VAN_BAY.d + 1e-6); }
    for (let i = 0; i < box.length; i++) for (let j = 0; j < i; j++) { const a = box[i], b = box[j]; expect([0, 1, 2].every((k) => a[k] < b[k + 3] - 1e-6 && a[k + 3] > b[k] + 1e-6), `${load[i]} x ${load[j]}`).toBe(false); }
    expect(packBay(load.slice(0, 4).map((i) => ITEMS[i].size))).toEqual(seats.slice(0, 4));
  });
});

describe('props', () => {
  it('has a model for every item, standing on its base', () => {
    for (const id of Object.keys(ITEMS) as ItemId[]) if (id !== 'sports_car') { const b = itemGeometry(id).boundingBox!; expect(b.max.y, id).toBeGreaterThan(0.005); expect(b.min.y, id).toBeGreaterThan(-0.12); expect(Number.isFinite(b.max.x), id).toBe(true); }
  });
  it('seats all loot near its furniture', () => {
    const seats = seatAll(); for (const h of HOUSES) for (const l of h.loot) { const s = seats.get(l.id)!; expect(Math.hypot(s.x - l.x, s.z - l.z), l.id).toBeLessThan(1); expect(Math.abs(s.y - l.y)).toBeLessThan(1.5); }
  });
});

describe('climbing', () => {
  it('has a landing on both sides of every ground floor window', () => {
    const bad: string[] = [];
    for (const h of HOUSES) for (const o of h.openings) if (o.kind === 'window') for (const s of [1, -1] as const) { const x = o.x + (o.axis === 'z' ? s * 0.5 : 0), z = o.z + (o.axis === 'x' ? s * 0.5 : 0); if (o.level === 1 && !world.roomAt(x, z, 1)) continue; if (!landing(world, o, s, o.level)) bad.push(`${o.id} ${s}`); }
    expect(bad).toEqual([]);
  });
  it('drops from an upstairs window to the ground outside', () => {
    const o = HOUSES[2].openings.find((q) => q.kind === 'window' && q.level === 1 && Math.abs(q.z - HOUSES[2].footprint.z1) < 0.01)!, p = windowPath(world, o, { x: o.x, z: o.z - 0.6, y: 3 });
    expect(p).toMatchObject({ drop: true, level: 0 }); expect(p!.points.at(-1)!.y).toBe(0);
  });
});

describe('driving', () => {
  const run = (kind: 'van' | 'sports', s: number, i: { throttle: number; steer: number; handbrake: boolean }, m = restingMotion(0, 0, 0)) => { for (let t = 0; t < s; t += 1 / 60) drive(m, SPECS[kind], i, 1 / 60); return m; };
  it('accelerates to a capped speed, coasts and stops', () => {
    const m = run('van', 12, { throttle: 1, steer: 0, handbrake: false }); expect(m.speed).toBeGreaterThan(8); expect(m.speed).toBeLessThan(SPECS.van.maxFwd); expect(m.x).toBeCloseTo(0); expect(m.z).toBeGreaterThan(50);
    run('van', 2.5, { throttle: 0, steer: 0, handbrake: true }, m); expect(m.speed).toBe(0);
  });
  it('steers left toward +x and slides under the handbrake', () => {
    const m = run('van', 3, { throttle: 0.6, steer: 1, handbrake: false }); expect(m.yaw).toBeGreaterThan(0.8);
    const g = run('sports', 4, { throttle: 1, steer: 0, handbrake: false }), h = { ...g }; run('sports', 0.5, { throttle: 0, steer: 1, handbrake: false }, g); run('sports', 0.5, { throttle: 0, steer: 1, handbrake: true }, h); expect(Math.abs(h.slip)).toBeGreaterThan(Math.abs(g.slip) * 2);
  });
  it('stops at walls without entering them', () => {
    const m = restingMotion(0, 0, 0); let hit = 0;
    for (let i = 0; i < 400; i++) { drive(m, SPECS.van, { throttle: 1, steer: 0, handbrake: false }, 1 / 60); hit = Math.max(hit, collide(m, SPECS.van, (x, z, r, o) => { o.x = x; o.z = Math.min(z, 12 - r); })); }
    expect(hit).toBeGreaterThan(3); expect(m.z + 1.72 + 0.98).toBeLessThan(12.05);
  });
  it('pushes people out of the body', () => { const out = { x: 0, z: 0 }; expect(pushFromBody({ x: 0, z: 0, yaw: 0.4 }, SPECS.van, 0.2, 0.3, 0.3, out)).toBe(true); expect(pushFromBody({ x: 0, z: 0, yaw: 0.4 }, SPECS.van, out.x, out.z, 0.29, { x: 0, z: 0 })).toBe(false); });
});

describe('minigames', () => {
  const pick = (tier: number, pro: boolean, seed: number) => { const m = new LockpickModel(tier, pro, seeded(seed)), log: string[] = []; for (let t = 0; t < 60 && !m.opened && !m.broken; t += 1 / 60) { const b = m.binding; if (b >= 0 && b !== m.sel) m.select(b); m.step(1 / 60, true, 0, b >= 0 ? m.pins[b].target : null, (e) => log.push(e)); } return { m, log }; };
  it('opens every tier when each binding pin is lifted to the shear line', () => { for (let tier = 1; tier <= 3; tier++) for (let s = 0; s < 20; s++) { const { m, log } = pick(tier, false, s); expect(m.opened).toBe(true); expect(m.pins.length).toBe(tier + 2); expect(log).not.toContain('slip'); } });
  it('slips when overlifted, snaps after repeated slips and lasts longer with pro picks', () => {
    const slips = (pro: boolean) => { const m = new LockpickModel(1, pro, seeded(4)); let n = 0; for (let t = 0; t < 90 && !m.broken; t += 1 / 60) { if (m.binding >= 0) m.select(m.binding); m.step(1 / 60, true, 0, 1, (e) => { if (e === 'slip' || e === 'snap') n++; }); if (m.setCount) { m.step(1, false, 0, 0, () => {}); } } return n; };
    expect(slips(false)).toBeGreaterThanOrEqual(3); expect(slips(true)).toBeGreaterThan(slips(false)); expect(new LockpickModel(3, true, seeded(1)).zone).toBeGreaterThan(new LockpickModel(3, false, seeded(1)).zone);
  });
  it('drops set pins when tension is released', () => { const m = new LockpickModel(2, false, seeded(9)); for (let i = 0; i < 400 && !m.setCount; i++) { if (m.binding >= 0) m.select(m.binding); m.step(1 / 60, true, 0, m.binding >= 0 ? m.pins[m.binding].target : null, () => {}); } expect(m.setCount).toBe(1); for (let i = 0; i < 60; i++) m.step(1 / 60, false, 0, null, () => {}); expect(m.setCount).toBe(0); });
  it('accepts a steady hand when the mouse reports every fourth frame', () => {
    const m = new GlassCutModel(3); let a = 0;
    for (let i = 0; i < 1500 && !m.finished && !m.shattered; i++) { if (i % 4 === 0) a = (i / 60) * CUT.maxTurn * 0.8; m.step(1 / 60, Math.cos(a), Math.sin(a), true, () => {}); }
    expect([m.finished, m.integrity > 0.6]).toEqual([true, true]);
  });
  const trace = (r: number, w: number, tier = 3) => { const m = new GlassCutModel(tier), log: string[] = []; for (let i = 0; i < 1500 && !m.finished && !m.shattered; i++) m.step(1 / 60, Math.cos((i / 60) * w) * r, Math.sin((i / 60) * w) * r, true, (e) => log.push(e)); return { m, log }; };
  it('cuts cleanly on the line, shatters off it or when rushed', () => { const ok = trace(1.02, 1.4); expect(ok.m.finished).toBe(true); expect(ok.m.integrity).toBe(1); expect(ok.m.count).toBe(CUT.bins); expect(trace(1.3, 1).m.shattered).toBe(true); expect(trace(1, 9).m.shattered).toBe(true); });
  it('locks channels while aligned and times out otherwise', () => {
    for (let tier = 1; tier <= 3; tier++) { const m = new HackModel(tier, seeded(tier)); for (let i = 0; i < 2000 && !m.finished; i++) { m.tune(m.target.freq, m.target.phase); m.step(1 / 60, () => {}); } expect(m.finished).toBe(true); expect(m.stage).toBe(HACK.stages[tier]); }
    const idle = new HackModel(2, seeded(3)); for (let i = 0; i < 2000; i++) idle.step(1 / 60, () => {}); expect(idle.failed).toBe(true);
  });
  it('opens the safe by turning each wheel the right way and stopping on the notch', () => {
    for (let tier = 1; tier <= 3; tier++) for (let s = 0; s < 10; s++) { const m = new SafeModel(tier, seeded(s)); let notches = 0; while (!m.opened) { const st = m.stage, n0 = notches; for (let i = 0; i < 4000 && notches === n0; i++) m.turn(m.dir * 0.25, (e) => { if (e === 'notch') notches++; }); m.commit(() => {}); if (m.stage === st) throw new Error('stuck'); } expect(m.fails).toBe(0); expect(m.numbers.length).toBe(tier === 3 ? 4 : 3); expect(notches).toBeGreaterThan(0); }
    const bad = new SafeModel(1, seeded(1)); for (let i = 0; i < 3; i++) bad.commit(() => {}); expect(bad.lockedOut).toBe(true);
  });
});
