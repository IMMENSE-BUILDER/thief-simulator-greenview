import * as THREE from 'three';
import { mulberry } from '../../audio/dsp';
import { HOUSES } from '../../data/compile';

type Paint = (g: CanvasRenderingContext2D, w: number, h: number, r: () => number) => void;
export function texture(w: number, h: number, seed: number, paint: Paint, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d')!, w, h, mulberry(seed));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const speckle = (g: CanvasRenderingContext2D, w: number, h: number, r: () => number, n: number, max: number, dark: string, light: string) => { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? dark : light; const s = r() * max; g.fillRect(r() * w, r() * h, s, s); } };
const stain = (g: CanvasRenderingContext2D, x: number, y: number, s: number, rgba: [number, number, number, number]) => { const q = g.createRadialGradient(x, y, 0, x, y, s), [a, b, c, d] = rgba; q.addColorStop(0, `rgba(${a},${b},${c},${d})`); q.addColorStop(0.7, `rgba(${a},${b},${c},${d * 0.55})`); q.addColorStop(1, `rgba(${a},${b},${c},0)`); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); };

/** Albedo and roughness are painted together so oil is dark and shiny in the same place. */
export function concreteFloor(): { map: THREE.Texture; rough: THREE.Texture } {
  const spots = Array.from({ length: 5 }, (_, k) => { const r = mulberry(k * 91 + 5), x = r(), y = r(), s = 0.03 + r() * 0.05, d = r() * 0.6; return Array.from({ length: 9 }, () => [x + (r() - 0.5) * s * 2.6, y + (r() - 0.5) * s * 1.8, s * (0.3 + r() * 0.8), d] as const); }).flat();
  const cracks = (g: CanvasRenderingContext2D, w: number, h: number, r: () => number) => { for (let k = 0; k < 5; k++) { let x = r() * w, y = r() * h, a = r() * 6; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 40; i++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); } g.stroke(); } };
  return {
    map: texture(1024, 1024, 3, (g, w, h, r) => {
      g.fillStyle = '#6d6c68'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) stain(g, r() * w, r() * h, 60 + r() * 170, r() < 0.5 ? [52, 51, 49, 0.2] : [142, 139, 131, 0.16]);
      speckle(g, w, h, r, 26000, 2.2, 'rgba(38,37,35,.2)', 'rgba(190,186,176,.13)');
      for (const [x, y, s, k] of spots) stain(g, x * w, y * h, s * w, [22, 20, 18, 0.12 + k * 0.2]);
      g.strokeStyle = 'rgba(26,25,24,.6)'; g.lineWidth = 1.3; cracks(g, w, h, r);
      g.strokeStyle = 'rgba(30,29,28,.75)'; g.lineWidth = 5; g.strokeRect(0, 0, w, h);
    }),
    rough: texture(512, 512, 4, (g, w, h, r) => { g.fillStyle = 'rgb(0,200,0)'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 9000, 3, 'rgba(0,150,0,.3)', 'rgba(0,250,0,.3)'); for (const [x, y, s] of spots) stain(g, x * w, y * h, s * w, [0, 105, 0, 0.45]); }, false),
  };
}
export const blockWall = () => texture(1024, 512, 7, (g, w, h, r) => {
  g.fillStyle = '#474d4f'; g.fillRect(0, 0, w, h);
  const bw = w / 8, bh = h / 8;
  for (let j = 0; j < 8; j++) for (let i = -1; i < 9; i++) { const x = i * bw + (j % 2 ? bw / 2 : 0), v = 0.86 + ((i * 7 + 8 * 7 + j * 13) % 9) * 0.022; g.fillStyle = `rgb(${120 * v},${124 * v},${120 * v})`; g.fillRect(x + 2, j * bh + 2, bw - 4, bh - 4); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 2, j * bh + 2, bw - 4, 2); }
  speckle(g, w, h, r, 22000, 2.4, 'rgba(28,32,33,.24)', 'rgba(205,210,204,.1)');
  for (let i = 0; i < 14; i++) stain(g, r() * w, r() * h, 40 + r() * 120, [42, 38, 32, 0.22]);
});
/** Old gloss paint on the lower wall, chipped along its top edge. Transparent where the block shows through. */
export const dado = () => texture(1024, 256, 29, (g, w, h, r) => {
  g.clearRect(0, 0, w, h); const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(46,66,62,.9)'); q.addColorStop(0.8, 'rgba(38,54,51,.92)'); q.addColorStop(1, 'rgba(18,24,24,.96)'); g.fillStyle = q; g.fillRect(0, 6, w, h);
  g.fillStyle = 'rgba(186,176,140,.55)'; g.fillRect(0, 6, w, 5);
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 110; i++) { const y = r() < 0.6 ? 6 + r() * 14 : r() * h; g.globalAlpha = 0.35 + r() * 0.5; g.beginPath(); g.ellipse(r() * w, y, 2 + r() * 11, 1 + r() * 4, r() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; for (let i = 0; i < 30; i++) { const x = r() * w; g.fillStyle = `rgba(14,16,14,${0.05 + r() * 0.12})`; g.fillRect(x, r() * 80, 1 + r() * 3, 60 + r() * 150); }
});
export const wood = (base: [number, number, number], seed: number) => texture(1024, 256, seed, (g, w, h, r) => {
  const planks = 3;
  for (let p = 0; p < planks; p++) {
    const v = 0.86 + r() * 0.28, y0 = (p * h) / planks; g.fillStyle = `rgb(${base.map((c) => c * v).join()})`; g.fillRect(0, y0, w, h / planks);
    for (let i = 0; i < 46; i++) { const y = y0 + r() * (h / planks), a = r() * 3; g.strokeStyle = `rgba(${base.map((c) => c * (r() < 0.6 ? 0.55 : 1.25)).join()},${0.12 + r() * 0.2})`; g.lineWidth = 0.6 + r() * 1.4; g.beginPath(); for (let x = 0; x <= w; x += 32) g.lineTo(x, Math.min(y0 + h / planks, y + Math.sin(x * 0.007 + a) * 4)); g.stroke(); }
    g.fillStyle = 'rgba(16,10,6,.8)'; g.fillRect(0, y0, w, 2);
  }
  for (let i = 0; i < 7; i++) stain(g, r() * w, r() * h, 16 + r() * 50, [20, 13, 8, 0.4]);
});
export const pegboard = () => texture(512, 256, 11, (g, w, h, r) => { g.fillStyle = '#7d6547'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 9000, 2, 'rgba(60,44,28,.25)', 'rgba(190,160,120,.14)'); g.fillStyle = '#1e160e'; for (let x = 8; x < w; x += 16) for (let y = 8; y < h; y += 16) { g.beginPath(); g.arc(x, y, 2.1, 0, 7); g.fill(); } });

