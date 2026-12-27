import type { GameContext } from '../core/context';
import type { HeistService, System } from '../core/types';

/** Placeholder: E opens the nearest door, locked or not. Replaced by the burglary subsystem. */
export function createHeist(ctx: GameContext): HeistService & System {
  const { state, world, input, bus } = ctx;
  return {
    prompt: null, holdProgress: 0, minigame: null, useTool() {}, dropCarry() {}, pack: { weight: 0, maxWeight: 12, slots: 0, maxSlots: 8 }, trunkCapacity: () => 6, reset() {},
    update() {
      if (!input.pressed('interact')) return;
      const o = world.openingNear(state.player.x, state.player.z, state.player.level, 1.4);
      if (o && o.kind !== 'arch' && o.kind !== 'window') { o.locked = false; o.open = !o.open; o.swing = +o.open; bus.emit('openingChanged', { opening: o, by: 'player', how: o.open ? 'open' : 'close' }); }
    },
  };
}
