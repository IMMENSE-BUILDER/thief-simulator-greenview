import { DIAL, SafeModel, seeded } from './models';
import type { Fx } from './lockpick';
import { FONT, glow, metal, round, THEME, type Hint, type Io, type Minigame } from './shell';

const CX = 236, CY = 216, R = 168;
export class SafeGame implements Minigame {
  readonly kind = 'safe' as const; readonly title = 'Crack the safe'; readonly subtitle: string;
  readonly hints: Hint[] = [{ keys: ['A', 'D'], text: 'or drag: turn' }, { keys: ['Shift'], text: 'turn slowly' }, { keys: ['Wheel'], text: 'one number' }, { keys: ['Space'], text: 'set the wheel' }];
  readonly model: SafeModel;
  private spin = 0; private grab: number | null = null; private trace = new Float32Array(150); private head = 0; private acc = 0; private bump = 0; private jitter = 0; private clock = 0; private open = 0; private mute = 0; private queue = 0;
  constructor(tier: number, readonly scope: boolean, seed: number, private fx: Fx, private failRadius: number) { this.model = new SafeModel(tier, seeded(seed)); this.subtitle = `${this.model.numbers.length}-wheel ${['', 'wall safe', 'fire safe', 'vault'][tier]}${scope ? ', stethoscope on' : ', by touch'}`; }
  private prompt(io: Io) { const m = this.model; io.say(`Wheel ${m.stage + 1}: turn ${m.dir < 0 ? 'right (clockwise)' : 'left (counter-clockwise)'} until you ${this.scope ? 'hear' : 'feel'} the deep notch, then set it`); }
  update(dt: number, io: Io) {
    const m = this.model; this.clock += dt; if (this.clock < 0.1) this.prompt(io);
    if (m.opened) { this.open = Math.min(1, this.open + dt * 1.6); return; }
    // Clockwise lowers the number under the mark, as on a real dial.
    const right = io.key('KeyD') || io.key('ArrowRight'), left = io.key('KeyA') || io.key('ArrowLeft'), slow = io.key('ShiftLeft') || io.key('ShiftRight');
    const want = (+left - +right) * (slow ? 5 : 21); this.spin += (want - this.spin) * (1 - Math.exp(-dt * (want ? 9 : 16)));
    let d = this.spin * dt; if (!want && Math.abs(this.spin) < 0.4) this.spin = 0;
    if (io.mouse.wheel) this.queue -= io.mouse.wheel; if (this.queue) { const s = Math.sign(this.queue) * Math.min(Math.abs(this.queue), dt * 16); d += s; this.queue -= s; }
    const a = Math.atan2(io.mouse.y - CY, io.mouse.x - CX), near = Math.hypot(io.mouse.x - CX, io.mouse.y - CY) < R + 40;
    if (io.mouse.pressed && near) this.grab = a; else if (!io.mouse.down) this.grab = null;
    if (this.grab !== null) { const q = Math.atan2(Math.sin(a - this.grab), Math.cos(a - this.grab)), lim = dt * 6; const k = Math.max(-lim, Math.min(lim, q)); d -= (k / (Math.PI * 2)) * DIAL.size; this.grab += k; }
    this.mute -= dt;
    m.turn(d, (e) => {
      if (e === 'tick' && this.mute <= 0) { this.mute = 0.022; this.fx.sound('dial_tick', 0.96 + (m.pos % 10 < 1 ? 0.12 : 0), this.scope ? 0.4 : 0.3); }
      if (e === 'notch') { this.bump = 1; this.fx.sound('dial_notch', 0.92, this.scope ? 1 : 0.5); }
      if (e === 'ghost') { this.bump = Math.max(this.bump, this.scope ? 0.3 : 0.55); this.fx.sound('dial_notch', 1.35, this.scope ? 0.35 : 0.4); }
    });
    if (io.hit('Space') || io.hit('Enter') || io.hit('KeyE')) m.commit((e) => {
      if (e === 'advance') { this.fx.sound('dial_notch', 0.7); this.prompt(io); }
      if (e === 'wrong') { this.fx.sound('pick_fail', 0.8, 0.7); this.fx.ping(this.failRadius); io.shake(6); io.say(`Nothing there. ${DIAL.tries - m.fails} ${DIAL.tries - m.fails === 1 ? 'try' : 'tries'} before the relocker trips`, 'warn'); }
      if (e === 'lockout') { this.fx.sound('door_locked'); this.fx.ping(this.failRadius * 1.8); io.shake(13); io.say('Relocker tripped: wait for it to reset', 'bad'); io.finish('fail', 1); }
      if (e === 'open') { this.fx.sound('safe_open'); io.say('The bolt slides back', 'good'); io.finish('success', 0.9); }
    });
    this.bump = Math.max(0, this.bump - dt * 3.2); this.jitter = this.bump;
    this.acc += Math.abs(d) * 2.2 + dt * 6; while (this.acc > 1) { this.acc--; this.head = (this.head + 1) % this.trace.length; const s = m.signal; this.trace[this.head] = (this.scope ? s : s > 0.8 ? 0.4 : s * 0.35) * (Math.abs(d) > 1e-4 ? 1 : 0.25) * (this.head % 2 ? 1 : -1) + (Math.random() - 0.5) * (this.scope ? 0.05 : 0.14); }
  }
  draw(g: CanvasRenderingContext2D, _w: number, _h: number, t: number) {
    const m = this.model;
    // Safe door.
    g.fillStyle = metal(g, 0, 0, 480, 430, 'dark'); round(g, 14, 8, 446, 414, 12); g.fill(); g.strokeStyle = 'rgba(190,208,224,.3)'; g.lineWidth = 1.5; g.stroke(); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 5; round(g, 26, 20, 422, 390, 8); g.stroke(); g.strokeStyle = 'rgba(200,220,235,.1)'; g.lineWidth = 1; round(g, 29, 23, 416, 384, 7); g.stroke();
    // Ring and index mark.
    g.save(); g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 24; g.shadowOffsetY = 10; g.fillStyle = metal(g, CX - R, CY - R, CX + R, CY + R, 'steel'); g.beginPath(); g.arc(CX, CY, R + 15, 0, 7); g.fill(); g.restore(); g.fillStyle = '#0c1013'; g.beginPath(); g.arc(CX, CY, R + 4, 0, 7); g.fill();
    if (this.jitter) glow(g, CX, CY - R, 60, this.scope ? THEME.good : THEME.select, this.jitter * (this.scope ? 0.9 : 0.4));
    // Dial face.
    g.save(); g.translate(CX + Math.sin(t * 95) * this.jitter * 1.6, CY); g.rotate(-(m.pos / DIAL.size) * Math.PI * 2); const face = g.createConicGradient(0.6, 0, 0); for (let i = 0; i <= 8; i++) face.addColorStop(i / 8, i % 2 ? '#262e35' : '#151a1f'); g.fillStyle = face; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    for (let i = 0; i < DIAL.size; i++) { const a = (i / DIAL.size) * Math.PI * 2, big = i % 10 === 0, half = i % 5 === 0; g.save(); g.rotate(a); g.fillStyle = big ? '#fff' : half ? '#cfdae2' : '#8b9aa5'; g.fillRect(-(big ? 1.5 : 0.8), -R + 5, big ? 3 : 1.6, big ? 20 : half ? 15 : 9); if (big) { g.font = `700 21px ${FONT}`; g.textAlign = 'center'; g.fillText(String(i), 0, -R + 46); } g.restore(); }
    // Knurled knob.
    g.fillStyle = metal(g, -76, -76, 76, 76, 'steel'); g.beginPath(); for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2, r = i % 2 ? 77 : 81; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; g.stroke(); g.fillStyle = metal(g, 60, 60, -60, -60, 'steel'); g.beginPath(); g.arc(0, 0, 62, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; for (let r = 12; r < 62; r += 5) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); } g.fillStyle = THEME.danger; g.fillRect(-2, -60, 4, 20); g.restore();
    g.fillStyle = THEME.danger; g.beginPath(); g.moveTo(CX, CY - R + 1); g.lineTo(CX - 9, CY - R - 19); g.lineTo(CX + 9, CY - R - 19); g.fill();
    // Direction arrow.
    if (!m.opened) { const cw = m.dir < 0, a0 = -Math.PI / 2 + (cw ? 0.24 : -0.24), a1 = a0 + (cw ? 0.75 : -0.75), r = R + 27; g.strokeStyle = m.engaged ? THEME.good : THEME.warn; g.globalAlpha = 0.65 + Math.sin(t * 5) * 0.3; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.arc(CX, CY, r, a0, a1, !cw); g.stroke(); const ex = CX + Math.cos(a1) * r, ey = CY + Math.sin(a1) * r, d = a1 + (cw ? Math.PI / 2 : -Math.PI / 2); g.beginPath(); g.moveTo(ex + Math.cos(d + 2.5) * 13, ey + Math.sin(d + 2.5) * 13); g.lineTo(ex, ey); g.lineTo(ex + Math.cos(d - 2.5) * 13, ey + Math.sin(d - 2.5) * 13); g.stroke(); g.globalAlpha = 1; }
    // Listening trace.
    const x0 = 486, w = 258; g.font = `600 13px ${FONT}`; g.textAlign = 'left'; g.fillStyle = THEME.muted; g.fillText(this.scope ? 'STETHOSCOPE' : 'FINGERTIPS', x0, 32); g.fillStyle = '#050b0f'; round(g, x0, 42, w, 122, 6); g.fill(); g.strokeStyle = THEME.line; g.lineWidth = 1; g.stroke(); g.strokeStyle = this.scope ? THEME.good : THEME.muted; g.lineWidth = 1.8; g.beginPath(); const n = this.trace.length; for (let i = 0; i < n; i++) g.lineTo(x0 + 6 + (i / (n - 1)) * (w - 12), 103 + this.trace[(this.head + 1 + i) % n] * 52); g.stroke();
    if (!this.scope) { g.font = `400 13px ${FONT}`; g.fillStyle = THEME.muted; g.fillText('A stethoscope makes the notch clear', x0, 182); }
    // Wheels.
    g.font = `600 13px ${FONT}`; g.fillStyle = THEME.muted; g.fillText('WHEELS', x0, 216); const k = m.numbers.length, gap = w / k; m.numbers.forEach((v, i) => { const x = x0 + gap * (i + 0.5), y = 256, ok = i < m.stage; g.fillStyle = metal(g, x - 26, y - 26, x + 26, y + 26, ok ? 'brass' : 'dark'); g.beginPath(); g.arc(x, y, 27, 0, 7); g.fill(); g.strokeStyle = ok ? THEME.good : i === m.stage ? THEME.select : THEME.line; g.lineWidth = i === m.stage ? 2.5 : 1.5; g.stroke(); g.font = `700 20px ${FONT}`; g.textAlign = 'center'; g.fillStyle = ok ? '#1b1204' : i === m.stage ? THEME.text : THEME.muted; g.fillText(ok ? String(v) : i === m.stage ? String(Math.round(m.pos) % DIAL.size) : '?', x, y + 7); });
    g.font = `600 13px ${FONT}`; g.textAlign = 'left'; g.fillStyle = THEME.muted; g.fillText('TRIES LEFT', x0, 322); for (let i = 0; i < DIAL.tries; i++) { g.fillStyle = i < DIAL.tries - m.fails ? THEME.warn : 'rgba(190,208,224,.16)'; round(g, x0 + i * 40, 332, 32, 8, 3); g.fill(); }
    // Bolt bar slides when the last wheel falls in.
    g.fillStyle = '#080b0e'; round(g, x0, 364, w, 40, 6); g.fill(); g.strokeStyle = THEME.line; g.stroke(); const e = this.open * this.open * (3 - 2 * this.open); for (let i = 0; i < 3; i++) { g.fillStyle = metal(g, 0, 370, 0, 398, 'steel'); round(g, x0 + 16 + i * 80 + e * 34, 371, 56, 26, 4); g.fill(); }
  }
}
