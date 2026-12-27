import * as THREE from 'three';

/** One 2048 texture, 4 x 4 cells, holds every printed or painted surface used by props. */
const GRID = 4, CELL = 512, PAD = 3 / CELL;
export const CELLS = { landscapeA: 0, landscapeB: 1, seascape: 2, still: 3, abstractA: 4, abstractB: 5, city: 6, colorfield: 7, portrait: 8, ship: 9, notes: 10, screen: 11, dial: 12, labels: 13, paper: 14, white: 15 } as const;
export const WHITE_CELL = CELLS.white;
export function cellUv(cell: number, u: number, v: number): [number, number] {
  const cx = cell % GRID, cy = Math.floor(cell / GRID), k = (t: number) => PAD + Math.min(1, Math.max(0, t)) * (1 - PAD * 2);
  return [(cx + k(u)) / GRID, 1 - (cy + 1 - k(v)) / GRID];
}

type G = CanvasRenderingContext2D;
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lin = (g: G, y0: number, y1: number, stops: string[]) => { const a = g.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => a.addColorStop(i / (stops.length - 1), c)); return a; };
const rad = (g: G, x: number, y: number, r: number, stops: string[]) => { const a = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach((c, i) => a.addColorStop(i / (stops.length - 1), c)); return a; };

/** Repaints what is already on the cell as short brush strokes, which turns flat shapes into something that reads as oil paint. */
function strokes(g: G, x0: number, y0: number, R: () => number, count: number, len: number, angle: (x: number, y: number) => number) {
  const src = g.getImageData(x0, y0, CELL, CELL).data;
  g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = R() * CELL, y = R() * CELL, k = ((y | 0) * CELL + (x | 0)) * 4, j = (R() - 0.5) * 26, a = angle(x / CELL, y / CELL) + (R() - 0.5) * 0.7, l = len * (0.5 + R());
    g.strokeStyle = `rgba(${src[k] + j},${src[k + 1] + j},${src[k + 2] + j * 0.8},0.62)`; g.lineWidth = 2 + R() * 5;
    g.beginPath(); g.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
}
function ridge(g: G, R: () => number, base: number, amp: number, fill: string) {
  const p = [R() * 9, R() * 9, R() * 9];
  g.fillStyle = fill; g.beginPath(); g.moveTo(0, CELL);
  for (let x = 0; x <= CELL; x += 8) g.lineTo(x, base - amp * (Math.sin(x * 0.009 + p[0]) * 0.6 + Math.sin(x * 0.023 + p[1]) * 0.28 + Math.sin(x * 0.061 + p[2]) * 0.12));
  g.lineTo(CELL, CELL); g.fill();
}
const tree = (g: G, R: () => number, x: number, y: number, s: number, dark: string, light: string) => {
  g.fillStyle = '#2b2018'; g.fillRect(x - s * 0.05, y - s * 0.4, s * 0.1, s * 0.5);
  for (let i = 0; i < 46; i++) { const a = R() * 6.3, r = Math.sqrt(R()) * s * 0.42; g.fillStyle = i < 26 ? dark : light; g.beginPath(); g.ellipse(x + Math.cos(a) * r - (i < 26 ? 0 : s * 0.08), y - s * 0.72 + Math.sin(a) * r * 0.85 - (i < 26 ? 0 : s * 0.08), s * 0.09, s * 0.06, R() * 3, 0, 7); g.fill(); }
};