/** Corkboard with six real floor plans, photos, notes and red string. */
export const corkboard = () => texture(1536, 896, 13, (g, w, h, r) => {
  g.fillStyle = '#9a7148'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 42000, 4, 'rgba(66,42,22,.35)', 'rgba(214,176,128,.28)');
  const pins: [number, number][] = [], paper = (x: number, y: number, a: number, pw: number, ph: number, fill: string, body: () => void) => { g.save(); g.translate(x, y); g.rotate(a); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 14; g.shadowOffsetY = 6; g.fillStyle = fill; g.fillRect(-pw / 2, -ph / 2, pw, ph); g.shadowColor = 'transparent'; body(); g.restore(); };
  HOUSES.forEach((q, i) => {
    const x = 210 + (i % 3) * 470 + (r() - 0.5) * 50, y = 205 + Math.floor(i / 3) * 440 + (r() - 0.5) * 40, a = (r() - 0.5) * 0.13;
    paper(x, y, a, 300, 250, '#d9d2bd', () => {
      const f = q.footprint, k = Math.min(250 / (f.x1 - f.x0), 165 / (f.z1 - f.z0));
      g.strokeStyle = '#2c3d52'; g.lineWidth = 2.4;
      for (const m of q.rooms.filter((m) => !m.level)) g.strokeRect((m.x0 - (f.x0 + f.x1) / 2) * k, (m.z0 - (f.z0 + f.z1) / 2) * k - 14, (m.x1 - m.x0) * k, (m.z1 - m.z0) * k);
      g.fillStyle = '#2a2a2a'; g.font = "700 25px 'Roboto Condensed', sans-serif"; g.textAlign = 'center'; g.fillText(`${q.number} ${q.name}`, 0, 110, 280);
      if (i > 1) { g.strokeStyle = 'rgba(178,36,30,.85)'; g.lineWidth = 5; g.beginPath(); g.ellipse((r() - 0.5) * 120, (r() - 0.5) * 60 - 14, 34, 26, 0.2, 0, 7); g.stroke(); }
    });
    pins.push([x, y - 108]);
    const px = x + 165 + r() * 20, py = y - 40 + r() * 90;
    if (i % 3 !== 2) paper(px, py, (r() - 0.5) * 0.4, 116, 134, '#ece8dd', () => { const s = g.createLinearGradient(0, -58, 0, 30); s.addColorStop(0, '#1d2a3c'); s.addColorStop(1, '#4a4d55'); g.fillStyle = s; g.fillRect(-50, -58, 100, 90); g.fillStyle = '#10161d'; g.beginPath(); g.moveTo(-38, 32); g.lineTo(-38, -8); g.lineTo(0, -34); g.lineTo(38, -8); g.lineTo(38, 32); g.fill(); g.fillStyle = '#f0c878'; g.fillRect(-22, 0, 14, 16); g.fillRect(8, 0, 14, 16); });
    if (i % 2) paper(x - 150, y + 92, (r() - 0.5) * 0.3, 104, 100, i % 4 === 1 ? '#e3c95e' : '#9cc3b0', () => { g.strokeStyle = 'rgba(30,30,40,.75)'; g.lineWidth = 2.2; for (let k = 0; k < 4; k++) { g.beginPath(); for (let t = -38; t < 30 + r() * 10; t += 5) g.lineTo(t, -26 + k * 18 + (r() - 0.5) * 6); g.stroke(); } });
  });
  g.strokeStyle = '#b3261e'; g.lineWidth = 3.4; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 5; g.shadowOffsetY = 4;
  for (const [a, b] of [[0, 1], [1, 4], [4, 2], [2, 5], [3, 4], [4, 5]]) { g.beginPath(); g.moveTo(...pins[a]); g.lineTo(...pins[b]); g.stroke(); }
  for (const [x, y] of pins) { g.fillStyle = '#d8372c'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(x - 3, y - 3, 2.6, 0, 7); g.fill(); }
});
export const glow = () => texture(128, 128, 1, (g, w) => { const q = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.25, 'rgba(255,255,255,.35)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, w, w); });
export const nightSky = () => texture(1024, 512, 17, (g, w, h, r) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#060b16'); q.addColorStop(0.55, '#12203a'); q.addColorStop(0.85, '#2b3a55'); q.addColorStop(1, '#46485a'); g.fillStyle = q; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(220,230,255,${r() * 0.7})`; const s = 0.6 + r() * 1.3; g.fillRect(r() * w, r() * h * 0.6, s, s); } });
/** A house front at night with some windows lit. */
export const houseFront = (seed: number) => texture(256, 192, seed, (g, w, h, r) => {
  g.fillStyle = '#1a222c'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < h; y += 7) g.fillRect(0, y, w, 1.4);
  const win = (x: number, y: number, lit: boolean) => { g.fillStyle = '#39434d'; g.fillRect(x - 3, y - 3, 40, 46); if (lit) { const q = g.createLinearGradient(x, y, x, y + 40); q.addColorStop(0, '#ffdf9a'); q.addColorStop(1, '#d99845'); g.fillStyle = q; } else g.fillStyle = '#0d141c'; g.fillRect(x, y, 34, 40); g.fillStyle = '#39434d'; g.fillRect(x + 15.5, y, 3, 40); g.fillRect(x, y + 18, 34, 3); };
  for (const x of [24, 86, 196]) win(x, 26, r() < 0.42); win(24, 116, r() < 0.6); win(196, 116, r() < 0.4);
  g.fillStyle = '#2c2119'; g.fillRect(118, 108, 40, 84); g.fillStyle = 'rgba(255,205,130,.5)'; g.fillRect(112, 100, 52, 4);
});
