import { save } from '../../core/state';
import type { House, HouseId } from '../../core/types';
import { completion } from '../../economy';
import { contractById } from '../../economy/contracts';
import { esc, plural } from '../dom';
import { icon } from '../icons';
import { reconShare, security } from '../logic';
import { drawMap, fit, type MapView, toWorld } from '../map';
import type { Panel, PanelCtx } from './panel';

/** Full map: drag to pan, wheel to zoom, click a house for its card. */
export function createMapPanel({ ctx }: PanelCtx, openHouse: (id: HouseId) => void): Panel {
  let v: MapView | null = null, hover: House | null = null, sel: House | null = null, t = 0;
  const card = (h: House) => {
    const st = ctx.state.houses[h.id], sec = security(h, st.securityKnown), want = ctx.state.contractsActive.map(contractById).filter((c) => c?.houseId === h.id);
    return `<h2>${h.number} ${esc(h.name)}</h2><p>${esc(h.blurb)}</p><dl><dt>Routine known</dt><dd>${Math.round(reconShare(h, st.recon) * 100)}%</dd><dt>Security found</dt><dd>${sec.filter((x) => x.known).length} of ${sec.length}</dd><dt>Residents</dt><dd>${h.residents.length}</dd><dt>Taken</dt><dd>${Math.round(completion(h, st.secured) * 100)}%</dd></dl>${want.length ? `<p class="gold">${icon('contract')} ${plural(want.length, 'active contract')}</p>` : ''}<div class="acts2"><button class="btn ${ctx.state.target === h.id ? 'on' : 'primary'}" data-act="target:${h.id}">${icon('map')}${ctx.state.target === h.id ? 'Unmark' : 'Mark as target'}</button><button class="btn" data-act="notes:${h.id}">Notes</button></div>`;
  };
  const clampView = (f: { w: number; h: number }) => { if (!v) return; const min = f.w / 236; v.scale = Math.min(26, Math.max(min, v.scale)); v.cx = Math.max(-118, Math.min(118, v.cx)); v.cz = Math.max(-46, Math.min(46, v.cz)); };
  return {
    render(host) {
      host.innerHTML = `<div class="mapbox"><canvas></canvas><aside class="glass mcard off"></aside><div class="glass mlegend"><span><i style="background:#fff"></i>You</span><span><i style="background:#8fd694"></i>Van</span><span><i style="background:#d9e4ec"></i>Resident, routine known</span><span><i style="background:#e79a5b"></i>Guard</span><span><i style="background:#f0574a"></i>Camera</span><span><i style="background:#7fb0ff"></i>Police</span><span><i class="sq"></i>Contract</span><span><i class="sq t"></i>Target</span></div><div class="mhint">Drag to move, wheel to zoom</div></div>`;
      const c = host.querySelector('canvas')!, aside = host.querySelector<HTMLElement>('.mcard')!;
      v = null; hover = null;
      const at = (e: PointerEvent | WheelEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      const find = (e: PointerEvent) => { const q = at(e), w = toWorld(v!, q.x, q.y); return ctx.world.lotAt(w.x, w.z); };
      let drag: { x: number; y: number; moved: number } | null = null;
      c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; c.setPointerCapture(e.pointerId); });
      c.addEventListener('pointermove', (e) => {
        if (!v) return;
        if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; v.cx -= dx / v.scale; v.cz -= dy / v.scale; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; clampView(v); } else { hover = find(e); c.style.cursor = hover ? 'pointer' : 'grab'; }
      });
      c.addEventListener('pointerup', (e) => { if (drag && drag.moved < 5 && v) { sel = find(e); aside.classList.toggle('off', !sel); if (sel) { aside.innerHTML = card(sel); ctx.audio.play('ui_click'); } } drag = null; });
      c.addEventListener('wheel', (e) => { if (!v) return; const q = at(e), a = toWorld(v, q.x, q.y); v.scale *= Math.exp(-e.deltaY * 0.0012); clampView(v); const b = toWorld(v, q.x, q.y); v.cx += a.x - b.x; v.cz += a.z - b.z; clampView(v); e.preventDefault(); }, { passive: false });
    },
    act(act, arg, host) {
      if (act === 'notes') openHouse(arg as HouseId);
      if (act === 'target') { ctx.state.target = ctx.state.target === arg ? null : (arg as HouseId); save(ctx.state); if (sel) host.querySelector('.mcard')!.innerHTML = card(sel); }
    },
    update(host, dt) {
      t += dt;
      const f = fit(host.querySelector('canvas')!);
      if (!f) return;
      if (!v) v = { cx: 0, cz: 0, scale: f.w / 236, rot: 0, w: f.w, h: f.h, full: true, dpr: f.dpr };
      v.w = f.w; v.h = f.h; v.dpr = f.dpr;
      drawMap(f.g, ctx, v, t, hover);
    },
  };
}
