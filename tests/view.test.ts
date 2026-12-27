import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STORY_H, type LightSource } from '../src/core/types';
import { WorldModel } from '../src/core/world';
import { HOUSES } from '../src/data/compile';
import { Cutaway, LOW_WALL, facing, largestRects, minusRect, wallIsLow, type HouseSlots } from '../src/world/cutaway';
import { SlotPicker, heroShare } from '../src/world/lighting';
import { CameraRig } from '../src/world/rig';
import { celestial, groundLight, shareLight } from '../src/world/sky';
import { QUALITY } from '../src/world/quality';
import { blueNoiseRanks } from '../src/world/textures';
import { Builder } from '../src/world/builder';
import { Slots } from '../src/world/slots';

const world = new WorldModel(HOUSES);
const TURNS = [0, 1, 2, 3].map((q) => Math.PI / 4 + (q * Math.PI) / 2);
const still = (x: number, z: number, y = 0) => ({ x, y, z, vx: 0, vz: 0, driving: false });

describe('camera', () => {
  it.each(TURNS.map((_, i) => i))('picks the ground point it projects, after %i turns', (n) => {
    const rig = new CameraRig(); for (let i = 0; i < n; i++) rig.rotate(1);
    for (let i = 0; i < 90; i++) rig.update(1 / 30, still(12, -7), 16 / 9);
    for (const level of [0, 1] as const) {
      const s = rig.project(15.5, level * STORY_H, -4.25, 1920, 1080), p = rig.pick(s.x, s.y, 1920, 1080, level);
      expect(p.x).toBeCloseTo(15.5, 3); expect(p.z).toBeCloseTo(-4.25, 3); expect(s.visible).toBe(true);
    }
  });
});

describe('cutaway', () => {
  const rig = () => { const slots = new Slots(), hs = HOUSES.map((h): HouseSlots => ({ house: h, top: h.stories * STORY_H + 3, roof: slots.alloc(), lowRoof: slots.alloc(), level: [slots.alloc(), slots.alloc()], hung: [slots.alloc(), slots.alloc()], walls: h.walls.map((wall) => ({ wall, slot: slots.alloc() })), followers: [] })); return { slots, hs, cut: new Cutaway(slots, hs, world.rooms) }; };
  it.each(TURNS)('lowers every exterior wall facing the camera and keeps the far ones (azimuth %f)', (a) => {
    const { slots, hs, cut } = rig(), cx = Math.sin(a), cz = Math.cos(a);
    for (const h of hs) for (const level of h.house.stories === 2 ? [0, 1] as const : [0] as const) {
      const room = h.house.rooms.find((r) => r.level === level && r.kind !== 'balcony')!;
      for (let i = 0; i < 120; i++) cut.update(1 / 30, h.house.id, level, room.id, cx, cz);
      expect(slots.alpha(h.roof)).toBe(0); expect(slots.alpha(h.level[1])).toBe(level);
      for (const w of h.walls) if (w.wall.level === level && w.wall.kind === 'exterior') {
        const f = facing(w.wall, world.rooms, null), toCam = f * (w.wall.axis === 'x' ? cz : cx) > 0, height = slots.clip(w.slot) - level * STORY_H;
        if (toCam) expect(height).toBeCloseTo(LOW_WALL); else expect(height).toBeGreaterThan(2.69);
        expect(wallIsLow(w.wall, world.rooms, null, cx, cz)).toBe(toCam);
      }
    }
  });
  it('removes hanging lamps with the ceiling above them and brings them back', () => {
    const { slots, hs, cut } = rig(), h = hs[5], run = (id: typeof h.house.id | null, level: 0 | 1) => { for (let i = 0; i < 240; i++) cut.update(1 / 60, id, level, null, 0.7, 0.7); return h.hung!.map((s) => slots.clip(s)); };
    expect(run(h.house.id, 1)[1]).toBeLessThan(STORY_H + 1.98); expect(run(h.house.id, 0)[0]).toBeLessThan(1.98); expect(Math.min(...run(null, 0))).toBeGreaterThan(6);
  });
  it('moves clip heights gradually and closes the house again', () => {
    const { slots, hs, cut } = rig(), h = hs[3], room = h.house.rooms[0]; let last = cut.sliceOf(h.house.id), step = 0;
    for (let i = 0; i < 120; i++) { cut.update(1 / 60, h.house.id, 0, room.id, 0.7, 0.7); const s = cut.sliceOf(h.house.id); step = Math.max(step, last - s); last = s; }
    expect(step).toBeLessThan(1);
    for (let i = 0; i < 240; i++) cut.update(1 / 60, null, 0, null, 0.7, 0.7);
    expect(slots.alpha(h.roof)).toBe(1); expect(slots.clip(h.roof)).toBeGreaterThan(h.top);
  });
});

