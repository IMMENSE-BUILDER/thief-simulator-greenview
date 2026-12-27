import type { HeldItem, ToolId } from '../../core/types';
import { ITEMS } from '../../data/items';
import { assignSlot, GEAR, ownedTools, TOOL_NAMES } from '../../economy/gear';
import { esc, kg, money } from '../dom';
import { icon, itemIcon, toolIcon } from '../icons';
import { returnToOwner } from '../../economy/market';
import type { Panel, PanelCtx } from './panel';

/** Hotbar editor: pick a slot, then a tool. Shared with the gear shop. */
export function loadout(hotbar: (ToolId | null)[], owned: ToolId[], slot: number): string {
  return `<div class="loadout"><div class="lslots">${hotbar.map((t, i) => `<button class="slot ${i === slot ? 'active' : ''} ${t ? '' : 'empty'}" data-act="lslot:${i}"><kbd>${i + 1}</kbd><span class="art">${t ? toolIcon(t) : ''}</span><span class="nm">${t ? TOOL_NAMES[t] : 'Empty'}</span></button>`).join('')}</div><div class="ltools">${owned.map((t) => `<button class="${hotbar[slot] === t ? 'on' : ''}" data-act="ltool:${t}" title="${TOOL_NAMES[t]}">${toolIcon(t)}<span>${TOOL_NAMES[t]}</span></button>`).join('')}<button data-act="ltool:" title="Leave the slot empty">${icon('cross')}<span>Empty</span></button></div></div>`;
}
export function createPack({ ctx, eco }: PanelCtx): Panel {
  const s = ctx.state;
  let sel: string | null = null, slot = 0;
  const cell = (i: HeldItem) => `<button class="it ${ITEMS[i.item].rarity} ${i.uid === sel ? 'sel' : ''}" data-act="item:${i.uid}">${itemIcon(i.item)}<span>${esc(ITEMS[i.item].name)}</span></button>`;
  return {
    render(host) {
      const k = ctx.heist.pack, item = s.backpack.find((i) => i.uid === sel) ?? null, d = item ? ITEMS[item.item] : null, load = k.maxWeight ? k.weight / k.maxWeight : 0, vans = Object.values(s.vehicles).filter((v) => v.trunk.length);
      const worth = s.backpack.reduce((n, i) => n + ITEMS[i.item].value, 0);
      host.innerHTML = `<div class="packp"><section><h3>Backpack <small>${kg(k.weight)} of ${k.maxWeight} kg, ${k.slots} of ${k.maxSlots} slots</small></h3><div class="load ${load > 0.75 ? 'over' : ''}"><i style="--v:${Math.min(1, load)}"></i></div>${load > 0.75 ? '<p class="gold">Above three quarters full you move slower and louder.</p>' : ''}
        <div class="grid">${s.backpack.map(cell).join('')}${Array.from({ length: Math.max(0, k.maxSlots - s.backpack.length) }, () => '<span class="it none"></span>').join('')}</div>
        ${vans.map((v) => `<h3>${v.kind === 'van' ? 'Van trunk' : 'Boot'}</h3><div class="grid">${v.trunk.map((i) => `<span class="it ${ITEMS[i.item].rarity}">${itemIcon(i.item)}<span>${esc(ITEMS[i.item].name)}</span></span>`).join('')}</div>`).join('')}</section>
        <aside><div class="detail">${item && d ? `<span class="big ${d.rarity}">${itemIcon(item.item)}</span><h2>${esc(d.name)}</h2><p class="rar ${d.rarity}">${d.rarity}</p><dl><dt>Real value</dt><dd>${money(d.value)}</dd><dt>Pawn shop today</dt><dd>${money(eco().price(item))}</dd><dt>Weight</dt><dd>${kg(d.weight)} kg</dd></dl><button class="btn" data-act="dropitem:${item.uid}">${icon('drop')} Leave it behind</button>` : `<h2>${s.backpack.length ? money(worth) : 'Empty'}</h2><p>${s.backpack.length ? 'Real value of what is in the pack. Select an item to inspect it.' : 'Small loot goes in here. Large loot is carried to the van.'}</p>`}</div>
        <h3>Hotbar</h3>${loadout(s.hotbar, ownedTools(s.gear), slot)}<h3>Also equipped</h3><ul class="passive">${GEAR.filter((g) => !g.tool && s.gear.includes(g.id)).map((g) => `<li>${esc(g.name)}</li>`).join('') || '<li>Nothing yet</li>'}</ul></aside></div>`;
    },
    act(act, arg, host) {
      if (act === 'item') sel = sel === arg ? null : arg;
      else if (act === 'lslot') slot = +arg;
      else if (act === 'ltool') { assignSlot(s.hotbar, slot, (arg || null) as ToolId | null); ctx.audio.play('pickup'); }
      else if (act === 'dropitem') {
        const i = s.backpack.findIndex((q) => q.uid === arg);
        if (i >= 0) { const [item] = s.backpack.splice(i, 1); returnToOwner(s, [item]); ctx.audio.play('drawer', { volume: 0.7 }); ctx.ui.toast(`${ITEMS[item.item].name} left behind`); }
        sel = null;
      } else return;
      this.render(host);
    },
  };
}
