import type { GameContext } from '../core/context';
import type { System, UiService } from '../core/types';

/** Placeholder: click to start. Replaced by the interface subsystem. */
export function createUi(ctx: GameContext): UiService & System {
  const overlay = document.getElementById('ui')!;
  overlay.style.cssText = 'color:#dfe6ee;font:14px system-ui;padding:16px';
  return {
    panel: null, overlay, open() {}, close() {}, toast(t) { console.info(t); },
    update() {
      if (ctx.state.mode === 'title' && ctx.input.mouse.clicked) { ctx.state.mode = 'playing'; ctx.audio.unlock(); ctx.bus.emit('modeChanged', { mode: 'playing' }); }
      const p = ctx.state.player;
      overlay.textContent = ctx.state.mode === 'title' ? 'Click to start' : `${p.x.toFixed(1)}, ${p.z.toFixed(1)} level ${p.level} | light ${p.light.toFixed(2)} | ${p.noiseDb.toFixed(0)} dB | ${ctx.world.roomAt(p.x, p.z, p.level)?.name ?? ctx.world.surfaceAt(p.x, p.z, p.level)}`;
    },
  };
}