const PAINT: ((g: G, R: () => number) => void)[] = [
  // golden valley with a river
  (g, R) => {
    g.fillStyle = lin(g, 0, 300, ['#5f7f9b', '#b9b99c', '#f0cf8d']); g.fillRect(0, 0, CELL, CELL); g.fillStyle = rad(g, 350, 190, 170, ['rgba(255,240,190,1)', 'rgba(255,210,130,.45)', 'rgba(255,210,130,0)']); g.fillRect(0, 0, CELL, CELL);
    ridge(g, R, 240, 60, '#7f8c8d'); ridge(g, R, 285, 40, '#6a7a5e'); ridge(g, R, 335, 28, '#7d7a3d');
    g.fillStyle = '#d8c79a'; g.beginPath(); g.moveTo(330, 318); g.bezierCurveTo(240, 350, 330, 390, 190, 512); g.lineTo(330, 512); g.bezierCurveTo(390, 400, 300, 360, 345, 318); g.fill();
    ridge(g, R, 470, 24, '#4a5228'); tree(g, R, 100, 440, 250, '#33421f', '#7f8a35'); tree(g, R, 430, 400, 130, '#3b4a24', '#8d8a3a');
  },
  // autumn wood by a lake
  (g, R) => {
    g.fillStyle = lin(g, 0, 260, ['#8fa3a8', '#dcd6c0']); g.fillRect(0, 0, CELL, CELL); ridge(g, R, 200, 50, '#8b99a0'); ridge(g, R, 236, 22, '#7b6a45');
    g.fillStyle = lin(g, 250, 512, ['#cfc9b0', '#4d646c']); g.fillRect(0, 250, CELL, 262);
    for (let i = 0; i < 15; i++) tree(g, R, 15 + i * 36, 262 + (i % 3) * 5, 90 + R() * 70, ['#8f3b1c', '#b5651f', '#6b5a22'][i % 3], ['#d98a2b', '#e8b64a', '#c04a22'][(i + 1) % 3]);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${150 + R() * 70},${70 + R() * 60},30,.35)`; g.fillRect(R() * CELL, 270 + R() * 130, 20 + R() * 50, 3); }
    ridge(g, R, 492, 14, '#3c3a22');
  },
  // moonlit seascape
  (g, R) => {
    g.fillStyle = lin(g, 0, 280, ['#1b3554', '#3f6787', '#9ab2ba']); g.fillRect(0, 0, CELL, CELL); g.fillStyle = rad(g, 200, 120, 150, ['#fdf6dc', 'rgba(230,230,210,.35)', 'rgba(230,230,210,0)']); g.fillRect(0, 0, CELL, 280); g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(200, 120, 24, 0, 7); g.fill();
    g.fillStyle = lin(g, 270, 512, ['#4b6b78', '#0d2230']); g.fillRect(0, 270, CELL, 242);
    for (let i = 0; i < 200; i++) { const y = 275 + Math.pow(R(), 1.4) * 230, w = 8 + (y - 270) * 0.25; g.fillStyle = `rgba(240,236,205,${0.5 * R()})`; g.fillRect(200 - w * 0.9 + (R() - 0.5) * w * 2.4, y, w * R(), 3); }
    g.fillStyle = '#0e1a22'; g.beginPath(); g.moveTo(512, 215); g.lineTo(420, 250); g.lineTo(380, 300); g.lineTo(512, 330); g.fill(); g.fillStyle = '#d9c58a'; g.fillRect(452, 190, 8, 40); g.fillStyle = '#ffe9a0'; g.fillRect(449, 184, 14, 9);
  },
  // still life with fruit
  (g, R) => {
    g.fillStyle = rad(g, 170, 160, 460, ['#94774c', '#4c3a26', '#1f1610']); g.fillRect(0, 0, CELL, CELL); g.fillStyle = lin(g, 345, 512, ['#8d7250', '#3a2a1b']); g.fillRect(0, 345, CELL, 167); g.fillStyle = '#d9cfba'; g.beginPath(); g.moveTo(40, 360); g.lineTo(330, 350); g.lineTo(380, 470); g.lineTo(200, 512); g.lineTo(90, 470); g.fill();
    const ball = (x: number, y: number, r: number, c: string[]) => { g.fillStyle = 'rgba(10,6,4,.45)'; g.beginPath(); g.ellipse(x + r * 0.4, y + r * 0.8, r * 1.2, r * 0.3, 0, 0, 7); g.fill(); g.fillStyle = rad(g, x - r * 0.35, y - r * 0.4, r * 1.5, c); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    g.fillStyle = lin(g, 120, 380, ['#8fa7a3', '#3c5652']); g.beginPath(); g.moveTo(340, 120); g.lineTo(400, 120); g.bezierCurveTo(390, 190, 450, 230, 440, 330); g.quadraticCurveTo(430, 385, 370, 385); g.quadraticCurveTo(305, 385, 300, 330); g.bezierCurveTo(295, 230, 350, 190, 340, 120); g.fill();
    ball(150, 350, 52, ['#ffd99a', '#d9822b', '#6b2f10']); ball(235, 372, 46, ['#f4a08a', '#b5281f', '#4a0d0a']); ball(200, 290, 44, ['#f5eca0', '#b8a336', '#4d4412']); for (let i = 0; i < 26; i++) ball(290 + R() * 90, 400 + R() * 48, 15, ['#b9a0c9', '#4b2a5e', '#170a22']);
  },
  // suprematist abstract
  (g, R) => {
    g.fillStyle = '#e6dcc6'; g.fillRect(0, 0, CELL, CELL); const cols = ['#1d2b3a', '#c23b22', '#d9a127', '#2f6f7a', '#171410', '#8a9a5b'];
    for (let i = 0; i < 24; i++) { g.save(); g.translate(R() * CELL, R() * CELL); g.rotate(-0.6 + (R() - 0.5) * 0.4); g.fillStyle = cols[(R() * 6) | 0]; g.globalAlpha = 0.9; const w = 20 + R() * 190; g.fillRect(-w / 2, -6, w, 6 + R() * R() * 90); g.restore(); }
    g.lineWidth = 15; g.strokeStyle = '#171410'; g.beginPath(); g.arc(310, 200, 105, 0, 7); g.stroke(); g.fillStyle = '#c23b22'; g.beginPath(); g.arc(310, 200, 58, 0, 7); g.fill();
  },
  // sweeping gestural abstract
  (g, R) => {
    g.fillStyle = '#26415a'; g.fillRect(0, 0, CELL, CELL); g.lineCap = 'round';
    for (let i = 0; i < 80; i++) { g.strokeStyle = ['#e8e0cf', '#3b7f93', '#d9702e', '#0e1720', '#7ab0b8', '#e6b655'][(R() * 6) | 0]; g.globalAlpha = 0.75; g.lineWidth = 4 + R() * R() * 46; const x = R() * CELL, y = R() * CELL; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 120 * (R() - 0.3), y - 170 * R(), x + 200 * R(), y + 130 * (R() - 0.5), x + 260 * (R() - 0.2), y - 60 + 160 * R()); g.stroke(); }
    g.globalAlpha = 1;
  },
  // rainy city at dusk
  (g, R) => {
    g.fillStyle = lin(g, 0, 512, ['#27344f', '#a5677a', '#eaa66a', '#4a3a4a']); g.fillRect(0, 0, CELL, CELL);
    for (let i = 0; i < 28; i++) { const w = 28 + R() * 46, h = 90 + R() * 210, x = i * 19 - 20, d = i % 2; g.fillStyle = d ? '#232b3f' : '#39405a'; g.fillRect(x, 345 - h, w, h); for (let k = 0; k < 24; k++) if (R() > 0.45) { g.fillStyle = 'rgba(255,214,130,.9)'; g.fillRect(x + 5 + ((k % 4) * w) / 5, 355 - h + ((k / 4) | 0) * 26, 4, 8); } }
    g.fillStyle = lin(g, 345, 512, ['#5a4b5e', '#1d2233']); g.fillRect(0, 345, CELL, 167); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,${170 + R() * 60},110,${R() * 0.5})`; g.fillRect(R() * CELL, 350 + R() * 60, 4 + R() * 5, 20 + R() * 90); }
    for (let i = 0; i < 7; i++) { const x = 40 + i * 70 + R() * 20; g.fillStyle = '#12151f'; g.fillRect(x, 385, 10, 44); g.beginPath(); g.arc(x + 5, 386, 19, Math.PI, 0); g.fill(); }
  },
  // colour field
  (g, R) => {
    g.fillStyle = '#5c1d1b'; g.fillRect(0, 0, CELL, CELL); const band = (y: number, h: number, c: string) => { g.fillStyle = c; for (let i = 0; i < 14; i++) { g.globalAlpha = 0.13; g.fillRect(28 + i * 1.6, y + i * 1.6, CELL - 56 - i * 3.2, h - i * 3.2); } g.globalAlpha = 1; };
    band(35, 180, '#f29a2e'); band(35, 180, '#e0701f'); band(238, 70, '#1c1020'); band(330, 150, '#c8382a'); band(330, 150, '#8b1d30'); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,220,180,${R() * 0.05})`; g.fillRect(R() * CELL, R() * CELL, 50 * R(), 2); }
  },
  // old master portrait
  (g) => {
    g.fillStyle = rad(g, 220, 180, 420, ['#8a6a3c', '#4a3420', '#1d130b']); g.fillRect(0, 0, CELL, CELL);
    g.fillStyle = lin(g, 300, 512, ['#7a2420', '#2a0e0e']); g.beginPath(); g.moveTo(60, 512); g.bezierCurveTo(80, 380, 170, 345, 256, 340); g.bezierCurveTo(345, 345, 430, 380, 452, 512); g.fill();
    g.fillStyle = rad(g, 235, 360, 90, ['#efe6d2', '#b8a88a']); g.beginPath(); g.ellipse(256, 352, 88, 34, 0, 0, 7); g.fill();
    g.fillStyle = '#1b100a'; g.beginPath(); g.ellipse(262, 205, 104, 128, 0, 0, 7); g.fill();
    g.fillStyle = rad(g, 226, 200, 130, ['#f4d3a8', '#d09a68', '#6b3f22', '#2d190d']); g.beginPath(); g.ellipse(250, 222, 72, 98, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(80,40,20,.55)'; g.beginPath(); g.ellipse(222, 204, 17, 9, 0, 0, 7); g.ellipse(280, 204, 15, 9, 0, 0, 7); g.fill(); g.fillStyle = '#1a0f0a'; g.beginPath(); g.arc(224, 205, 6, 0, 7); g.arc(279, 205, 5.5, 0, 7); g.fill(); g.fillStyle = '#fff3dd'; g.fillRect(221, 201, 3, 3); g.fillRect(277, 201, 2.5, 2.5);
    g.strokeStyle = 'rgba(95,50,25,.7)'; g.lineWidth = 4; g.beginPath(); g.moveTo(254, 205); g.quadraticCurveTo(262, 240, 246, 250); g.stroke(); g.strokeStyle = '#8f3f30'; g.lineWidth = 6; g.beginPath(); g.moveTo(226, 277); g.quadraticCurveTo(247, 285, 270, 276); g.stroke();
    g.fillStyle = '#241208'; g.beginPath(); g.ellipse(256, 118, 128, 34, -0.12, 0, 7); g.fill(); g.beginPath(); g.ellipse(262, 96, 76, 44, -0.12, 0, 7); g.fill(); g.strokeStyle = '#c9a24a'; g.lineWidth = 5; g.beginPath(); g.arc(256, 372, 76, 0.5, 2.7); g.stroke();
  },
  // ship in a storm
  (g, R) => {
    g.fillStyle = lin(g, 0, 330, ['#3a4448', '#8f8664', '#e8c27a']); g.fillRect(0, 0, CELL, CELL); g.fillStyle = rad(g, 380, 230, 220, ['rgba(255,232,170,.95)', 'rgba(230,170,80,.4)', 'rgba(230,170,80,0)']); g.fillRect(0, 0, CELL, 400);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${30 + R() * 40},${32 + R() * 36},${34 + R() * 30},.35)`; g.beginPath(); g.ellipse(R() * 512, R() * 170, 60 + R() * 110, 20 + R() * 32, 0.2, 0, 7); g.fill(); }
    ridge(g, R, 345, 34, '#465a50'); g.save(); g.translate(215, 330); g.rotate(-0.13); g.fillStyle = '#23160d'; g.beginPath(); g.moveTo(-105, -10); g.lineTo(110, -16); g.quadraticCurveTo(95, 40, 50, 46); g.lineTo(-62, 46); g.quadraticCurveTo(-98, 30, -105, -10); g.fill(); g.strokeStyle = '#1b110a'; g.lineWidth = 6;
    for (const [x, h] of [[-55, 170], [5, 215], [60, 160]]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, -h); g.stroke(); for (let k = 0; k < 3; k++) { const y = -h + 14 + k * h * 0.27, w = 26 + k * 9; g.fillStyle = k % 2 ? '#d9c7a0' : '#efe0ba'; g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y); g.quadraticCurveTo(x + w + 13, y + h * 0.12, x + w, y + h * 0.23); g.lineTo(x - w, y + h * 0.23); g.quadraticCurveTo(x - w + 13, y + h * 0.12, x - w, y); g.fill(); } } g.restore();
    ridge(g, R, 400, 42, '#2b4440'); ridge(g, R, 460, 34, '#1b2f30'); g.strokeStyle = 'rgba(235,232,210,.75)'; for (let i = 0; i < 60; i++) { const x = R() * 512, y = 370 + R() * 130; g.lineWidth = 1 + R() * 4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 20, y - 14 * R(), x + 46, y + 4); g.stroke(); }
  },
];

