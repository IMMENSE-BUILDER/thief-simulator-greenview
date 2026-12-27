import type { GameContext } from '../core/context';
import type { AudioService, System } from '../core/types';

/** Placeholder. Replaced by the interface subsystem. */
export function createAudio(_ctx: GameContext): AudioService & System { return { unlock() {}, play() {}, loop() {}, setMaster() {}, update() {} }; }
