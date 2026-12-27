import type { ContractDef } from '../../core/types';
import { houseById } from '../../data/compile';
import { ITEMS } from '../../data/items';
import { MAX_ACTIVE } from '../../economy';
import { authoredDone, conditions, CONTRACTS, contractById, matchContract, unlocked } from '../../economy/contracts';
import { esc, money, plural } from '../dom';
import { icon, itemIcon } from '../icons';
import { inHand } from '../logic';
import type { Panel, PanelCtx } from './panel';

/** Contract card shared by the notebook panel and the hideout board. */
export function contractCard(p: PanelCtx, c: ContractDef, atHideout: boolean): string {
  const s = p.ctx.state, active = s.contractsActive.includes(c.id), done = s.contractsDone.includes(c.id), open = unlocked(s, c), h = houseById[c.houseId];
  if (!open && !done) { const left = (c.requiresCompleted ?? 0) - authoredDone(s); return `<article class="ct lock">${icon('lock')}<div><h4>${h.number} ${esc(h.name)}</h4><p>Opens after ${plural(left, 'more contract')}.</p></div><b class="pay">${money(c.payout)}</b></article>`; }
  const m = matchContract(c, s.stash), hand = inHand(s).filter((i) => i.houseId === c.houseId).map((i) => i.item);
  const wants = m.wants.map((w) => {
    const k = hand.indexOf(w.item), held = w.state === 'missing' && k >= 0;
    if (held) hand.splice(k, 1);
    return `<li class="${done ? 'ready' : held ? 'held' : w.state}">${itemIcon(w.item)}<span>${esc(ITEMS[w.item].name)}<small>${done ? 'Delivered' : w.state === 'ready' ? 'In the stash' : w.state === 'spoiled' ? esc(w.why) : held ? 'With you' : ''}</small></span></li>`;
  }).join('');
  const conds = conditions(c), full = s.contractsActive.length >= MAX_ACTIVE;
  const button = done ? '<span class="tag ok">Paid</span>' : active ? (atHideout ? `<button class="btn primary" data-act="deliver:${c.id}" ${m.ready ? '' : 'disabled'}>Deliver</button>` : '<span class="tag">Active</span>') + `<button class="btn quiet" data-act="drop:${c.id}">Drop</button>` : `<button class="btn" data-act="accept:${c.id}" ${full ? `disabled title="${MAX_ACTIVE} contracts at a time"` : ''}>Accept</button>`;
  return `<article class="ct ${active ? 'active' : ''} ${done ? 'done' : ''} ${c.order ? 'order' : ''}"><header><div><h4>${esc(c.title)}</h4><small>${esc(c.client)}, ${h.number} ${esc(h.name)}</small></div><b class="pay">${money(c.payout)}</b></header><p>${esc(c.brief)}</p><ul class="wants">${wants}</ul><footer><span class="conds">${conds.map((x) => `<i>${x}</i>`).join('')}</span><span class="acts">${button}</span></footer></article>`;
}
export function contractList(p: PanelCtx, atHideout: boolean): string {
  const s = p.ctx.state, all = p.eco().contracts, active = s.contractsActive.map(contractById).filter((c): c is ContractDef => !!c);
  const avail = all.filter((c) => !c.order && !s.contractsActive.includes(c.id) && !s.contractsDone.includes(c.id) && unlocked(s, c)), orders = all.filter((c) => c.order && !s.contractsActive.includes(c.id));
  const locked = CONTRACTS.filter((c) => !unlocked(s, c) && !s.contractsDone.includes(c.id)), done = CONTRACTS.filter((c) => s.contractsDone.includes(c.id));
  const group = (t: string, note: string, list: readonly ContractDef[]) => (list.length ? `<h3>${t} <small>${note}</small></h3><div class="cts">${list.map((c) => contractCard(p, c, atHideout)).join('')}</div>` : '');
  return group('Active', `${active.length} of ${MAX_ACTIVE}`, active) + group('On the board', '', avail) + group('Today\'s orders', 'Ordinary goods, gone tomorrow', orders) + group('Later', '', locked.slice(0, 4)) + group('Paid', `${done.length} of ${CONTRACTS.length}`, done);
}
export function contractAct(p: PanelCtx, act: string, arg: string): boolean {
  const e = p.eco();
  if (act === 'accept') e.acceptContract(arg); else if (act === 'deliver') { const c = contractById(arg); if (e.deliverContract(arg) && c) p.ctx.ui.toast(`${c.client} paid ${money(c.payout)}`, 'good'); } else if (act === 'drop') { p.ctx.audio.play('ui_close'); e.dropContract(arg); } else return false;
  return true;
}
export function createContracts(p: PanelCtx): Panel {
  return {
    render(host) { host.innerHTML = `<div class="scroll contracts">${contractList(p, false)}<p class="foot">Bring the goods to the hideout to get paid.</p></div>`; },
    act(act, arg, host) { if (contractAct(p, act, arg)) this.render(host); },
  };
}
