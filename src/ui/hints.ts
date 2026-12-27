import type { GameContext } from '../core/context';
import { actions, el, key } from './dom';
import { icon, type UiIcon } from './icons';

interface Hint { icon: UiIcon; text: string; done(m: Memory, ctx: GameContext): boolean }
interface Memory { walked: number; crouched: boolean; notebook: boolean; took: boolean; inside: boolean; loaded: boolean; drove: boolean; since: number }

/** Teaches one loop on 101. Each step ends when the player has done the thing, not when they have read it. */
export const HINTS: readonly Hint[] = [
  { icon: 'run', text: `Walk with ${key('W')}${key('A')}${key('S')}${key('D')}. Turn the camera with ${key('Q')} and ${key('R')}.`, done: (m) => m.walked > 5 },
  { icon: 'book', text: `Your first job is 101 Maple Cottage, up the road to the west. Press ${key('Tab')} to see how it is laid out.`, done: (m) => m.notebook },
  { icon: 'eye', text: `Press ${key('C')} to crouch. You are quieter and harder to see, most of all away from the street lamps.`, done: (m) => m.crouched },
  { icon: 'window', text: `The rear bedroom window never latches. Go around the back of 101 and press ${key('E')} at the window.`, done: (m) => m.inside },
  { icon: 'pack', text: `Edith is a light sleeper. Stay crouched on the carpet, and take something with ${key('E')}. Drawers and shelves can be searched too.`, done: (m) => m.took },
  { icon: 'trunk', text: `Large loot such as the television is carried in both hands. Bring it to the back of the van and press ${key('E')}. ${key('G')} puts it down.`, done: (m) => m.loaded || (m.took && m.drove) },
  { icon: 'home', text: `Get in the van with ${key('E')} and drive east through the gate to reach the hideout.`, done: () => false },
];

export function createHints(ctx: GameContext, root: HTMLElement) {
  const { state: s, bus } = ctx, box = el('div', 'glass hint off'), fresh = (): Memory => ({ walked: 0, crouched: false, notebook: false, took: false, inside: false, loaded: false, drove: false, since: 0 });
  root.append(box);
  let m = fresh(), shown = -2, px = NaN, pz = NaN;
  const skip = () => { s.tutorial = -1; ctx.audio.play('ui_close'); };
  actions(box, (a) => { if (a === 'skip') skip(); });
  addEventListener('keydown', (e) => { if (e.code === 'KeyX' && !e.repeat && !box.classList.contains('off')) skip(); });
  bus.on('lootTaken', () => { m.took = true; });
  bus.on('itemStored', () => { m.loaded = true; });
  bus.on('modeChanged', ({ mode }) => { if (mode === 'playing') { m = fresh(); px = NaN; } else if (mode === 'hideout' && s.tutorial > 4) s.tutorial = -1; });
  return {
    restart() { s.tutorial = 0; m = fresh(); },
    opened(panel: string) { if (panel === 'notebook') m.notebook = true; },
    update(dt: number) {
      const show = s.mode === 'playing' && s.tutorial >= 0 && s.tutorial < HINTS.length && !s.paused && !ctx.heist.minigame && s.police.phase === 'none' && s.timeScale <= 1;
      box.classList.toggle('off', !show); box.classList.toggle('up', !!s.carry);
      if (s.mode !== 'playing' || s.tutorial < 0) { shown = -2; return; }
      const p = s.player;
      if (!Number.isNaN(px) && !p.vehicle) m.walked += Math.min(1, Math.hypot(p.x - px, p.z - pz));
      px = p.x; pz = p.z; m.since += dt;
      if (p.crouch) m.crouched = true;
      if (p.vehicle) m.drove = true;
      if (ctx.world.houseAt(p.x, p.z, p.level)) m.inside = true;
      // Someone who got ahead of the hints is not asked to go back.
      if (s.tutorial > 0) for (let k = HINTS.length - 2; k >= s.tutorial; k--) if (HINTS[k].done(m, ctx) && k > 2) { if (k > s.tutorial) s.tutorial = k; break; }
      while (s.tutorial < HINTS.length - 1 && HINTS[s.tutorial].done(m, ctx) && (m.since > 1.5 || shown !== s.tutorial)) { s.tutorial++; m.since = 0; }
      if (shown !== s.tutorial) { shown = s.tutorial; const h = HINTS[shown]; box.innerHTML = `${icon(h.icon)}<p>${h.text}</p><button data-act="skip">${key('X')} Skip hints</button><span class="dots">${HINTS.map((_, i) => `<i class="${i <= shown ? 'on' : ''}"></i>`).join('')}</span>`; box.classList.remove('in'); void box.offsetWidth; box.classList.add('in'); }
    },
  };
}
