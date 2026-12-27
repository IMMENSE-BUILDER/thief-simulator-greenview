import type { GameContext } from '../core/context';
import { clockText, daylight, dayOf } from '../core/clock';
import type { GameEvents, PanelId } from '../core/types';
import { ITEMS } from '../data/items';
import { trunkUse } from '../heist/rules';
import { TOOL_NAMES } from '../economy/gear';
import { actions, Cell, cells, el, esc, key, kg, money, rem } from './dom';
import { icon, itemIcon, toolIcon } from './icons';
import { type Guide, guide, noiseWord, objective, place, stance, visWord, watching } from './logic';
import { drawMap, fit } from './map';

const SEGMENTS = 20;
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

export interface HudHost { open(p: PanelId): void; fast(): void; readonly fastOn: boolean; readonly waiting: { target: number } | null }

export function createHud(ctx: GameContext, root: HTMLElement, host: HudHost) {
  const { state: s, bus } = ctx;
  const hud = el('div', 'hud off', `
    <div class="hud-tl">
      <div class="glass where"><div class="row"><b data-c="clock"></b><i class="sep"></i><b data-c="place"></b></div><hr><div class="goal" data-c="goal"></div></div>
      <div class="timebar">
        <button class="glass tbtn" data-act="wait" title="Wait until an hour">${icon('clock')}<span>Wait</span>${key('T')}</button>
        <button class="glass tbtn" data-act="fast" data-c="fast" title="Fast-forward">${icon('fast')}<span data-c="fastText">x6</span></button>
        <span class="day" data-c="day"></span>
      </div>
      <div class="toasts" data-c="toasts"></div>
    </div>
    <div class="hud-top">
      <div class="banner off" data-c="banner"><i class="stripes"></i><div class="btext">${icon('warn')}<span data-c="btitle"></span></div><i class="stripes"></i></div>
      <div class="bsub off" data-c="bsub"></div>
      <div class="glass meters">
        <div class="row" data-c="visRow">${icon('eye')}<span class="cap">Visibility</span><span class="bar eye"><i data-c="visBar"></i></span><b data-c="visText"></b></div><hr>
        <div class="row" data-c="noiseRow">${icon('sound')}<span class="cap">Noise</span><span class="ticks" data-c="ticks">${'<i></i>'.repeat(SEGMENTS)}</span><b data-c="noiseText"></b></div>
      </div>
      <div class="waiting glass off" data-c="waiting"></div>
    </div>
    <div class="hud-tr">
      <div class="glass cash"><b data-c="cash"></b></div>
      <div class="wanted off" data-c="wanted"><span>Wanted</span><span class="stars">${icon('star').repeat(5)}</span></div>
      <div class="timer off" data-c="timer"><span data-c="timerLabel"></span>${icon('clock')}<b data-c="timerText"></b></div>
    </div>
    <div class="hud-bl">
      <div class="glass stance" data-c="stance"></div>
      <div class="quick">${([['notebook', 'book', 'Tab', 'Notebook'], ['contracts', 'contract', 'J', 'Contracts'], ['map', 'map', 'M', 'Map'], ['pack', 'pack', 'I', 'Pack'], ['settings', 'pause', 'Esc', 'Pause']] as const).map(([p, i, k, n]) => `<button class="glass" data-act="open:${p}" title="${n}">${icon(i)}${key(k)}</button>`).join('')}</div>
    </div>
    <div class="hud-bottom">
      <div class="glass heavy off" data-c="heavy"><div class="hname" data-c="heavyName"></div><div class="hbars">${icon('weight')}<span class="bar"><i data-c="heavyBar"></i></span>${icon('run')}<span class="bar run"><i data-c="heavyRun"></i></span><span class="hdrop">${key('G')} drop</span></div></div>
      <div class="stamina off" data-c="stamina"><i data-c="staminaBar"></i></div>
      <div class="glass drivebar off" data-c="drive"><div class="speed"><b data-c="speed">0</b><small>mph</small></div><span class="bar"><i data-c="speedBar"></i></span><span class="gearl" data-c="dgear"></span><span class="cargo" data-c="cargo"></span><span class="dkeys">${key('Space')} Brake ${key('F')} Lights ${key('H')} Horn</span></div>
      <div class="glass hotbar" data-c="hotbar">
        <div class="slots" data-c="slots">${Array.from({ length: 6 }, (_, i) => `<button class="slot" data-act="slot:${i}"><kbd>${i + 1}</kbd><span class="art"></span><span class="nm"></span></button>`).join('')}</div>
        <button class="packcell" data-act="open:pack" data-c="pack">${icon('pack')}<b data-c="packText"></b><span class="bar"><i data-c="packBar"></i></span><small data-c="packSlots"></small></button>
      </div>
    </div>
    <div class="hud-br">
      <div class="glass trunk" data-c="trunk"><div class="thead"><span data-c="trunkName"></span><b data-c="trunkCount"></b></div><div class="tgrid" data-c="trunkGrid"></div><small class="tsmall" data-c="trunkSmall"></small></div>
      <button class="mini" data-act="open:map" title="Map"><canvas></canvas><span class="north" data-c="north">N</span></button>
    </div>
    <div class="guide off" data-c="guide"><i class="arrow" data-c="garrow"></i><span><b data-c="glabel"></b><small data-c="gdist"></small></span></div>
    <div class="prompt off" data-c="prompt"><span class="ring"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><circle class="fill" data-c="ringFill" cx="20" cy="20" r="17" pathLength="100"/></svg><b>E</b></span><span class="ptext" data-c="promptText"></span></div>`);
  root.append(hud);
  const c = cells(hud) as Record<string, Cell>;
  const slots = [...hud.querySelectorAll<HTMLElement>('.slot')].map((n) => ({ cell: new Cell(n), art: new Cell(n.querySelector('.art')!), name: new Cell(n.querySelector('.nm')!) }));
  const ticks = [...hud.querySelectorAll<HTMLElement>('.ticks i')].map((n) => new Cell(n)), stars = [...hud.querySelectorAll<SVGElement>('.stars svg')];
  const mini = hud.querySelector<HTMLCanvasElement>('.mini canvas')!;
  actions(hud, (act, arg) => {
    ctx.audio.play('ui_click');
    if (act === 'open') host.open(arg as PanelId); else if (act === 'wait') host.open('wait'); else if (act === 'fast') host.fast(); else if (act === 'slot') s.activeSlot = +arg;
  });

  let clock = 0, mapAt = 0, slowAt = 0, noise = 18, vis = 0, cash = s.cash, goal = { text: '', tone: 'normal' }, where = '', nearTrunk = false, lastWanted = 0, cue: Guide | null = null;

  const toast = (text: string, tone: GameEvents['toast']['tone'] = 'info') => {
    const box = c.toasts.node, same = [...box.children].find((n) => (n as HTMLElement).dataset.text === text && !n.classList.contains('out'));
    if (same) { same.classList.remove('bump'); void (same as HTMLElement).offsetWidth; same.classList.add('bump'); return; }
    const t = el('div', `glass toast ${tone}`, esc(text));
    t.dataset.text = text;
    box.prepend(t);
    while (box.children.length > 4) box.lastElementChild!.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, 3200 + text.length * 35);
  };
  bus.on('toast', ({ text, tone }) => toast(text, tone));
  bus.on('lootTaken', ({ loot }) => { const d = ITEMS[loot.item]; toast(`${d.name}, worth ${money(d.value)}`, d.rarity === 'legendary' || d.rarity === 'rare' ? 'good' : 'info'); });
  bus.on('reconLogged', ({ label }) => toast(`Notebook: ${label}`, 'info'));

  const banner = () => {
    const p = s.police, entry = Object.values(s.houses).find((h) => h.entryDelay !== null)?.entryDelay ?? null;
    let title = '', sub = '', cls = 'red', timer = -1, label = '';
    if (p.phase === 'countdown') { title = `Police en route ${mmss(p.timer)}`; sub = [p.reason, 'Finish up and get out'].filter(Boolean).join(' • '); timer = p.timer; label = 'Arrival'; }
    else if (p.phase === 'responding') { title = 'Police arriving'; sub = p.roadblock ? 'Road closed • Hide' : 'Leave through the gate before they close it'; timer = p.timer; label = 'Roadblock'; }
    else if (p.phase === 'searching') { title = 'Police search in progress'; sub = p.roadblock ? 'Lockdown • Evade search • Stay hidden' : 'Lockdown • Evade search • Find an escape route'; timer = p.timer; label = 'Alert timer'; }
    else if (p.phase === 'leaving') { title = 'Police standing down'; sub = 'Keep still a little longer'; cls = 'amber'; }
    else if (entry !== null) { title = `Alarm trips in ${Math.ceil(entry)}`; sub = 'Disarm it at the keypad'; cls = 'amber'; }
    c.banner.show(!!title).on('red', cls === 'red').on('amber', cls === 'amber'); c.bsub.show(!!title);
    if (title) { c.btitle.text(title); c.bsub.text(sub); }
    c.timer.show(timer >= 0 && p.phase !== 'countdown');
    if (timer >= 0) { c.timerLabel.text(label); c.timerText.text(mmss(timer)); }
    c.wanted.show(p.wanted > 0);
    if (p.wanted !== lastWanted) { lastWanted = p.wanted; stars.forEach((n, i) => n.classList.toggle('on', i < p.wanted)); }
  };

  const slow = () => {
    goal = objective(ctx); where = place(ctx); cue = guide(ctx); hud.classList.toggle('day', daylight(s.time) > 0.45);
    c.goal.text(goal.text).on('warn', goal.tone === 'warn').on('danger', goal.tone === 'danger');
    c.place.text(where); c.day.text(`Day ${dayOf(s.time)}`);
    const st = stance(s, ctx.ai.npcs), sus = ctx.ai.npcs.some((n) => watching(n) && n.state !== 'alert' && Math.hypot(n.x - s.player.x, n.z - s.player.z) < 30);
    c.stance.html(`<b>${st.text}</b><i></i>${sus && st.tone !== 'danger' ? '<span class="sus">Someone is looking</span>' : `${Math.round(s.player.visibility * 100)}% visibility`}`).attr('data-tone', st.tone);

    s.hotbar.forEach((t, i) => { const q = slots[i]; if (!q) return; q.art.html(t ? toolIcon(t) : ''); q.name.text(t ? TOOL_NAMES[t] : ''); q.cell.on('empty', !t).on('active', i === s.activeSlot && !!t).on('locked', !!s.carry); });
    const pk = ctx.heist.pack, load = pk.maxWeight ? pk.weight / pk.maxWeight : 0;
    c.packText.text(`${kg(pk.weight)} / ${pk.maxWeight} kg`); c.packBar.css('--v', Math.min(1, load).toFixed(3)); c.packSlots.text(load > 0.75 ? 'Slowed' : `${pk.slots} / ${pk.maxSlots} slots`); c.pack.on('over', load > 0.75);

    const v = s.player.vehicle === 'sports' ? s.vehicles.sports : s.vehicles.van, cap = ctx.heist.trunkCapacity(v.id), used = trunkUse(v.trunk);
    nearTrunk = !!s.carry || (Math.hypot(v.x - s.player.x, v.z - s.player.z) < 6 && !s.player.vehicle) || (!!s.player.vehicle && v.trunk.length > 0);
    c.trunkName.text(v.kind === 'van' ? (v.trunkOpen ? 'Van trunk, open' : 'Van trunk') : 'Boot'); c.trunkCount.text(`${used} / ${cap}`); const small = v.trunk.filter((i) => ITEMS[i.item].slots === 0).length; c.trunkSmall.show(small > 0).text(`and ${small} small ${small === 1 ? 'item' : 'items'}`); c.trunk.on('open', nearTrunk);
    if (nearTrunk) c.trunkGrid.html([...v.trunk.filter((i) => ITEMS[i.item].slots > 0).map((i) => `<span class="filled" style="grid-column:span ${Math.min(3, ITEMS[i.item].slots)}" title="${ITEMS[i.item].name}">${itemIcon(i.item)}</span>`), ...Array.from({ length: Math.max(0, cap - used) }, () => '<span></span>')].join(''));
  };

  const driving = () => {
    const v = s.player.vehicle ? s.vehicles[s.player.vehicle] : null;
    c.drive.show(!!v); c.hotbar.show(!v);
    if (!v) return;
    const top = v.kind === 'van' ? 11.5 : 18, heavy = v.trunk.length;
    c.speed.text(String(Math.round(Math.abs(v.speed) * 2.237))); c.speedBar.css('--v', Math.min(1, Math.abs(v.speed) / top).toFixed(2)); c.dgear.text(v.speed < -0.15 ? 'R' : 'D').on('rev', v.speed < -0.15);
    c.cargo.html(`${icon(v.kind === 'van' ? 'trunk' : 'pack')}${v.trunkOpen ? '<u>Doors open</u>' : heavy ? `${heavy} loaded, doors shut` : v.kind === 'van' ? 'Trunk empty' : 'No trunk'}`);
  };

  /** Arrow at the edge of the view, or a pin over the place once it is on screen. */
  const cueAt = () => {
    const p = s.player, d = cue ? Math.hypot(cue.x - p.x, cue.z - p.z) : 0, show = !!cue && d > (cue.y === 1 ? 3.2 : 7) && !s.paused && !ctx.heist.minigame && !host.waiting && !p.scoping;
    c.guide.show(show);
    if (!show || !cue) return;
    const r = rem(), a = ctx.view.project(cue.x, cue.y, cue.z), cx = innerWidth / 2, cy = innerHeight / 2, x0 = 5 * r, x1 = innerWidth - 5 * r, y0 = 12 * r, y1 = innerHeight - 13 * r;
    const dx = a.x - cx, dy = a.y - cy, k = Math.min(1, dx ? (dx > 0 ? x1 - cx : cx - x0) / Math.abs(dx) : 1, dy ? (dy > 0 ? y1 - cy : cy - y0) / Math.abs(dy) : 1), off = k < 1;
    c.guide.on('pin', !off).attr('data-tone', cue.tone); c.glabel.text(cue.label); c.gdist.text(`${Math.round(d)} m`);
    c.garrow.css('--a', `${(off ? (Math.atan2(dy, dx) * 180) / Math.PI : 90).toFixed(0)}deg`);
    c.guide.node.style.transform = `translate(${(cx + dx * k).toFixed(1)}px,${(cy + dy * k - (off ? 0 : 2.2 * r)).toFixed(1)}px) translate(-50%,-50%)`;
  };

  const prompt = () => {
    const h = ctx.heist, q = h.prompt, p = s.player, show = !!q && !h.minigame && !s.paused && !host.waiting;
    c.prompt.show(show);
    if (!show || !q) return;
    c.promptText.html(q.blocked ? `${esc(q.label)}<small>${esc(q.blocked)}</small>` : esc(q.label)); c.prompt.on('blocked', !!q.blocked);
    c.ringFill.css('stroke-dashoffset', (100 - h.holdProgress * 100).toFixed(1));
    const v = p.vehicle ? s.vehicles[p.vehicle] : null, a = v ? ctx.view.project(v.x, 2.6, v.z) : ctx.view.project(p.x, p.y + 1.25, p.z), r = rem();
    const x = Math.min(innerWidth - 16 * r, Math.max(2 * r, a.x + (v ? 2 : 1.9) * r)), y = Math.min(innerHeight - 11 * r, Math.max(9 * r, a.y - 1.2 * r));
    c.prompt.node.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  };

  return {
    root: hud, toast,
    /** Buttons take no clicks or focus while something is open above them. */
    lock(on: boolean) { if (hud.inert !== on) hud.inert = on; },
    update(dt: number) {
      const show = s.mode === 'playing';
      hud.classList.toggle('off', !show);
      if (!show) return;
      clock += dt;
      const p = s.player;
      noise = p.noiseDb > noise ? p.noiseDb : noise + (p.noiseDb - noise) * Math.min(1, dt * 6); vis += (p.visibility - vis) * Math.min(1, dt * 10);
      cash += (s.cash - cash) * Math.min(1, dt * 6); if (Math.abs(s.cash - cash) < 1) cash = s.cash;
      c.clock.text(clockText(s.time)); c.cash.text(money(cash));
      c.visBar.css('--v', vis.toFixed(2)); c.visText.text(`${Math.round(vis * 100)}% (${visWord(vis)})`); c.visRow.on('warn', vis > 0.5).on('danger', vis > 0.75);
      const lit = Math.round((Math.max(0, noise - 18) / 82) * SEGMENTS);
      ticks.forEach((t, i) => t.on('on', i < lit)); c.noiseText.text(`${Math.round(noise)} dB (${noiseWord(noise)})`); c.noiseRow.on('warn', noise > 62).on('danger', noise > 78);
      c.stamina.show(p.stamina < 0.995); c.staminaBar.css('--v', p.stamina.toFixed(2)); c.stamina.on('low', p.stamina < 0.25);
      c.heavy.show(!!s.carry);
      if (s.carry) { const d = ITEMS[s.carry.item]; c.heavyName.text(`Carrying ${d.name}, ${kg(d.weight)} kg`); c.heavyBar.css('--v', Math.min(1, d.weight / 32).toFixed(2)); c.heavyRun.css('--v', Math.max(0.42, 0.8 - d.weight * 0.012).toFixed(2)); }
      const w = host.waiting; c.waiting.show(!!w); if (w) c.waiting.html(`${icon('fast')} Waiting until ${clockText(w.target)} <small>Press any key to stop</small>`);
      c.fast.on('on', host.fastOn); hud.classList.toggle('dim', !!ctx.heist.minigame); hud.classList.toggle('scoping', p.scoping);
      banner(); driving(); cueAt();
      if ((slowAt -= dt) <= 0) { slowAt = 0.12; slow(); }
      prompt();
      if ((mapAt -= dt) <= 0) {
        mapAt = 1 / 20;
        const f = fit(mini), v = p.vehicle ? s.vehicles[p.vehicle] : p, az = ctx.view.azimuth;
        if (f) drawMap(f.g, ctx, { cx: v.x, cz: v.z, scale: f.w / (p.vehicle ? 92 : 62), rot: az, w: f.w, h: f.h, full: false, dpr: f.dpr }, clock);
        c.north.css('--a', `${((az * 180) / Math.PI).toFixed(0)}deg`);
      }
    },
  };
}
