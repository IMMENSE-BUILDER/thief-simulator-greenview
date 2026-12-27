import type { GameContext } from './context';
import type { Level, NoiseKind } from './types';

/** Emit a sound into the world. `radius` is how far it carries in open air. */
export function makeNoise(ctx: GameContext, kind: NoiseKind, x: number, z: number, level: Level, radius: number, byPlayer = true): void {
  if (byPlayer) ctx.state.player.noiseDb = Math.max(ctx.state.player.noiseDb, Math.min(110, 22 + 28 * Math.log10(1 + radius * 2.2)));
  ctx.bus.emit('noise', { kind, x, z, level, radius, byPlayer });
}