/** Banknote sheet: left half the note, right half its edge lines. */
function notes(g: G) {
  g.fillStyle = '#b9c7a4'; g.fillRect(0, 0, CELL, CELL); g.strokeStyle = '#3f5b3a'; g.lineWidth = 9; g.strokeRect(16, 16, 480, 480); g.lineWidth = 2; for (let i = 0; i < 12; i++) { g.beginPath(); g.ellipse(256, 256, 70 + i * 11, 150 + i * 6, 0, 0, 7); g.stroke(); }
  g.fillStyle = '#dfe5cf'; g.beginPath(); g.ellipse(256, 256, 72, 160, 0, 0, 7); g.fill(); g.fillStyle = '#54704b'; g.beginPath(); g.ellipse(256, 220, 32, 78, 0, 0, 7); g.fill(); g.fillRect(206, 292, 100, 90); g.font = '700 78px Georgia'; g.textAlign = 'center'; g.fillStyle = '#35502f'; for (const [x, y] of [[78, 104], [434, 104], [78, 466], [434, 466]]) g.fillText('100', x, y);
}
function screen(g: G, R: () => number) {
  g.fillStyle = lin(g, 0, 512, ['#14324a', '#0b1826']); g.fillRect(0, 0, CELL, CELL); g.fillStyle = 'rgba(8,16,24,.9)'; g.fillRect(24, 40, 300, 430); g.fillStyle = '#1f3b50'; g.fillRect(24, 40, 300, 26); g.fillRect(344, 40, 144, 200); g.fillStyle = '#0e2030'; g.fillRect(344, 260, 144, 210);
  for (let i = 0; i < 21; i++) { let x = 38 + ((R() * 4) | 0) * 16; for (let k = 0; k < 4 && x < 290; k++) { const w = 14 + R() * 60; g.fillStyle = ['#7fd1e8', '#e8b86d', '#9fd98c', '#c7d3dc'][(R() * 4) | 0]; g.fillRect(x, 80 + i * 18, Math.min(w, 300 - x), 7); x += w + 9; } }
  g.strokeStyle = '#8fe0b0'; g.lineWidth = 4; g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo(352 + i * 10.5, 180 - R() * 90 - i * 2); g.stroke(); for (let i = 0; i < 6; i++) { g.fillStyle = '#4fa3c7'; g.fillRect(356 + i * 21, 450 - 30 - R() * 120, 13, 160); } g.fillStyle = '#0b1826'; g.fillRect(344, 470, 144, 42);
}
function dial(g: G) {
  g.fillStyle = '#f3efe2'; g.fillRect(0, 0, CELL, CELL); g.save(); g.translate(256, 256); g.strokeStyle = '#201c18'; g.fillStyle = '#201c18'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 236, 0, 7); g.stroke(); g.font = '600 66px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => { const a = (i / 12) * Math.PI * 2; g.save(); g.rotate(a); g.translate(0, -184); g.fillText(t, 0, 0); g.restore(); });
  for (let i = 0; i < 60; i++) { g.save(); g.rotate((i / 60) * Math.PI * 2); g.fillRect(-2, -232, i % 5 ? 3 : 7, 16); g.restore(); }
  const hand = (a: number, l: number, w: number) => { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-w, 24); g.lineTo(0, -l); g.lineTo(w, 24); g.fill(); g.restore(); }; hand(-0.95, 118, 11); hand(1.05, 172, 8); g.beginPath(); g.arc(0, 0, 14, 0, 7); g.fill(); g.restore();
}
/** 2 x 2 sheet of labels: wine, file folder, stamps, warning plate. */
function labels(g: G, R: () => number) {
  g.fillStyle = '#efe7d2'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#8a6a2a'; g.lineWidth = 5; g.strokeRect(14, 14, 228, 228); g.textAlign = 'center'; g.fillStyle = '#5a1420'; g.font = '700 40px Georgia'; g.fillText('CHÂTEAU', 128, 72); g.font = 'italic 36px Georgia'; g.fillText('Greenview', 128, 116); g.font = '700 50px Georgia'; g.fillText('1982', 128, 214); g.fillStyle = '#8a6a2a'; g.fillRect(50, 134, 156, 4);
  g.fillStyle = '#c9a86c'; g.fillRect(256, 0, 256, 256); g.save(); g.translate(384, 128); g.rotate(-0.24); g.strokeStyle = g.fillStyle = '#a3211c'; g.lineWidth = 7; g.strokeRect(-108, -34, 216, 68); g.font = "700 38px 'Roboto Condensed', Arial"; g.fillText('CONFIDENTIAL', 0, 14); g.restore();
  g.fillStyle = '#24303a'; g.fillRect(0, 256, 256, 256); for (let i = 0; i < 20; i++) { const x = 8 + (i % 5) * 49, y = 264 + ((i / 5) | 0) * 62; g.fillStyle = '#f4efe0'; g.fillRect(x, y, 42, 54); g.fillStyle = ['#b5432f', '#2f6f7a', '#c79a2b', '#5b7a45', '#5a4a80'][(R() * 5) | 0]; g.fillRect(x + 5, y + 5, 32, 44); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(x + 21, y + 25, 9, 0, 7); g.fill(); }
  g.fillStyle = '#15181c'; g.fillRect(256, 256, 256, 256); g.fillStyle = '#c9ced2'; g.font = "600 30px 'Roboto Condensed', Arial"; g.fillText('HI-FI  STEREO', 384, 304); for (let i = 0; i < 16; i++) { g.fillStyle = i > 12 ? '#e0604a' : '#7fe0b0'; const h = 24 + R() * 90; g.fillRect(272 + i * 14.5, 480 - h, 9, h); }
}
/** Left half typed page, right half blueprint. */
function paper(g: G, R: () => number) {
  g.fillStyle = '#f1ece0'; g.fillRect(0, 0, 256, 512); g.fillStyle = '#3a3a3a'; g.fillRect(30, 40, 120, 12); for (let i = 0; i < 26; i++) if (i % 7 !== 6) g.fillRect(30, 80 + i * 15, 120 + R() * 76, 4); g.strokeStyle = '#25406a'; g.lineWidth = 3; g.beginPath(); g.moveTo(130, 470); g.bezierCurveTo(150, 430, 160, 500, 180, 460); g.bezierCurveTo(190, 445, 200, 480, 220, 458); g.stroke();
  g.fillStyle = '#1f4f86'; g.fillRect(256, 0, 256, 512); g.strokeStyle = 'rgba(220,235,250,.2)'; g.lineWidth = 1; for (let i = 0; i < 33; i++) { g.beginPath(); g.moveTo(256 + i * 16, 0); g.lineTo(256 + i * 16, 512); g.moveTo(256, i * 16); g.lineTo(512, i * 16); g.stroke(); } g.strokeStyle = '#e6f0fa'; g.lineWidth = 3; g.strokeRect(286, 60, 190, 250); g.beginPath(); g.arc(381, 185, 62, 0, 7); g.moveTo(286, 185); g.lineTo(476, 185); g.moveTo(381, 60); g.lineTo(381, 310); g.stroke(); g.strokeRect(300, 350, 90, 90); g.strokeRect(410, 350, 60, 90);
}

