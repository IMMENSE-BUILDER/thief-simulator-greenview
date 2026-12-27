import { CUT, GlassCutModel, seeded } from './models';
import type { Fx } from './lockpick';
import { bar, FONT, glow, metal, round, THEME, type Hint, type Io, type Minigame } from './shell';

const CX = 420, CY = 215, R = 142;
export class GlassCutGame implements Minigame {
  readonly kind = 'glasscut' as const; readonly title = 'Cut the glass'; readonly subtitle: string;
  readonly hints: Hint[] = [{ keys: ['Click'], text: 'hold and trace the ring' }, { keys: ['Space'], text: 'hold to cut' }, { keys: ['A', 'D'], text: 'along the ring' }, { keys: ['W', 'S'], text: 'out and in' }];
  readonly model: GlassCutModel;
  private x = 0; private y = -1; private down = false; private ang = -Math.PI / 2; private rad = 1; private mouse = false; private cracks: { p: [number, number][]; w: number }[] = []; private specks: { x: number; y: number; vx: number; vy: number; l: number }[] = [];
  private lift = 0; private clock = 0; private rng: () => number; private drift = 0; private warned = 0;
  constructor(tier: number, what: string, seed: number, private fx: Fx) { this.model = new GlassCutModel(tier); this.subtitle = `${what}, ${['', 'float', 'laminated', 'security'][tier]} glass`; this.rng = seeded(seed); }
  private crack(big: boolean) {
    const a = Math.atan2(this.y, this.x), n = big ? 5 : 3;
    for (let i = 0; i < n; i++) { let d = a + (this.rng() - 0.5) * 2.4, x = this.x, y = this.y; const p: [number, number][] = [[x, y]]; for (let k = 0; k < (big ? 9 : 5); k++) { d += (this.rng() - 0.5) * 0.9; const l = 0.07 + this.rng() * 0.2; x += Math.cos(d) * l; y += Math.sin(d) * l; p.push([x, y]); } this.cracks.push({ p, w: 0.8 + this.rng() * 1.4 }); }
  }
  update(dt: number, io: Io) {
    const m = this.model; this.clock += dt;
    if (this.clock < 0.1) io.say('Trace the full ring. Stay in the band and keep a steady pace');
    if (m.finished) { this.lift = Math.min(1, this.lift + dt * 1.8); return; }
    if (io.mouse.moved && (io.mouse.inside || io.mouse.down)) this.mouse = true;
    const keys = io.key('KeyA') || io.key('KeyD') || io.key('KeyW') || io.key('KeyS') || io.key('Space') || io.key('ArrowLeft') || io.key('ArrowRight') || io.key('ArrowUp') || io.key('ArrowDown');
    if (keys && this.mouse) { this.mouse = false; this.ang = Math.atan2(this.y, this.x); this.rad = Math.min(1.35, Math.max(0.6, Math.hypot(this.x, this.y))); }
    if (this.mouse) { this.x = (io.mouse.x - CX) / R; this.y = (io.mouse.y - CY) / R; this.down = io.mouse.down; }
    else {
      const along = +(io.key('KeyD') || io.key('ArrowRight')) - +(io.key('KeyA') || io.key('ArrowLeft')), out = +(io.key('KeyW') || io.key('ArrowUp')) - +(io.key('KeyS') || io.key('ArrowDown'));
      this.down = io.key('Space'); this.ang += along * dt * 1.05;
      // Hand tremor: with keys the wheel wanders off the line and has to be steered back.
      this.drift += (this.rng() - 0.5) * dt * 6 - this.drift * dt * 0.8; if (along && this.down) this.rad += this.drift * dt * 0.16;
      this.rad = Math.min(1.35, Math.max(0.6, this.rad + out * dt * 0.24)); this.x = Math.cos(this.ang) * this.rad; this.y = Math.sin(this.ang) * this.rad;
    }
    m.step(dt, this.x, this.y, this.down, (e) => {
      if (e === 'scratch') this.fx.sound('glass_scratch', 0.92 + this.rng() * 0.2, 0.5);
      if (e === 'crack') { this.crack(false); this.fx.sound('glass_scratch', 1.7, 1); this.fx.ping(3); io.shake(5); io.say(m.fast ? 'Too fast: the glass is cracking' : 'Off the line: the glass is cracking', 'warn'); }
      if (e === 'shatter') { this.crack(true); this.crack(true); this.crack(true); this.fx.sound('glass_shatter'); io.shake(18); io.say('The pane shattered', 'bad'); io.finish('fail', 0.8); }
      if (e === 'done') { this.fx.sound('glass_pop'); io.say('Clean cut', 'good'); io.finish('success', 0.85); }
    });
    if (this.down && Math.abs(m.off) <= m.band && this.rng() < dt * 40) this.specks.push({ x: this.x, y: this.y, vx: (this.rng() - 0.5) * 0.8, vy: -this.rng() * 0.5, l: 0.5 });
    if (this.down && Math.abs(m.off) > m.band && (this.warned -= dt) < 0) { this.warned = 0.7; io.say(m.off > 0 ? 'Ease back in' : 'Ease back out', 'warn'); }
    this.specks = this.specks.filter((s) => { s.l -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += dt * 2.4; return s.l > 0; });
  }
  draw(g: CanvasRenderingContext2D, _w: number, _h: number, t: number) {
    const m = this.model, X = 176, Y = 14, WW = 488, HH = 402;
    // Sash and pane: a dim room behind, streaked reflections in front.
    g.fillStyle = metal(g, X, 0, X + WW, 0, 'dark'); round(g, X - 14, Y - 8, WW + 28, HH + 16, 8); g.fill(); g.save(); g.beginPath(); g.rect(X, Y, WW, HH); g.clip();
    const bg = g.createLinearGradient(X, Y, X + WW, Y + HH); bg.addColorStop(0, '#16283a'); bg.addColorStop(0.5, '#0c1722'); bg.addColorStop(1, '#1c2a33'); g.fillStyle = bg; g.fillRect(X, Y, WW, HH);
    g.globalAlpha = 0.5; g.fillStyle = '#0a121a'; g.fillRect(X + 40, 230, 130, 190); g.fillRect(X + 330, 150, 90, 270); glow(g, X + 372, 122, 95, '#c98b45', 0.45); g.globalAlpha = 0.07; g.fillStyle = '#dff2ff'; for (const [a, b] of [[30, 90], [150, 34], [330, 120]]) { g.beginPath(); g.moveTo(X + a + 150, Y); g.lineTo(X + a + 150 + b, Y); g.lineTo(X + a - 90 + b, Y + HH); g.lineTo(X + a - 90, Y + HH); g.fill(); } g.globalAlpha = 1;
    // Tolerance band and guide.
    g.strokeStyle = 'rgba(169,220,240,.12)'; g.lineWidth = m.band * R * 2; g.beginPath(); g.arc(CX, CY, R, 0, 7); g.stroke(); g.setLineDash([5, 7]); g.strokeStyle = 'rgba(169,220,240,.6)'; g.lineWidth = 1.3; g.beginPath(); g.arc(CX, CY, R, 0, 7); g.stroke(); g.setLineDash([]);
    // Lifted disc.
    if (this.lift) { const k = this.lift * this.lift; g.fillStyle = '#04070a'; g.beginPath(); g.arc(CX, CY, R - 1, 0, 7); g.fill(); g.save(); g.translate(CX + k * 40, CY - k * 26); g.scale(1 + k * 0.08, 1 + k * 0.08); g.fillStyle = 'rgba(150,200,225,.16)'; g.strokeStyle = 'rgba(225,245,255,.85)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, R - 2, 0, 7); g.fill(); g.stroke(); g.restore(); }
    // Finished cut: bright bevel over a dark groove.
    const seg = (Math.PI * 2) / CUT.bins; for (const [w, c] of [[5, 'rgba(4,10,14,.75)'], [2.2, 'rgba(232,248,255,.95)']] as const) { g.strokeStyle = c; g.lineWidth = w; for (let i = 0; i < CUT.bins; i++) if (m.done[i]) { let j = i; while (j + 1 < CUT.bins && m.done[j + 1]) j++; g.beginPath(); g.arc(CX, CY, R, i * seg - 0.005, (j + 1) * seg + 0.005); g.stroke(); i = j; } }
    for (const c of this.cracks) { g.beginPath(); c.p.forEach(([x, y]) => g.lineTo(CX + x * R, CY + y * R)); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = c.w + 1.6; g.stroke(); g.strokeStyle = 'rgba(225,243,255,.85)'; g.lineWidth = c.w; g.stroke(); }
    for (const s of this.specks) { g.fillStyle = `rgba(230,248,255,${s.l * 1.6})`; g.fillRect(CX + s.x * R, CY + s.y * R, 2, 2); }
    // Suction cup, radius arm and cutting wheel.
    const px = CX + this.x * R, py = CY + this.y * R, ox = CX + (this.lift ? this.lift ** 2 * 40 : 0), oy = CY - (this.lift ? this.lift ** 2 * 26 : 0); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(ox + 4, oy + 6); g.lineTo(px + 4, py + 6); g.stroke(); g.strokeStyle = metal(g, ox, oy - 4, ox + 4, oy + 6, 'steel'); g.lineWidth = 6; g.beginPath(); g.moveTo(ox, oy); g.lineTo(px, py); g.stroke();
    const cup = g.createRadialGradient(ox - 12, oy - 14, 3, ox, oy, 42); cup.addColorStop(0, '#5d6871'); cup.addColorStop(0.6, '#22292f'); cup.addColorStop(1, '#0d1114'); g.fillStyle = cup; g.beginPath(); g.arc(ox, oy, 40, 0, 7); g.fill(); g.strokeStyle = 'rgba(200,220,235,.3)'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = metal(g, ox - 14, oy - 14, ox + 14, oy + 14, 'steel'); g.beginPath(); g.arc(ox, oy, 13, 0, 7); g.fill();
    const bad = this.down && Math.abs(m.off) > m.band; g.fillStyle = metal(g, px - 12, py - 12, px + 12, py + 12, 'brass'); g.beginPath(); g.arc(px, py, this.down ? 11 : 13, 0, 7); g.fill(); g.strokeStyle = bad ? THEME.danger : this.down ? THEME.good : 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.stroke(); if (this.down) glow(g, px, py, 34, bad ? THEME.danger : '#cfeeff', 0.5 + Math.sin(t * 40) * 0.12);
    g.restore();
    bar(g, 14, 62, 132, 13, m.progress, THEME.select, 'CUT'); bar(g, 14, 114, 132, 13, m.integrity, m.integrity < 0.4 ? THEME.danger : THEME.good, 'GLASS');
    g.font = `600 12px ${FONT}`; g.textAlign = 'left'; g.fillStyle = THEME.muted; g.fillText('DEVIATION', 14, 160); g.fillStyle = 'rgba(8,12,16,.7)'; g.fillRect(14, 167, 132, 14); g.fillStyle = 'rgba(143,214,148,.28)'; const bw = (m.band / 0.3) * 66; g.fillRect(80 - bw, 167, bw * 2, 14); g.fillStyle = Math.abs(m.off) > m.band ? THEME.danger : THEME.text; g.fillRect(79 + Math.max(-0.3, Math.min(0.3, m.off)) * 220, 164, 3, 20);
  }
}
