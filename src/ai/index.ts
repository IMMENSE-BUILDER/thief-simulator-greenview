import type { GameContext } from '../core/context';
import type { AiService, System } from '../core/types';

/** Placeholder. Replaced by the stealth subsystem. */
export function createAi(ctx: GameContext): AiService & System {
  return { npcs: [], cctv: [], policeCars: [], jamCamera() {}, callPolice() {}, tripAlarm() {}, reset() {}, update() { ctx.state.player.light = ctx.lights.at(ctx.state.player.x, ctx.state.player.z, ctx.state.player.level); } };
}
