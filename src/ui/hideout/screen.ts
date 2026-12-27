import { clockText, dayOf, hourOf } from '../../core/clock';
import type { GearId, HeldItem, ToolId } from '../../core/types';
import { houseById } from '../../data/compile';
import { ITEMS } from '../../data/items';
import { completion, nextHour } from '../../economy';
import { pawnCap } from '../../economy/market';
import { CONTRACTS, contractById, spoiled, unlocked } from '../../economy/contracts';
import { assignSlot, GEAR, gearById, ownedTools } from '../../economy/gear';
import { wantedCategory } from '../../economy/market';
import { actions, el, esc, kg, money, plural } from '../dom';
import { icon, itemIcon, toolIcon, type UiIcon } from '../icons';
import { timeline } from '../logic';
import { contractAct, contractList } from '../panels/contracts';
import { loadout } from '../panels/pack';
import type { PanelCtx } from '../panels/panel';
import { dial, dialDrag, spanText } from '../panels/wait';
import type { Station } from './scene';

type Tab = Exclude<Station, 'title'>;
const TABS: [Tab, UiIcon, string][] = [['debrief', 'home', 'Debrief'], ['pawn', 'cart', 'Pawn shop'], ['contracts', 'contract', 'Contracts'], ['gear', 'gear', 'Gear'], ['stash', 'trunk', 'Stash'], ['leave', 'clock', 'Head out']];
const CATEGORY: Record<string, string> = { jewelry: 'jewelry', watch: 'watches', electronics: 'electronics', art: 'art', antique: 'antiques', document: 'documents', appliance: 'appliances', instrument: 'instruments' };
const GEAR_ICON: Partial<Record<GearId, UiIcon>> = { sneakers: 'run', backpack_2: 'pack', backpack_3: 'pack', trunk_2: 'trunk', trunk_3: 'trunk' };

