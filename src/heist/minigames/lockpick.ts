import type { SfxId } from '../../core/types';
import { LockpickModel, seeded } from './models';
import { bar, FONT, glow, metal, round, THEME, type Hint, type Io, type Minigame } from './shell';

export interface Fx { sound(id: SfxId, rate?: number, volume?: number): void; ping(radius: number): void }
const SHEAR = 214, LIFT = 92, REST = 316, TOP = 58;

export class LockpickGame implements Minigame {
  readonly kind = 'lockpick' as const; readonly title = 'Pick the lock'; readonly subtitle: string;
  readonly hints: Hint[] = [{ keys: ['Space', 'Click'], text: 'hold tension' }, { keys: ['A', 'D'], text: 'or mouse: choose pin' }, { keys: ['W', 'S'], text: 'or mouse: lift' }];
  readonly model: LockpickModel;
  private mouse = false; private shakeT: number[]; private flash: number[]; private turn = 0; private tick = 0; private pickX = 0; private pickY = REST; private clock = 0;
  constructor(tier: number, readonly pro: boolean, seed: number, private fx: Fx, private slipRadius: number) {
    this.model = new LockpickModel(tier, pro, seeded(seed)); const n = this.model.pins.length;
    this.subtitle = `${n}-pin ${['', 'residential', 'deadbolt', 'high-security'][tier]} cylinder, ${pro ? 'pro' : 'basic'} picks`;
    this.shakeT = Array(n).fill(0); this.flash = Array(n).fill(0); this.pickX = this.x(0);
  }
  private x(i: number) { const n = this.model.pins.length, gap = Math.min(92, 400 / n); return 400 + (i - (n - 1) / 2) * gap; }
  update(dt: number, io: Io) {
    const m = this.model, tension = io.key('Space') || io.mouse.down, before = m.tension; this.clock += dt;
    if (io.mouse.moved) this.mouse = true;
    if (io.hit('KeyA') || io.hit('ArrowLeft')) { m.select(m.sel - 1); this.mouse = false; this.fx.sound('pick_tick', 0.9, 0.3); }
    if (io.hit('KeyD') || io.hit('ArrowRight')) { m.select(m.sel + 1); this.mouse = false; this.fx.sound('pick_tick', 0.9, 0.3); }
    const up = io.key('KeyW') || io.key('ArrowUp'), down = io.key('KeyS') || io.key('ArrowDown');
    if (up || down) this.mouse = false;
    let reach: number | null = null;
    if (this.mouse) {
      let best = 0; m.pins.forEach((_, i) => { if (Math.abs(io.mouse.x - this.x(i)) < Math.abs(io.mouse.x - this.x(best))) best = i; });
      if (best !== m.sel) { m.select(best); this.fx.sound('pick_tick', 0.9, 0.3); }
      reach = Math.min(1, Math.max(0, (REST + 6 - io.mouse.y) / LIFT));
    }
    if (tension && before < 0.05) this.fx.sound('tension', 1, 0.5);
    m.step(dt, tension, +up - +down, reach, (e, i) => {
      if (e === 'set') { this.flash[i] = 1; this.fx.sound('pick_set', 0.94 + i * 0.05); io.say(m.setCount === m.pins.length ? '' : `Pin ${i + 1} set. ${m.pins.length - m.setCount} to go`, 'good'); }
      if (e === 'slip') { this.shakeT[i] = 0.5; this.fx.sound('pick_fail'); this.fx.ping(this.slipRadius); io.shake(7); io.say('Pushed past the shear line. The pick slipped', 'warn'); }
      if (e === 'drop') { this.fx.sound('pick_tick', 0.6, 0.8); io.say('Tension released: the pins fell back', 'warn'); }
      if (e === 'snap') { this.shakeT[i] = 0.6; this.fx.sound('pick_fail', 0.7); this.fx.ping(this.slipRadius * 1.5); io.shake(14); io.say('The pick snapped', 'bad'); io.finish('fail', 0.9); }
      if (e === 'open') { this.fx.sound('pick_open'); io.say('Unlocked', 'good'); io.finish('success', 0.75); }
    });
    if (this.clock < 0.1) io.say('Hold tension, then find the stiff pin and lift it, stopping when its split meets the line');
    const sel = m.pins[m.sel], stiff = m.binding === m.sel && !sel.set;
    this.tick -= dt * (stiff && sel.height > 0.03 && (up || (reach ?? 0) > sel.height + 0.02) ? 1 : 0); if (this.tick < 0) { this.tick = 0.075; this.fx.sound('pick_tick', 1.1 + sel.height * 0.5, 0.35); }
    this.turn += ((m.opened ? 1 : m.tension * 0.05 + (m.setCount / m.pins.length) * 0.05) - this.turn) * (1 - Math.exp(-dt * 9));
    this.shakeT = this.shakeT.map((v) => Math.max(0, v - dt)); this.flash = this.flash.map((v) => Math.max(0, v - dt * 1.6));
    const px = this.x(m.sel), py = REST - sel.height * LIFT + (sel.set ? 5 : 3), k = 1 - Math.exp(-dt * 26); this.pickX += (px - this.pickX) * k; this.pickY += (py - this.pickY) * k;
  }
  draw(g: CanvasRenderingContext2D, _w: number, _h: number, t: number) {
    const m = this.model, L = 150, R = 652;
    // Housing.
    g.fillStyle = metal(g, 0, 30, 0, 372, 'brass'); round(g, L, 34, R - L, 338, 16); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2; g.stroke(); g.strokeStyle = 'rgba(255,238,190,.35)'; g.lineWidth = 1; round(g, L + 2.5, 36.5, R - L - 5, 333, 14); g.stroke();
    g.save(); round(g, L, 34, R - L, 338, 16); g.clip(); g.globalAlpha = 0.12; g.strokeStyle = '#2a1b05'; for (let y = 38; y < 372; y += 3) { g.beginPath(); g.moveTo(L, y + Math.sin(y * 1.7)); g.lineTo(R, y + Math.cos(y * 2.3)); g.stroke(); } g.restore();
    // Rotating plug.
    const sw = this.turn * 26; g.fillStyle = metal(g, 0, SHEAR - sw, 0, 362 + sw, 'brass'); g.fillRect(L + 14, SHEAR, R - L - 14, 142); g.fillStyle = `rgba(0,0,0,${0.16 + this.turn * 0.2})`; g.fillRect(L + 14, SHEAR, R - L - 14, 142);
    // Keyway.
    g.fillStyle = '#0a0806'; round(g, L - 2, 268, R - L - 26, 64, 7); g.fill(); g.strokeStyle = 'rgba(255,220,150,.25)'; g.stroke();
    const kw = g.createLinearGradient(0, 268, 0, 332); kw.addColorStop(0, 'rgba(0,0,0,.9)'); kw.addColorStop(1, 'rgba(120,84,30,.35)'); g.fillStyle = kw; g.fill();
    // Chambers, springs and pins.
    const bind = m.binding;
    m.pins.forEach((p, i) => {
      const x = this.x(i), hw = 17, stiff = i === bind && !p.set, jig = (this.shakeT[i] > 0 ? Math.sin(t * 90) * 5 * this.shakeT[i] : 0) + (stiff && p.height > 0.02 ? Math.sin(t * 70) * 0.7 : 0);
      g.fillStyle = '#120c05'; round(g, x - hw - 2, TOP - 6, hw * 2 + 4, REST - TOP + 2, 4); g.fill();
      const lift = p.height * LIFT, len = REST - SHEAR - p.target * LIFT, key0 = REST - (p.set ? 0.55 * lift : lift), keyTop = key0 - len, drv = p.set ? SHEAR : keyTop, dl = 40 * p.driver, dTop = drv - dl;
      g.strokeStyle = metal(g, x - hw, 0, x + hw, 0, 'steel'); g.lineWidth = 2.6; g.beginPath(); const coils = 9; for (let c = 0; c <= coils * 8; c++) { const f = c / (coils * 8), a = f * coils * Math.PI * 2; g.lineTo(x + Math.cos(a) * (hw - 4), TOP + (dTop - TOP) * f + Math.sin(a) * 2.6); } g.stroke();
      g.fillStyle = metal(g, x - hw, 0, x + hw, 0, 'steel'); round(g, x - hw + jig, dTop, hw * 2, dl - 1, 3); g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.stroke();
      g.fillStyle = metal(g, x - hw, 0, x + hw, 0, 'copper'); g.beginPath(); g.roundRect(x - hw + jig, keyTop + 1, hw * 2, len - 12, [3, 3, 0, 0]); g.lineTo(x + hw + jig, key0 - 11); g.lineTo(x + 5 + jig, key0); g.lineTo(x - 5 + jig, key0); g.lineTo(x - hw + jig, key0 - 11); g.fill(); g.stroke();
      if (p.set) { g.fillStyle = THEME.good; g.globalAlpha = 0.9; g.fillRect(x - hw, SHEAR - 2, hw * 2, 3); g.globalAlpha = 1; }
      if (stiff && this.pro) { g.strokeStyle = THEME.warn; g.globalAlpha = 0.55 + Math.sin(t * 7) * 0.25; g.lineWidth = 2; round(g, x - hw - 4, dTop - 3, hw * 2 + 8, key0 - dTop + 6, 6); g.stroke(); g.globalAlpha = 1; }
      if (this.flash[i]) glow(g, x, SHEAR, 70, THEME.good, this.flash[i] * 0.8);
      g.font = `600 13px ${FONT}`; g.textAlign = 'center'; g.fillStyle = i === m.sel ? '#1b1204' : 'rgba(30,18,4,.62)'; g.fillText(String(i + 1), x, 352);
      if (i === m.sel) { g.strokeStyle = '#1b1204'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, 347.5, 10, 0, 7); g.stroke(); }
    });
    // Shear line.
    g.setLineDash([7, 5]); g.strokeStyle = THEME.select; g.lineWidth = 1.4; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(L + 14, SHEAR); g.lineTo(R + 14, SHEAR); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    g.font = `600 12px ${FONT}`; g.textAlign = 'left'; g.fillStyle = THEME.select; g.fillText('SHEAR', R + 20, SHEAR - 2); g.fillText('LINE', R + 20, SHEAR + 11);
    // Tension wrench.
    const a = m.tension * 0.12 + this.turn * 0.35; g.save(); g.translate(L + 6, 326); g.rotate(a); g.strokeStyle = metal(g, 0, -6, 0, 8, 'steel'); g.lineWidth = 8; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(40, 0); g.lineTo(-24, 0); g.lineTo(-24, 0); g.quadraticCurveTo(-34, 0, -36, 16); g.lineTo(-52, 92); g.stroke(); g.restore();
    // Pick: handle, shaft and hook.
    const bend = m.binding === m.sel && !m.pins[m.sel].set ? m.pins[m.sel].height * 7 : 0; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 9; const rod = (dy: number) => { g.beginPath(); g.moveTo(-10, 330 + bend + dy); g.quadraticCurveTo(L + 30, 322 + bend + dy, this.pickX - 26, this.pickY + 15 + dy); g.quadraticCurveTo(this.pickX - 6, this.pickY + 15 + dy, this.pickX, this.pickY + dy); g.stroke(); }; rod(3); g.strokeStyle = metal(g, 0, 300, 0, 340, 'steel'); g.lineWidth = 6; rod(0);
    g.fillStyle = metal(g, 0, 316 + bend, 0, 350 + bend, 'dark'); round(g, -14, 319 + bend, 84, 24, 9); g.fill(); g.strokeStyle = this.pro ? 'rgba(240,196,92,.7)' : 'rgba(190,208,224,.35)'; g.lineWidth = 1.5; g.stroke();
    if (m.broken) { g.fillStyle = THEME.danger; g.beginPath(); g.arc(this.pickX - 14, this.pickY + 14, 4, 0, 7); g.fill(); }
    bar(g, 16, 70, 112, 13, m.tension, THEME.select, 'TENSION'); bar(g, 16, 122, 112, 13, m.stress, m.stress > 0.6 ? THEME.danger : THEME.warn, 'PICK STRESS');
    g.fillStyle = THEME.muted; g.fillText('PINS SET', 16, 168); m.pins.forEach((p, i) => { g.fillStyle = p.set ? THEME.good : 'rgba(190,208,224,.22)'; g.beginPath(); g.arc(24 + i * 20, 184, 6, 0, 7); g.fill(); });
  }
}
