import type { GameContext } from '../core/context';
import type { House } from '../core/types';
import { hourOf } from '../core/clock';
import { STREET } from '../data/compile';
import { contractById } from '../economy/contracts';
import { blockIndex, isKnown, watching, targetHouse } from './logic';

const PX = 10, B = STREET.bounds;
let base: HTMLCanvasElement | null = null;

/** The street and houses, drawn once in world space. */
function baseMap(ctx: GameContext): HTMLCanvasElement {
  if (base) return base;
  base = document.createElement('canvas');
  base.width = (B.x1 - B.x0) * PX; base.height = (B.z1 - B.z0) * PX;
  const g = base.getContext('2d')!, S = STREET;
  g.scale(PX, PX); g.translate(-B.x0, -B.z0);
  g.fillStyle = '#17232a'; g.fillRect(B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0);
  const road = (pad: number, fill: string) => { g.fillStyle = fill; g.fillRect(S.x0, -S.halfWidth - pad, S.x1 - S.x0, (S.halfWidth + pad) * 2); g.beginPath(); g.arc(S.bulb.x, S.bulb.z, S.bulb.r + pad, 0, 7); g.fill(); };
  for (const h of ctx.houses) { g.fillStyle = '#1e2d34'; g.fillRect(h.lot.x0, h.lot.z0, h.lot.x1 - h.lot.x0, h.lot.z1 - h.lot.z0); }
  road(S.verge + S.sidewalk, '#566773'); road(S.verge, '#22333a'); road(0.18, '#8596a1'); road(0, '#35444f');
  g.strokeStyle = '#6d7f8a'; g.lineWidth = 0.16; g.setLineDash([2, 2.4]); g.beginPath(); g.moveTo(S.x0 + 4, 0); g.lineTo(S.x1, 0); g.stroke(); g.setLineDash([]);
  for (const h of ctx.houses) {
    for (const s of h.surfaces) { g.fillStyle = s.use === 'planting' ? '#24382f' : s.surface === 'gravel' ? '#4c5250' : '#43535e'; g.fillRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0); }
    g.lineWidth = 0.22;
    for (const f of h.fences) { g.strokeStyle = f.kind === 'wood' ? '#5d5a4c' : f.kind === 'stone' ? '#77858d' : '#8a9aa4'; g.beginPath(); if (f.axis === 'x') { g.moveTo(f.a0, f.c); g.lineTo(f.a1, f.c); } else { g.moveTo(f.c, f.a0); g.lineTo(f.c, f.a1); } g.stroke(); }
    for (const f of h.furniture) if (!f.roomId) {
      if (f.type === 'pool') { g.fillStyle = '#2f6275'; const w = f.quarter % 2 ? f.spec.d : f.spec.w, d = f.quarter % 2 ? f.spec.w : f.spec.d; g.fillRect(f.x - w / 2, f.z - d / 2, w, d); }
      else if (f.type.startsWith('tree')) { g.fillStyle = 'rgba(66,102,80,.55)'; g.beginPath(); g.arc(f.x, f.z, 2.1, 0, 7); g.fill(); }
      else if (f.type === 'bush' || f.type === 'hedge') { g.fillStyle = '#35533f'; g.beginPath(); g.arc(f.x, f.z, 0.75, 0, 7); g.fill(); }
      else if (f.type === 'shed') { g.fillStyle = '#52616b'; g.fillRect(f.x - 1.3, f.z - 1.05, 2.6, 2.1); }
    }
    const rooms = h.rooms.filter((r) => r.level === 0);
    g.fillStyle = '#8fa1ad'; for (const r of rooms) g.fillRect(r.x0 - 0.35, r.z0 - 0.35, r.x1 - r.x0 + 0.7, r.z1 - r.z0 + 0.7);
    for (const r of rooms) { g.fillStyle = r.kind === 'garage' ? '#3f4e59' : '#4c5d69'; g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); }
  }
  // Exit gate and booth.
  g.fillStyle = '#f0c45c'; g.fillRect(S.gateX - 0.35, -S.halfWidth, 0.7, S.halfWidth * 2);
  return base;
}

