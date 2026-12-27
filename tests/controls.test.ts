import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCharacter } from '../src/characters';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { Lights } from '../src/core/lights';
import { createPlayer } from '../src/core/player';
import { freshState } from '../src/core/state';
import { WorldModel } from '../src/core/world';
import { HOUSES, houseById } from '../src/data/compile';
import { findTargets } from '../src/heist/finder';
import type { LootView } from '../src/heist/loot';

function rig() {
  const state = freshState(), world = new WorldModel(HOUSES), held = new Set<string>();
  state.mode = 'playing';
  const ctx = {
    scene: new THREE.Scene(), state, world, bus: new EventBus(), houses: HOUSES, lights: new Lights(world, HOUSES, state), createCharacter,
    view: { azimuth: 0, add() {}, setLevel() {}, remove() {} }, audio: { play() {}, loop() {} }, economy: { has: () => false }, ai: { npcs: [], policeCars: [] },
    heist: { pack: { weight: 0, maxWeight: 12 } }, input: { down: (k: string) => held.has(k), pressed: () => false },
  } as unknown as GameContext;
  return { ctx, state, held };
}

describe('walking through doorways', () => {
  const door = houseById.h101.openings.find((o) => o.id === 'h101.o0')!;
  it('does not pull the player sideways while they pick up speed', () => {
    door.open = true;
    const { ctx, state, held } = rig(), player = createPlayer(ctx), p = state.player;
    Object.assign(p, { x: door.x + 0.3, z: door.z - 0.55, level: 0 }); held.add('right'); held.add('down');
    const x = p.x; player.update(1 / 60);
    expect(p.x).toBeGreaterThan(x);
  });
  it('slides off the jamb and reports that motion as speed', () => {
    door.open = true;
    const { ctx, state, held } = rig(), player = createPlayer(ctx), p = state.player;
    Object.assign(p, { x: door.x + 0.45, z: door.z - 0.42, level: 0 }); held.add('down');
    for (let i = 0; i < 90; i++) { const x = p.x, z = p.z; player.update(1 / 60); expect(p.speed).toBeCloseTo(Math.hypot(p.x - x, p.z - z) * 60, 5); }
    expect(p.z).toBeGreaterThan(door.z + 0.5);
  });
});

describe('heavy loot against other targets', () => {
  it('offers the violin in 104, whose table has no drawers, to a player facing it', () => {
    const { ctx, state } = rig(), h = houseById.h104, violin = h.loot.find((l) => l.item === 'violin')!, p = state.player;
    const view = { visible: () => true, at: (l: { x: number; z: number }, o: THREE.Vector3) => o.set(l.x, 1, l.z) } as unknown as LootView;
    let tried = 0; const missed: string[] = [];
    for (let a = 0; a < 16; a++) {
      const x = violin.x + Math.cos((a * Math.PI) / 8) * 0.8, z = violin.z + Math.sin((a * Math.PI) / 8) * 0.8;
      if (ctx.world.hits(x, z, violin.level, 0.28) || ctx.world.roomAt(x, z, violin.level)?.id !== violin.roomId) continue;
      Object.assign(p, { x, z, level: violin.level, yaw: Math.atan2(violin.x - x, violin.z - z) }); tried++;
      const t = findTargets(ctx, view, () => true)?.target; if (t?.kind !== 'loot') missed.push(`${a}:${t?.kind}`);
    }
    expect(tried).toBeGreaterThan(0); expect(missed).toEqual([]);
  });
});