export function createHideout(p: PanelCtx, root: HTMLElement, go: { station(s: Station): void; menu(): void }) {
  const { ctx } = p, s = ctx.state, eco = p.eco, screen = el('div', 'hide off', `<header class="hbar glass"><b>Hideout</b><i class="sep"></i><span data-time></span><span class="grow"></span><b class="cashv" data-cash></b><button class="btn quiet" data-act="menu">${icon('gear')}</button></header><nav class="tabs glass">${TABS.map(([t, i, n], k) => `<button data-act="tab:${t}">${icon(i)}<span>${n}</span><kbd>${k + 1}</kbd><em></em></button>`).join('')}</nav><main class="glass sheet"></main>`);
  root.append(screen);
  const main = screen.querySelector<HTMLElement>('main')!, tabs = [...screen.querySelectorAll<HTMLElement>('.tabs button')], timeEl = screen.querySelector<HTMLElement>('[data-time]')!, cashEl = screen.querySelector<HTMLElement>('[data-cash]')!;
  let tab: Tab = 'debrief', cash = s.cash, slot = 0, hour = 1;
  const picked = new Set<string>();

  /** Contract that would use this item, so it is not pawned by accident. */
  const wantedBy = (i: HeldItem) => [...s.contractsActive.map(contractById), ...CONTRACTS.filter((c) => unlocked(s, c) && !s.contractsDone.includes(c.id) && !s.contractsActive.includes(c.id))].find((c) => c && c.houseId === i.houseId && c.wants.includes(i.item) && !spoiled(c, i)) ?? null;
  const free = () => s.stash.filter((i) => !wantedBy(i));
  const story = (i: HeldItem) => [i.houseId ? houseById[i.houseId].number : '', i.run?.hot ? 'hot' : '', i.run?.alarm ? 'alarm' : '', i.run?.seen ? 'seen' : ''].filter(Boolean).join(', ');

  const views: Record<Tab, () => string> = {
    debrief() {
      const r = eco().summary;
      if (!r) return `<h2>Welcome back</h2><p class="lead">Day ${dayOf(s.time)}, ${clockText(s.time)}. ${s.stash.length ? `${plural(s.stash.length, 'item')} on the shelves.` : 'The shelves are empty.'}</p>${career()}${nextUp()}`;
      const title = { clean: 'Clean getaway', hot: 'Out with the police behind you', busted: 'Released', empty: 'Nothing taken' }[r.outcome], text = { clean: 'Nobody followed you.', hot: 'These goods are hot. The pawn shop pays 15% less for them.', busted: 'The goods are back with their owners and the fine is paid. Your tools are still yours.', empty: 'A quiet drive is still useful if you learned something.' }[r.outcome];
      const flags = r.outcome === 'busted' ? [] : [[!r.seen, 'Not seen', 'Seen'], [!r.alarm, 'No alarm', 'Alarm tripped'], [!r.forced, 'No damage', 'Something smashed']] as [boolean, string, string][];
      return `<h2>${title}</h2><p class="lead">${text}</p>${r.completed.map((h) => `<div class="won">${icon('star')}<div><b>${houseById[h].number} ${esc(houseById[h].name)} completed</b><small>You have everything worth coming for.</small></div></div>`).join('')}
        <div class="sum">${r.outcome === 'busted' ? `<div><small>Fine</small><b class="bad">${money(-r.fine).replace('$-', '-$')}</b></div><div><small>Goods lost</small><b>${r.items.length}</b></div>` : `<div><small>Cash found</small><b class="good">${money(r.cashFound)}</b></div><div><small>Goods at pawn value</small><b>${money(r.worth)}</b></div><div><small>Items</small><b>${r.items.length}</b></div>`}<div><small>Time out</small><b>${spanText(r.minutes)}</b></div></div>
        ${flags.length && r.items.length ? `<ul class="flags">${flags.map(([ok, a, b]) => `<li class="${ok ? 'ok' : 'no'}">${icon(ok ? 'check' : 'cross')}${ok ? a : b}</li>`).join('')}</ul>` : ''}
        ${r.items.length ? `<div class="grid ${r.outcome === 'busted' ? 'lost' : ''}">${r.items.map((i) => `<span class="it ${ITEMS[i.item].rarity}">${itemIcon(i.item)}<span>${esc(ITEMS[i.item].name)}</span></span>`).join('')}</div>` : ''}${nextUp()}`;
    },
    pawn() {
      const want = wantedCategory(s.time), list = [...s.stash].sort((a, b) => ITEMS[b.item].value - ITEMS[a.item].value);
      for (const u of [...picked]) if (!list.some((i) => i.uid === u)) picked.delete(u);
      const cap = pawnCap(s), total = list.filter((i) => picked.has(i.uid)).reduce((n, i) => n + eco().price(i), 0), spare = free();
      return `<h2>Pawn shop</h2><p class="lead">Cash today, no questions, about half the real value. Short of <b>${CATEGORY[want]}</b> today and paying more for them.${cap < Infinity ? ` <b>${money(cap)}</b> a piece is the limit until you complete another house.` : ''}</p>
        ${list.length ? `<div class="rows">${list.map((i) => { const d = ITEMS[i.item], w = wantedBy(i); return `<button class="rw ${picked.has(i.uid) ? 'on' : ''}" data-act="pick:${i.uid}"><i class="tickbox">${icon('check')}</i><span class="ic ${d.rarity}">${itemIcon(i.item)}</span><span class="nm">${esc(d.name)}<small>${w ? `<u>Wanted: ${esc(w.title)}, ${money(w.payout)}</u>` : eco().price(i) >= cap ? `${story(i)}, worth keeping for later` : story(i)}</small></span><span class="val"><s>${money(d.value)}</s><b class="${d.category === want ? 'good' : ''}">${money(eco().price(i))}</b></span></button>`; }).join('')}</div>
        <footer class="bar2"><button class="btn quiet" data-act="allfree" ${spare.length ? '' : 'disabled'}>Select all not wanted</button><span class="grow"></span><button class="btn primary" data-act="sell" ${picked.size ? '' : 'disabled'}>Sell ${picked.size ? `${picked.size} for ${money(total)}` : ''}</button></footer>` : '<p class="none">Nothing to sell. Bring something back.</p>'}`;
    },
    contracts: () => `<h2>Black-market contracts</h2><p class="lead">Buyers who want one particular thing pay far more than the pawn shop.</p>${contractList(p, true)}`,
    gear() {
      return `<h2>Gear</h2><p class="lead">Everything here pays for itself.</p><div class="gears">${GEAR.map((g) => { const own = s.gear.includes(g.id), need = g.requires && !s.gear.includes(g.requires), poor = s.cash < g.price; return `<article class="${own ? 'own' : need ? 'need' : ''}"><span class="gi">${g.tool ? toolIcon(g.tool) : icon(GEAR_ICON[g.id] ?? 'pack')}</span><div><h4>${esc(g.name)}</h4><p>${esc(g.blurb)}</p></div>${own ? '<span class="tag ok">Owned</span>' : `<button class="btn ${poor || need ? '' : 'primary'}" data-act="buy:${g.id}" ${poor || need ? 'disabled' : ''}>${need ? `Needs ${esc(gearById[g.requires!].name)}` : money(g.price)}</button>`}</article>`; }).join('')}</div><h3>Hotbar <small>Pick a slot, then a tool</small></h3>${loadout(s.hotbar, ownedTools(s.gear), slot)}`;
    },
    stash() {
      const by = ctx.houses.map((h) => [h, s.stash.filter((i) => i.houseId === h.id)] as const).filter(([, l]) => l.length), worth = s.stash.reduce((n, i) => n + ITEMS[i.item].value, 0);
      return `<h2>Stash</h2><p class="lead">${s.stash.length ? `${plural(s.stash.length, 'item')} with a real value of ${money(worth)}.` : 'Empty shelves. Everything you bring back is stored here until you sell or deliver it.'}</p>${by.map(([h, l]) => `<h3>${h.number} ${esc(h.name)}</h3><div class="rows">${l.map((i) => { const d = ITEMS[i.item], w = wantedBy(i); return `<div class="rw"><span class="ic ${d.rarity}">${itemIcon(i.item)}</span><span class="nm">${esc(d.name)}<small>${kg(d.weight)} kg${story(i).includes(',') ? `, ${story(i).split(', ').slice(1).join(', ')}` : ''}</small></span>${w ? `<span class="tag">${esc(w.title)}</span>` : ''}<span class="val"><b>${money(d.value)}</b></span></div>`; }).join('')}</div>`).join('')}`;
    },
    leave() {
      const t = nextHour(s.time, hour), focus = s.contractsActive.map(contractById).find(Boolean)?.houseId ?? ctx.houses.find((h) => !s.houses[h.id].completed)?.id ?? 'h101', h = houseById[focus], rings = h.residents.map((r) => ({ name: r.name, blocks: timeline(r, s.houses[h.id].recon) }));
      return `<h2>Head out</h2><p class="lead">Choose when the van leaves. Houses replace ordinary things after a few days.</p><div class="waitp">${dial(hourOf(s.time), hour, rings, clockText(t), `in ${spanText(t - s.time)}`)}<div class="waitside"><div class="presets">${([['21:00', 21], ['Midnight', 0], ['02:00', 2], ['Morning', 9], ['Midday', 13]] as const).map(([n, v]) => `<button class="btn ${hour === v ? 'on' : ''}" data-act="hour:${v}">${n}</button>`).join('')}</div>${rings.some((r) => r.blocks.some((b) => b.known)) ? `<p class="who2">Inner rings: ${h.number}, ${rings.map((r) => esc(r.name.split(' ')[0])).join(' then ')}. <span class="k away">Away</span> <span class="k sleep">Asleep</span> <span class="k up">Up</span></p>` : ''}<button class="btn primary wide" data-act="go">Drive out at ${clockText(t)}</button><button class="btn wide" data-act="rest">Lie low for a day</button></div></div>${houses()}`;
    },
  };
  const career = () => `<div class="sum"><div><small>Earned</small><b class="good">${money(s.totalEarned)}</b></div><div><small>Trips</small><b>${s.stats.heists}</b></div><div><small>Best haul</small><b>${money(s.stats.bestHaul)}</b></div><div><small>Arrests</small><b>${s.stats.arrests}</b></div></div>${houses()}`;
  const houses = () => `<h3>Greenview Terrace</h3><div class="hprog">${ctx.houses.map((h) => { const t = s.houses[h.id], v = completion(h, t.secured); return `<div><b>${h.number}</b><span>${esc(h.name)}</span><i style="--v:${v}"></i><small>${t.completed ? 'Completed' : `${Math.round(v * 100)}%`}</small></div>`; }).join('')}</div>`;
  const nextUp = () => {
    const ready = eco().contracts.filter((c) => s.contractsActive.includes(c.id)).length, buy = GEAR.filter((g) => !s.gear.includes(g.id) && (!g.requires || s.gear.includes(g.requires))).sort((a, b) => a.price - b.price)[0];
    return `<div class="next">${s.stash.length ? `<button data-act="tab:pawn">${icon('cart')}<span>Sell goods<small>${plural(s.stash.length, 'item')} in the stash</small></span></button>` : ''}<button data-act="tab:contracts">${icon('contract')}<span>${ready ? plural(ready, 'active contract') : 'Take a contract'}<small>Pays more than the pawn shop</small></span></button>${buy ? `<button data-act="tab:gear">${icon('gear')}<span>${esc(buy.name)}<small>${s.cash >= buy.price ? 'You can afford this' : `${money(buy.price - s.cash)} short`}</small></span></button>` : ''}<button data-act="tab:leave">${icon('clock')}<span>Head out<small>Choose the hour</small></span></button></div>`;
  };

  const draw = (keep = true) => {
    const top = keep ? main.scrollTop : 0;
    main.innerHTML = views[tab](); main.scrollTop = top;
    tabs.forEach((b, i) => b.classList.toggle('sel', TABS[i][0] === tab));
    const ready = eco().contracts.filter((c) => s.contractsActive.includes(c.id) && c.wants.every((w) => s.stash.some((i) => i.item === w && i.houseId === c.houseId && !spoiled(c, i)))).length, note = [0, s.stash.length, ready, 0, 0, 0];
    tabs.forEach((b, i) => { b.querySelector('em')!.textContent = note[i] ? String(note[i]) : ''; });
    timeEl.textContent = `Day ${dayOf(s.time)}, ${clockText(s.time)}`;
  };
  const open = (t: Tab) => { if (t === tab) return; tab = t; go.station(t); ctx.audio.play('ui_open'); draw(false); main.classList.remove('in'); void main.offsetWidth; main.classList.add('in'); };
  dialDrag(main, (h) => { if (tab === 'leave') { hour = h; draw(); } }, (d) => { hour = (hour + d * 0.25 + 24) % 24; draw(); });
  actions(screen, (act, arg) => {
    if (act === 'tab') open(arg as Tab);
    else if (act === 'menu') go.menu();
    else if (act === 'pick') { if (!picked.delete(arg)) picked.add(arg); ctx.audio.play('ui_click'); draw(); }
    else if (act === 'allfree') { const f = free(), all = f.every((i) => picked.has(i.uid)); picked.clear(); if (!all) f.forEach((i) => picked.add(i.uid)); ctx.audio.play('ui_click'); draw(); }
    else if (act === 'sell') { const n = eco().sell([...picked]); picked.clear(); ctx.ui.toast(`Sold for ${money(n)}`, 'good'); draw(); }
    else if (act === 'buy') { if (eco().buy(arg as GearId)) ctx.ui.toast(`${gearById[arg as GearId].name} bought`, 'good'); draw(); }
    else if (act === 'lslot') { slot = +arg; ctx.audio.play('ui_click'); draw(); }
    else if (act === 'ltool') { assignSlot(s.hotbar, slot, (arg || null) as ToolId | null); ctx.audio.play('pickup'); draw(); }
    else if (act === 'hour') { hour = +arg; ctx.audio.play('dial_notch'); draw(); }
    else if (act === 'rest') { eco().sleepDay(); ctx.audio.play('ui_close'); ctx.ui.toast(`Day ${dayOf(s.time)}`); draw(); }
    else if (act === 'go') { ctx.audio.play('car_start'); eco().departAt(hour); }
    else if (contractAct(p, act, arg)) draw();
  });
  return {
    root: screen, redraw: () => draw(),
    enter() { tab = 'debrief'; picked.clear(); cash = s.cash - (eco().summary?.cashFound ?? 0); hour = s.houses.h101.completed ? 1 : 0; go.station('debrief'); draw(false); },
    key(n: number) { if (TABS[n]) open(TABS[n][0]); },
    update(dt: number) { cash += (s.cash - cash) * Math.min(1, dt * 5); if (Math.abs(s.cash - cash) < 1) cash = s.cash; const t = money(cash); if (cashEl.textContent !== t) cashEl.textContent = t; },
  };
}