export interface MapView { cx: number; cz: number; /** Pixels per metre. */ scale: number; rot: number; w: number; h: number; full: boolean; dpr: number }
export const toScreen = (v: MapView, x: number, z: number) => { const dx = (x - v.cx) * v.scale, dz = (z - v.cz) * v.scale, c = Math.cos(v.rot), s = Math.sin(v.rot); return { x: v.w / 2 + dx * c - dz * s, y: v.h / 2 + dx * s + dz * c }; };
export const toWorld = (v: MapView, x: number, y: number) => { const dx = (x - v.w / 2) / v.scale, dy = (y - v.h / 2) / v.scale, c = Math.cos(v.rot), s = Math.sin(v.rot); return { x: v.cx + dx * c + dy * s, z: v.cz - dx * s + dy * c }; };

export function drawMap(g: CanvasRenderingContext2D, ctx: GameContext, v: MapView, time: number, hover: House | null = null): void {
  const { state: s } = ctx, map = baseMap(ctx), u = v.full ? Math.max(1, v.h / 640) : v.w / 170;
  g.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  g.fillStyle = '#111b21'; g.fillRect(0, 0, v.w, v.h);
  g.save();
  g.translate(v.w / 2, v.h / 2); g.rotate(v.rot); g.scale(v.scale, v.scale); g.translate(-v.cx, -v.cz);
  g.imageSmoothingQuality = 'high';
  g.drawImage(map, B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0);

  const targets = new Set(s.contractsActive.map((id) => contractById(id)?.houseId));
  for (const h of ctx.houses) if (targets.has(h.id) || h === hover) { g.strokeStyle = h === hover ? 'rgba(169,220,240,.95)' : 'rgba(240,196,92,.8)'; g.lineWidth = (2 * u) / v.scale; g.strokeRect(h.lot.x0, h.lot.z0, h.lot.x1 - h.lot.x0, h.lot.z1 - h.lot.z0); }

  const aim = s.mode === 'playing' ? targetHouse(s) : null;
  if (aim) { const l = ctx.houses.find((h) => h.id === aim)!.lot, d = (6 * u) / v.scale; g.save(); g.setLineDash([d, d * 0.6]); g.lineDashOffset = -time * d * 0.5; g.strokeStyle = '#a9dcf0'; g.lineWidth = (2.6 * u) / v.scale; g.strokeRect(l.x0 + 1, l.z0 + 1, l.x1 - l.x0 - 2, l.z1 - l.z0 - 2); g.restore(); }

  const cone = (x: number, z: number, yaw: number, fov: number, range: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x, z); g.arc(x, z, range, Math.PI / 2 - yaw - fov / 2, Math.PI / 2 - yaw + fov / 2); g.closePath(); g.fill(); };
  for (const c of ctx.ai.cctv) {
    const st = s.houses[c.def.houseId];
    if (!isKnown(st.securityKnown, c.def.id)) continue;
    const live = c.active && c.jammedFor <= 0;
    if (live) cone(c.def.x, c.def.z, c.yaw, c.def.fov, c.def.range, 'rgba(240,87,74,.32)');
    g.fillStyle = live ? '#f0574a' : '#7c8b95'; g.beginPath(); g.arc(c.def.x, c.def.z, (2.4 * u) / v.scale, 0, 7); g.fill();
  }
  const dot = (x: number, z: number, r: number, fill: string) => { g.fillStyle = 'rgba(8,13,18,.85)'; g.beginPath(); g.arc(x, z, ((r + 1.3) * u) / v.scale, 0, 7); g.fill(); g.fillStyle = fill; g.beginPath(); g.arc(x, z, (r * u) / v.scale, 0, 7); g.fill(); };
  for (const n of ctx.ai.npcs) {
    if (n.state === 'away') continue;
    if (n.kind === 'police') { cone(n.x, n.z, n.yaw, 1, 8, 'rgba(120,170,255,.28)'); dot(n.x, n.z, 2.8, '#7fb0ff'); continue; }
    const house = ctx.houses.find((h) => h.id === n.houseId);
    if (!house) continue;
    const st = s.houses[house.id], def = house.residents.find((r) => r.id === n.id);
    const seen = watching(n) || (def ? st.recon.includes(`${def.id}:${blockIndex(def, hourOf(s.time))}`) : isKnown(st.securityKnown, n.id, n.name));
    if (seen) dot(n.x, n.z, 2.6, n.state === 'alert' ? '#f0574a' : watching(n) ? '#f0c45c' : n.kind === 'resident' ? '#d9e4ec' : '#e79a5b');
  }
  for (let i = 0; i < ctx.ai.policeCars.length; i++) { const c = ctx.ai.policeCars[i]; g.save(); g.translate(c.x, c.z); g.rotate(Math.PI / 2 - c.yaw); const l = Math.max(4.6, (9 * u) / v.scale); g.fillStyle = (Math.floor(time * 5) + i) % 2 ? '#f0574a' : '#5c97ff'; g.fillRect(-l / 2, -l / 4, l, l / 2); g.restore(); }
  for (const id in s.vehicles) {
    const c = s.vehicles[id];
    if (id !== 'van' && !(s.houses.h106.secured.length || Math.hypot(c.x - s.player.x, c.z - s.player.z) < 12) || !c.available) continue;
    g.save(); g.translate(c.x, c.z); g.rotate(Math.PI / 2 - c.yaw); const l = Math.max(5, (11 * u) / v.scale);
    g.fillStyle = '#0b1116'; g.fillRect(-l / 2 - l * 0.08, -l / 4 - l * 0.08, l * 1.16, l * 0.66); g.fillStyle = id === 'van' ? '#8fd694' : '#ff8e7e'; g.fillRect(-l / 2, -l / 4, l, l / 2); g.fillStyle = 'rgba(11,17,22,.6)'; g.fillRect(l * 0.2, -l / 5, l * 0.12, l / 2.5); g.restore();
  }
  const lk = s.police.lastKnown;
  if (lk && s.police.phase !== 'none') { g.strokeStyle = `rgba(240,87,74,${0.4 + 0.4 * Math.sin(time * 5)})`; g.lineWidth = (1.4 * u) / v.scale; g.beginPath(); g.arc(lk.x, lk.z, (7 * u) / v.scale + 1, 0, 7); g.stroke(); }
  if (!s.player.vehicle) {
    const p = s.player, k = u / v.scale;
    g.save(); g.translate(p.x, p.z); g.rotate(-p.yaw); g.scale(k, k);
    g.beginPath(); g.moveTo(0, 7); g.lineTo(5, -5); g.lineTo(0, -2.4); g.lineTo(-5, -5); g.closePath(); g.fillStyle = '#fff'; g.strokeStyle = '#0b1116'; g.lineWidth = 2; g.stroke(); g.fill(); g.restore();
  }
  g.restore();

  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const h of ctx.houses) {
    const f = h.footprint, p = toScreen(v, (f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2);
    if (p.x < -20 || p.y < -20 || p.x > v.w + 20 || p.y > v.h + 20) continue;
    g.font = `700 ${(v.full ? 17 : 10.5) * u}px 'Roboto Condensed', sans-serif`; g.lineWidth = 3 * u; g.strokeStyle = 'rgba(12,19,24,.85)'; g.fillStyle = targets.has(h.id) ? '#f0c45c' : '#e9eef2';
    g.strokeText(h.number, p.x, p.y); g.fillText(h.number, p.x, p.y);
    if (v.full) { g.font = `400 ${12 * u}px 'Roboto Condensed', sans-serif`; g.strokeText(h.name, p.x, p.y + 17 * u); g.fillStyle = '#b9c7d1'; g.fillText(h.name, p.x, p.y + 17 * u); }
  }
  if (v.full) { const p = toScreen(v, STREET.gateX, -STREET.halfWidth - 5.500); g.font = `600 ${12 * u}px 'Roboto Condensed', sans-serif`; g.strokeText('Exit gate', p.x, p.y); g.fillStyle = '#f0c45c'; g.fillText('Exit gate', p.x, p.y); }
}

/** Resize a canvas to its CSS box; returns null while it has no size. */
export function fit(canvas: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number; dpr: number } | null {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio);
  if (!w || !h) return null;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  return { g: canvas.getContext('2d')!, w, h, dpr };
}
