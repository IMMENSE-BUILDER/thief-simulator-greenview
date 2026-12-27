export type Action =
  | 'up' | 'down' | 'left' | 'right' | 'sprint' | 'crouch' | 'interact' | 'flashlight' | 'nightvision' | 'drop' | 'use' | 'rotateL' | 'rotateR'
  | 'notebook' | 'contracts' | 'map' | 'pack' | 'wait' | 'horn' | 'escape' | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' | 'slot6';

const KEYS: Record<string, Action> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'crouch', ControlLeft: 'crouch', KeyE: 'interact', KeyF: 'flashlight', KeyN: 'nightvision', KeyG: 'drop', Space: 'use',
  KeyQ: 'rotateL', KeyR: 'rotateR', Tab: 'notebook', KeyJ: 'contracts', KeyM: 'map', KeyI: 'pack', KeyT: 'wait', KeyH: 'horn', Escape: 'escape',
  Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', Digit5: 'slot5', Digit6: 'slot6',
};

export class Input {
  private held = new Set<Action>();
  private hits = new Set<Action>();
  private ups = new Set<Action>();
  readonly mouse = { x: 0, y: 0, down: false, clicked: false, wheel: 0, dx: 0, dy: 0 };
  /** Set by minigames and panels: gameplay systems see no input while true. Raw listeners still work. */
  captured = false;

  constructor(target: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      const a = KEYS[e.code];
      if (!a) return;
      if (e.code === 'Tab' || e.code === 'Space' || e.ctrlKey || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) { this.hits.add(a); this.held.add(a); }
    });
    addEventListener('keyup', (e) => { const a = KEYS[e.code]; if (a) { this.held.delete(a); this.ups.add(a); } });
    addEventListener('blur', () => this.held.clear());
    addEventListener('pointermove', (e) => { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    target.addEventListener('pointerdown', (e) => { if (e.button === 0) { this.mouse.down = true; this.mouse.clicked = true; } });
    addEventListener('pointerup', () => { this.mouse.down = false; });
    target.addEventListener('wheel', (e) => { this.mouse.wheel += e.deltaY; }, { passive: true });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  down(a: Action) { return !this.captured && this.held.has(a); }
  /** True only on the frame the key went down. */
  pressed(a: Action) { return !this.captured && this.hits.has(a); }
  released(a: Action) { return this.ups.has(a); }
  /** Ignores `captured`; for panels and minigames. */
  rawPressed(a: Action) { return this.hits.has(a); }
  rawDown(a: Action) { return this.held.has(a); }
  /** Drive input from tests: press for as long as `on` stays true. */
  simulate(a: Action, on: boolean) { if (on) { if (!this.held.has(a)) this.hits.add(a); this.held.add(a); } else { this.held.delete(a); this.ups.add(a); } }
  endFrame() { this.hits.clear(); this.ups.clear(); this.mouse.clicked = false; this.mouse.wheel = 0; this.mouse.dx = 0; this.mouse.dy = 0; }
}
