import type { GameContext } from '../core/context';
import type { EconomyService, System } from '../core/types';

/** Placeholder. Replaced by the interface subsystem. */
export function createEconomy(ctx: GameContext): EconomyService & System {
  return { gear: [], contracts: [], has: (g) => ctx.state.gear.includes(g), buy: () => false, sell: () => 0, acceptContract: () => false, deliverContract: () => false, get stash() { return ctx.state.stash; }, enterHideout() {}, leaveHideout() {}, update() {} };
}
