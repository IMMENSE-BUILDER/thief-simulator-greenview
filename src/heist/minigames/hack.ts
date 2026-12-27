import { HACK, HACK_HOLD, HackModel, seeded } from './models';
import type { Fx } from './lockpick';
import { FONT, glow, metal, round, THEME, type Hint, type Io, type Minigame } from './shell';

const X = 40, Y = 40, SW = 560, SH = 236;
export class HackGame implements Minigame {
  readonly kind = 'hack' as const; readonly title = 'Align the signal'; readonly subtitle: string;
  readonly hints: Hint[] = [{ keys: ['Mouse'], text: 'side to side: phase, up and down: frequency' }, { keys: ['A', 'D'], text: 'phase' }, { keys: ['W', 'S'], text: 'frequency' }];
  readonly model: HackModel;
  private burst = 0; private clock = 0; private code: string[]; private mouse = false; private ox = 0; private oy = 0;
  constructor(tier: number, what: string, seed: number, private fx: Fx, private failRadius: number) { const r = seeded(seed ^ 0x51f3); this.model = new HackModel(tier, seeded(seed)); this.subtitle = `${what}, ${this.model.stages} channels`; this.code = Array.from({ length: this.model.stages }, () => Math.floor(r() * 0xffff).toString(16).toUpperCase().padStart(4, '0')); }
  update(dt: number, io: Io) {
    const m = this.model; this.clock += dt; this.burst = Math.max(0, this.burst - dt * 2);
    if (this.clock < 0.1) io.say('Lay your wave over the ghost wave and hold it there');
    // Relative mouse control: the wave never jumps when the pointer enters.
    if (io.mouse.moved) { if (this.mouse) m.tune(m.freq - (io.mouse.y - this.oy) * 0.014, m.phase + (io.mouse.x - this.ox) * 0.0022); this.mouse = true; this.ox = io.mouse.x; this.oy = io.mouse.y; }
    const px = +(io.key('KeyD') || io.key('ArrowRight')) - +(io.key('KeyA') || io.key('ArrowLeft')), fy = +(io.key('KeyW') || io.key('ArrowUp')) - +(io.key('KeyS') || io.key('ArrowDown')), slow = io.key('ShiftLeft') ? 0.35 : 1;
    if (px || fy) m.tune(m.freq + fy * dt * 1.15 * slow, m.phase + px * dt * 0.42 * slow);
    if (io.mouse.wheel) m.tune(m.freq - io.mouse.wheel * 0.06, m.phase);
    m.step(dt, (e) => {
      if (e === 'beep') this.fx.sound('hack_beep', 0.7 + m.match * 0.9, 0.25 + m.match * 0.3);
      if (e === 'lock') { this.burst = 1; this.fx.sound('hack_lock', 0.9 + m.stage * 0.12); io.say(m.stage < m.stages ? `Channel ${m.stage} locked` : 'Access granted', 'good'); }
      if (e === 'done') { this.fx.sound('hack_done'); io.finish('success', 0.8); }
      if (e === 'timeout') { this.fx.sound('hack_fail'); this.fx.ping(this.failRadius); io.shake(12); io.say('Timed out: keypad locked', 'bad'); io.finish('fail', 1); }
    });
  }
  draw(g: CanvasRenderingContext2D, _w: number, _h: number, t: number) {
    const m = this.model, mid = Y + SH / 2;
    g.fillStyle = metal(g, 0, 10, 0, 420, 'dark'); round(g, 14, 12, 732, 404, 14); g.fill(); g.strokeStyle = 'rgba(190,208,224,.28)'; g.lineWidth = 1.5; g.stroke();
    for (const [x, y] of [[30, 28], [730, 28], [30, 400], [730, 400]]) { g.fillStyle = metal(g, x - 5, y - 5, x + 5, y + 5, 'steel'); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.strokeStyle = '#1a1f24'; g.beginPath(); g.moveTo(x - 3, y - 2); g.lineTo(x + 3, y + 2); g.stroke(); }
    // Scope.
    g.save(); round(g, X, Y, SW, SH, 9); const bg = g.createRadialGradient(X + SW / 2, mid, 20, X + SW / 2, mid, 330); bg.addColorStop(0, '#0d2a2c'); bg.addColorStop(1, '#040b0e'); g.fillStyle = bg; g.fill(); g.clip(); g.strokeStyle = 'rgba(120,220,210,.11)'; g.lineWidth = 1; for (let i = 1; i < 14; i++) { g.beginPath(); g.moveTo(X + (i * SW) / 14, Y); g.lineTo(X + (i * SW) / 14, Y + SH); g.stroke(); } for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(X, Y + (i * SH) / 6); g.lineTo(X + SW, Y + (i * SH) / 6); g.stroke(); }
    const wave = (f: number, p: number, noise: number) => { g.beginPath(); for (let i = 0; i <= 280; i++) { const u = i / 280, env = 0.55 + 0.45 * Math.sin(u * Math.PI), y = Math.sin((u * f + p) * Math.PI * 2) * 78 * env + Math.sin(u * 210 + t * 61) * noise + Math.sin(u * 97 - t * 43) * noise; g.lineTo(X + u * SW, mid + y); } };
    wave(m.target.freq, m.target.phase, 0); g.strokeStyle = 'rgba(240,196,92,.2)'; g.lineWidth = 17; g.stroke(); g.setLineDash([9, 6]); g.strokeStyle = THEME.warn; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
    const c = m.aligned ? THEME.good : THEME.select; wave(m.freq, m.phase, (1 - m.match) * 4 + 0.4); g.shadowColor = c; g.shadowBlur = 14; g.strokeStyle = c; g.lineWidth = 3; g.stroke(); g.shadowBlur = 0;
    const sx = X + ((t * 0.45) % 1) * SW, sg = g.createLinearGradient(sx - 60, 0, sx, 0); sg.addColorStop(0, 'rgba(160,255,240,0)'); sg.addColorStop(1, 'rgba(160,255,240,.1)'); g.fillStyle = sg; g.fillRect(sx - 60, Y, 60, SH); g.fillStyle = 'rgba(0,0,0,.14)'; for (let y = Y; y < Y + SH; y += 3) g.fillRect(X, y, SW, 1);
    if (this.burst) { g.fillStyle = `rgba(143,214,148,${this.burst * 0.22})`; g.fillRect(X, Y, SW, SH); } g.restore(); g.strokeStyle = 'rgba(190,208,224,.3)'; g.lineWidth = 1.5; round(g, X, Y, SW, SH, 9); g.stroke();
    if (m.hold > 0) { g.strokeStyle = THEME.good; g.lineWidth = 4; g.beginPath(); g.arc(X + SW - 28, Y + 28, 13, -Math.PI / 2, -Math.PI / 2 + Math.min(1, m.hold / HACK_HOLD) * Math.PI * 2); g.stroke(); }
    // Knobs show the two controls.
    const knob = (x: number, y: number, a: number, label: string, ok: boolean) => { glow(g, x, y, 50, ok ? THEME.good : THEME.select, ok ? 0.35 : 0.1); g.fillStyle = metal(g, x - 28, y - 28, x + 28, y + 28, 'steel'); g.beginPath(); for (let i = 0; i < 48; i++) { const q = (i / 48) * 6.283, r = i % 2 ? 28 : 30.5; g.lineTo(x + Math.cos(q + a) * r, y + Math.sin(q + a) * r); } g.fill(); g.fillStyle = metal(g, x + 20, y + 20, x - 20, y - 20, 'dark'); g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill(); g.strokeStyle = ok ? THEME.good : THEME.text; g.lineWidth = 3; g.beginPath(); g.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.lineTo(x + Math.cos(a) * 20, y + Math.sin(a) * 20); g.stroke(); g.font = `600 13px ${FONT}`; g.textAlign = 'center'; g.fillStyle = ok ? THEME.good : THEME.muted; g.fillText(label, x, y + 49); };
    const tier = Math.min(3, m.stages - 1); knob(86, 332, -2.4 + ((m.freq - HACK.fMin) / (HACK.fMax - HACK.fMin)) * 4.8 - Math.PI / 2, 'FREQUENCY', m.freqErr < HACK.freqTol[tier]); knob(190, 332, m.phase * Math.PI * 2 - Math.PI / 2, 'PHASE', m.phaseErr < HACK.phaseTol[tier]);
    // Channels.
    for (let i = 0; i < m.stages; i++) { const x = 262 + i * 86, on = i < m.stage, cur = i === m.stage; g.fillStyle = on ? 'rgba(143,214,148,.16)' : 'rgba(6,11,15,.75)'; round(g, x, 304, 76, 58, 5); g.fill(); g.strokeStyle = on ? THEME.good : cur ? THEME.select : THEME.line; g.lineWidth = cur ? 2 : 1; g.stroke(); g.font = `600 11px ${FONT}`; g.textAlign = 'center'; g.fillStyle = THEME.muted; g.fillText(`CH ${i + 1}`, x + 38, 321); g.font = `700 22px ${FONT}`; g.fillStyle = on ? THEME.good : cur ? THEME.text : 'rgba(159,176,189,.4)'; g.fillText(on ? this.code[i] : cur ? this.code[i].split('').map((ch, k) => (m.match > 0.4 + k * 0.17 ? ch : '0123456789ABCDEF'[(Math.floor(t * 24) + k * 5) % 16])).join('') : '----', x + 38, 347); }
    // Match and time.
    const lx = 632, lh = SH; g.font = `600 12px ${FONT}`; g.textAlign = 'center'; for (const [i, v, name] of [[0, m.match, 'MATCH'], [1, m.left / m.limit, 'TIME']] as const) { const x = lx + i * 50; g.fillStyle = THEME.muted; g.fillText(name, x + 16, 34); for (let s = 0; s < 18; s++) { const lit = s / 18 < v; g.fillStyle = !lit ? 'rgba(190,208,224,.1)' : i ? (v < 0.25 ? THEME.danger : v < 0.5 ? THEME.warn : THEME.select) : s > 13 ? THEME.good : THEME.warn; g.fillRect(x, Y + lh - 10 - s * 13, 32, 9); } }
    g.font = `700 24px ${FONT}`; g.fillStyle = m.left < 6 ? THEME.danger : THEME.text; g.fillText(`${m.left.toFixed(1)} s`, 682, 340);
  }
}