it('splits floor areas without gaps or overlap', () => {
  const area = (r: { x0: number; x1: number; z0: number; z1: number }) => (r.x1 - r.x0) * (r.z1 - r.z0), sum = (l: Parameters<typeof area>[0][]) => l.reduce((s, r) => s + area(r), 0);
  expect(sum(largestRects([{ x0: 0, z0: 0, x1: 4, z1: 4 }, { x0: 4, z0: 0, x1: 6, z1: 2 }]))).toBeCloseTo(20);
  expect(sum(minusRect({ x0: 0, z0: 0, x1: 4, z1: 4 }, { x0: 1, z0: 1, x1: 2, z1: 3 }))).toBeCloseTo(14);
});

it('hands light slots over without a jump in brightness', () => {
  const p = new SlotPicker<string>(1); let at = 0; const rank = (s: string) => (s === 'a' ? Math.abs(at) : Math.abs(at - 10));
  for (let i = 0; i < 120; i++) p.update(['a', 'b'], rank, 1 / 60);
  expect(p.weightOf('a')).toBe(1); at = 10; let before = 1;
  for (let i = 0; i < 240; i++) { p.update(['a', 'b'], rank, 1 / 60); const w = p.weight[0]; expect(Math.abs(w - before)).toBeLessThan(0.15); before = w; }
  expect(p.weightOf('b')).toBe(1);
});

it('brings the shadowed street lamp in gradually at dusk', () => {
  const lamp = { kind: 'street' } as LightSource; let last = heroShare(lamp, 0); expect(last).toBe(0);
  for (let n = 0.01; n <= 1; n += 0.01) { const w = heroShare(lamp, n); expect(w - last).toBeGreaterThanOrEqual(0); expect(w - last).toBeLessThan(0.05); last = w; }
  expect(last).toBe(1); expect(heroShare({ kind: 'room' } as LightSource, 0)).toBe(1);
});

it('keeps the sun or moon above the horizon and fades it at the handover', () => {
  const v = new THREE.Vector3(); for (let h = 0; h < 24; h += 0.1) { celestial(h, v); expect(v.y).toBeGreaterThan(0.2); expect(v.length()).toBeCloseTo(1); }
  expect(celestial(5.5, v)).toBeCloseTo(0); expect(celestial(19.5, v)).toBeCloseTo(0); expect(celestial(12, v)).toBe(1);
});

describe('evening and morning light', () => {
  it('only falls from noon to night and only rises to noon', () => {
    for (let h = 12.5; h < 23.9; h += 0.05) expect(groundLight(h + 0.05)).toBeLessThanOrEqual(groundLight(h) + 1e-9);
    for (let h = 0; h < 12.4; h += 0.05) expect(groundLight(h + 0.05)).toBeGreaterThanOrEqual(groundLight(h) - 1e-9);
  });
  it('never drops below full night and has no sudden step', () => {
    for (let h = 0; h < 24; h += 0.05) { expect(groundLight(h)).toBeGreaterThanOrEqual(groundLight(23) - 1e-9); expect(Math.abs(groundLight(h + 0.05) / groundLight(h) - 1)).toBeLessThan(0.04); }
  });
  it('keeps the total while sun and moon change places', () => {
    const v = new THREE.Vector3(); for (let h = 17; h < 22; h += 0.05) { const k = celestial(h, v), t = groundLight(h), s = shareLight(t, 0.3, k, v.y, 0.5, 0.3); expect(s.sun * v.y * 0.5 + s.hemi * 0.3 + s.env * 0.3 * 2.5).toBeCloseTo(t, 5); expect(s.hemi).toBeGreaterThan(0); }
  });
});

it('ranks every cell of the fade pattern once and spreads neighbouring ranks apart', () => {
  const n = 32, r = blueNoiseRanks(n); expect(new Set(r).size).toBe(n * n);
  const first = [...r.keys()].filter((i) => r[i] < 64).map((i) => [i % n, Math.floor(i / n)]); let near = Infinity;
  for (const [i, a] of first.entries()) for (const b of first.slice(i + 1)) { const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); near = Math.min(near, Math.hypot(Math.min(dx, n - dx), Math.min(dy, n - dy))); }
  expect(near).toBeGreaterThan(1.9);
});

it('gets cheaper with every step down in graphics quality', () => {
  const { low, medium, high } = QUALITY; for (const [a, b] of [[low, medium], [medium, high]]) for (const k of ['samples', 'sun', 'lamp', 'torch', 'lamps', 'points', 'fine'] as const) expect(a[k]).toBeLessThanOrEqual(b[k]);
  expect(low.samples).toBeLessThan(high.samples);
});

it('draws opaque materials in one batch and gives them a simpler shadow', () => {
  const b = new Builder(); b.use('brick').box(0, 0, 0, 1, 1, 1, 0.05); b.use('wood').box(2, 0, 0, 1, 1, 1, 0.05); b.use('chrome').ball(0, 1, 0, 0.02); b.use('glass').box(4, 0, 0, 1, 1, 1);
  expect([...b.sinks.keys()].sort()).toEqual(['shell/glass', 'shell/solid', 'shell/solid+']);
  expect(b.casterGeometry('shell')!.getIndex()!.count / 3).toBe(24); expect(b.geometry('shell/solid')!.getIndex()!.count / 3).toBeGreaterThan(200);
});
