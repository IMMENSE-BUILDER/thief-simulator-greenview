import { saveSettings } from '../../core/state';
import type { Quality } from '../../core/types';
import { key } from '../dom';
import type { Panel, PanelCtx } from './panel';

const KEYS: [string, string[]][] = [
  ['Move or drive', ['W', 'A', 'S', 'D']], ['Sprint', ['Shift']], ['Crouch', ['C']], ['Interact, loot, hide, enter van', ['E']], ['Use tool', ['Space', 'Click']], ['Choose tool', ['1', '6']], ['Flashlight', ['F']], ['Night vision', ['N']], ['Drop heavy loot', ['G']], ['Horn', ['H']],
  ['Turn camera', ['Q', 'R']], ['Zoom', ['Wheel']], ['Notebook', ['Tab']], ['Contracts', ['J']], ['Map', ['M']], ['Pack', ['I']], ['Wait', ['T']], ['Pause', ['Esc']],
];
export const QUALITY_RATIO: Record<Quality, number> = { low: 0.75, medium: 1, high: 1.5 };

export function createSettings(p: PanelCtx, go: { quit(): void; reset(): void; hints(): void }): Panel {
  const { ctx } = p, s = ctx.state;
  const apply = () => { saveSettings(s.settings); ctx.audio.setMaster(s.settings.volume); ctx.bus.emit('settingsChanged', s.settings); };
  return {
    render(host) {
      const playing = s.mode === 'playing', v = Math.round(s.settings.volume * 100);
      host.innerHTML = `<div class="setp"><section>${playing ? '<button class="btn primary wide" data-act="resume">Resume</button>' : ''}
        <h3>Volume <small data-vol>${v}%</small></h3><input type="range" min="0" max="100" value="${v}" aria-label="Volume">
        <h3>Graphics</h3><div class="seg wide">${(['low', 'medium', 'high'] as Quality[]).map((q) => `<button class="${s.settings.quality === q ? 'on' : ''}" data-act="quality:${q}">${q[0].toUpperCase()}${q.slice(1)}</button>`).join('')}</div>
        <h3>Game</h3>${playing || s.mode === 'hideout' ? `<button class="btn wide" data-act="hints">${s.tutorial < 0 ? 'Show the first-run hints again' : 'Turn off hints'}</button><button class="btn wide" data-act="quit">Quit to title</button>` : ''}<button class="btn wide danger" data-act="reset">Erase saved progress</button></section>
        <section><h3>Controls</h3><dl class="keys">${KEYS.map(([n, k]) => `<dt>${n}</dt><dd>${k.map(key).join(n === 'Choose tool' ? '<span>to</span>' : n === 'Use tool' ? '<span>or</span>' : '')}</dd>`).join('')}</dl></section></div>`;
      const r = host.querySelector('input')!, out = host.querySelector('[data-vol]')!;
      r.style.setProperty('--v', String(s.settings.volume));
      r.addEventListener('input', () => { s.settings.volume = +r.value / 100; r.style.setProperty('--v', String(s.settings.volume)); out.textContent = `${r.value}%`; apply(); });
      r.addEventListener('change', () => { ctx.audio.play('pick_set'); r.blur(); });
    },
    act(act, arg, host) {
      if (act === 'resume') p.close();
      else if (act === 'quality') { s.settings.quality = arg as Quality; apply(); this.render(host); }
      else if (act === 'hints') { go.hints(); this.render(host); }
      else if (act === 'quit') { if (s.mode === 'playing') p.confirm({ title: 'Quit to title?', text: 'The game is saved at the hideout. Anything still in your pack or the van goes back to its owner.', yes: 'Quit' }, go.quit); else go.quit(); }
      else if (act === 'reset') p.confirm({ title: 'Erase saved progress?', text: 'Cash, gear, contracts and notes are deleted. This cannot be undone.', yes: 'Erase', danger: true }, go.reset);
    },
  };
}
