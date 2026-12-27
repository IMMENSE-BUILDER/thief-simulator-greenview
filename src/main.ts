import '@fontsource/roboto-condensed/latin-400.css';
import '@fontsource/roboto-condensed/latin-600.css';
import '@fontsource/roboto-condensed/latin-700.css';
import './ui/theme.css';
import * as THREE from 'three';
import { createAi } from './ai';
import { createAudio } from './audio';
import { createCharacter } from './characters';
import { EventBus } from './core/events';
import type { GameContext } from './core/context';
import { Input } from './core/input';
import { Lights } from './core/lights';
import { createPlayer } from './core/player';
import { freshState, load, save } from './core/state';
import type { Level, Spot } from './core/types';
import { WorldModel } from './core/world';
import { HOUSES } from './data/compile';
import { createEconomy } from './economy';
import { createHeist } from './heist';
import { createUi } from './ui';
import { createView } from './world';

const app = document.getElementById('app')!;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
// The scene is drawn into a multisampled target, so the canvas needs no antialiasing of its own.
renderer.debug.checkShaderErrors = import.meta.env.DEV;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const state = freshState();
load(state);
const world = new WorldModel(HOUSES);
const ctx = {
  scene: new THREE.Scene(), renderer, bus: new EventBus(), input: new Input(renderer.domElement), state, world, houses: HOUSES,
  lights: new Lights(world, HOUSES, state), createCharacter,
} as unknown as GameContext;

const view = createView(ctx); ctx.view = view;
const audio = createAudio(ctx); ctx.audio = audio;
const ui = createUi(ctx); ctx.ui = ui;
const economy = createEconomy(ctx); ctx.economy = economy;
const ai = createAi(ctx); ctx.ai = ai;
const heist = createHeist(ctx); ctx.heist = heist;
const player = createPlayer(ctx); ctx.thief = player.character;

const step = (dt: number) => {
  if (!state.paused && state.mode === 'playing') {
    state.time += dt * state.timeScale;
    player.update(dt);
    heist.update(dt);
    ai.update(dt);
  }
  economy.update(dt);
  view.update(dt);
  audio.update(dt);
  ui.update(dt);
  ctx.input.endFrame();
};

const clock = new THREE.Clock();
let manual = false;
const frame = () => {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  if (manual) return;
  step(dt);
  view.render();
};
step(0);
void view.warm().then(() => { clock.getDelta(); frame(); });

ctx.bus.on('sold', () => save(state));
ctx.bus.on('gearBought', () => save(state));
ctx.bus.on('contractDone', () => save(state));
ctx.bus.on('modeChanged', () => save(state));
ctx.bus.on('reconLogged', () => save(state));

/** Hooks for automated playtests: add `?debug` and drive the game without waiting for real time. */
if (new URLSearchParams(location.search).has('debug')) {
  Object.assign(window, {
    __game: {
      ctx, state, THREE,
      /** Stop the real-time loop; use `run` to advance. */
      manual: (on: boolean) => { manual = on; },
      run: (seconds: number, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) step(dt); view.render(); },
      teleport: (x: number, z: number, level: Level = 0) => { Object.assign(state.player, { x, z, level, y: world.groundY(x, z, level), hiddenIn: null, vehicle: null }); },
      go: (spot: Spot) => { Object.assign(state.player, spot); },
      setHour: (h: number) => { state.time = Math.floor(state.time / 1440) * 1440 + h * 60; ai.reset(); },
      play: () => { state.mode = 'playing'; ctx.bus.emit('modeChanged', { mode: 'playing' }); },
      give: (cash: number) => { state.cash += cash; },
    },
  });
}