let atlas: THREE.CanvasTexture | null = null;
export function propAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = c.height = GRID * CELL;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const FLOW: ((x: number, y: number) => number)[] = [(x, y) => (y > 0.6 ? 0.1 : Math.sin(x * 4) * 0.3), (_x, y) => (y > 0.5 ? 0 : 0.9), (_x, y) => (y > 0.5 ? 0 : 0.35), (x, y) => Math.atan2(y - 0.7, x - 0.4) + 1.57, () => -0.6, (x, y) => Math.sin(x * 3 + y * 2), (_x, y) => (y > 0.65 ? 1.57 : 0.2), () => 0, (x, y) => Math.atan2(y - 0.43, x - 0.49) + 1.57, (x, y) => Math.sin(x * 6) * 0.5 * y];
  const cell = (i: number, fn: (g: G, R: () => number) => void, brush?: (x: number, y: number) => number) => {
    const x = (i % GRID) * CELL, y = Math.floor(i / GRID) * CELL, R = rng(i * 977 + 13);
    g.save(); g.beginPath(); g.rect(x, y, CELL, CELL); g.clip(); g.translate(x, y); fn(g, R);
    if (brush) { strokes(g, x, y, R, 2600, 11, brush); strokes(g, x, y, R, 2200, 5, brush); }
    g.restore();
  };
  PAINT.forEach((fn, i) => cell(i, fn, i === 4 || i === 7 ? undefined : FLOW[i]));
  cell(CELLS.notes, notes); cell(CELLS.screen, screen); cell(CELLS.dial, dial); cell(CELLS.labels, labels); cell(CELLS.paper, paper);
  atlas = new THREE.CanvasTexture(c); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8;
  return atlas;
}
