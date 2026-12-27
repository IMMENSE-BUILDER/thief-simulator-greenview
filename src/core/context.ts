import type * as THREE from 'three';
import type { EventBus } from './events';
import type { Input } from './input';
import type { Lights } from './lights';
import type { AiService, AudioService, Character, CharacterRole, EconomyService, GameState, HeistService, House, Look, UiService, ViewService } from './types';
import type { WorldModel } from './world';

/**
 * Handed to every subsystem factory. Services are assigned in the order view, audio, ui, economy, ai, heist;
 * read `ctx.<service>` inside update() or event handlers, not in the factory body.
 */
export interface GameContext {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  bus: EventBus;
  input: Input;
  state: GameState;
  world: WorldModel;
  houses: House[];
  lights: Lights;
  view: ViewService;
  audio: AudioService;
  ui: UiService;
  economy: EconomyService;
  ai: AiService;
  heist: HeistService;
  /** The player's body: heist sets its pose while the player is busy and puts carried loot in its hands. */
  thief: Character;
  createCharacter(role: CharacterRole, look?: Look): Character;
}
