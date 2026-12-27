import type { Character, CharacterRole, Look } from '../core/types';
import { createDog, type DogRig } from './dog';
import { createHuman, type Rig } from './rig';

export type { DogRig, Rig };
/** Articulated, fully procedural people and dog. Each one is a single skinned draw call plus hand props. */
export function createCharacter(role: CharacterRole, look?: Look): Character { return createRig(role, look); }
export function createRig(role: CharacterRole, look?: Look): Rig { return role === 'dog' ? createDog() : createHuman(role, look); }
export { createDog };
