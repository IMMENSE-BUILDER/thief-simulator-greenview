import { hourOf } from '../../core/clock';
import type { House, HouseId, Level } from '../../core/types';
import { ITEMS } from '../../data/items';
import { completion, scoreDone } from '../../economy';
import { esc, hour } from '../dom';
import { icon, itemIcon } from '../icons';
import { blockIndex, entryPoints, reconShare, security, timeline } from '../logic';
import { floorPlan } from './plan';
import type { Panel, PanelCtx } from './panel';

const pct = (v: number) => `${Math.round(v * 100)}%`;
export function createNotebook({ ctx }: PanelCtx): Panel & { select(id: HouseId): void } {
  const s = ctx.state;
  let sel: HouseId = 'h101', level: Level = 0, picked = false;
  const house = () => ctx.houses.find((h) => h.id === sel)!;

  const day = (h: House) => h.residents.map((r) => {
    const blocks = timeline(r, s.houses[h.id].recon), now = hourOf(s.time), cur = blockIndex(r, now), known = blocks.filter((b) => b.known).length;
    return `<div class="who"><div class="wname"><b>${esc(r.name)}</b><small>${known ? `${known} of ${blocks.length} observed` : 'Not observed yet'}</small></div>
      <div class="line">${blocks.map((b) => { const w = ((b.to - b.from) / 24) * 100, wide = b.to - b.from >= 1.9; return `<span class="blk ${b.known ? `known ${b.activity}` : ''} ${b.index === cur ? 'cur' : ''}" style="left:${(b.from / 24) * 100}%;width:${w}%" title="${b.known ? `${hour(b.from)} to ${hour(b.to)}  ${esc(b.label)}` : 'Not observed'}">${b.known && wide ? `<em>${esc(b.label)}</em>` : b.known ? '' : wide ? '?' : ''}</span>`; }).join('')}<i class="now" style="left:${(now / 24) * 100}%"></i></div></div>`;
  }).join('');

  return {
    select(id) { sel = id; picked = true; level = 0; },
    render(host) {
      if (!picked) { const near = ctx.world.lotAt(s.player.x, s.player.z); if (near) sel = near.id; picked = true; }
      const h = house(), st = s.houses[h.id], sec = security(h, st.securityKnown), known = sec.filter((x) => x.known).length;
      if (h.stories === 1) level = 0;
      host.innerHTML = `<div class="note"><nav class="houses">${ctx.houses.map((q) => { const t = s.houses[q.id]; return `<button class="${q.id === sel ? 'sel' : ''}" data-act="house:${q.id}"><b>${q.number}</b><span>${esc(q.name)}<small>${t.completed ? 'Score taken' : `Recon ${pct(reconShare(q, t.recon))}`}</small></span>${t.completed ? icon('check', 'ok') : ''}<i class="prog" style="--v:${completion(q, t.secured)}"></i></button>`; }).join('')}</nav>
        <section class="page"><header><div><h2>${h.number} ${esc(h.name)}</h2><p>${esc(h.blurb)}</p></div><div class="diff" title="Difficulty ${h.difficulty} of 5"><span>Difficulty</span>${'<i class="on"></i>'.repeat(h.difficulty)}${'<i></i>'.repeat(5 - h.difficulty)}</div></header>
          <h3>Daily routine <small>Watch from the street through binoculars, or look in through a window.</small></h3>
          <div class="days">${day(h)}<div class="hours">${[0, 3, 6, 9, 12, 15, 18, 21, 24].map((n) => `<span style="left:${(n / 24) * 100}%">${String(n).padStart(2, '0')}</span>`).join('')}</div></div>
          <div class="cols">
            <div class="planbox"><h3>Layout ${h.stories === 2 ? `<span class="seg"><button class="${level === 0 ? 'on' : ''}" data-act="level:0">Ground</button><button class="${level === 1 ? 'on' : ''}" data-act="level:1">Upper</button></span>` : ''}</h3>${floorPlan(h, level, st)}<div class="legend"><span class="l1">Unlocked</span><span class="l2">Locked</span><span class="l3">Window</span></div></div>
            <div><h3>Ways in</h3><ul class="list ways">${entryPoints(h).map((e) => `<li class="${e.easy ? 'easy' : ''}">${icon(e.icon)}<span>${e.name}, ${e.side.toLowerCase()}<small>${esc(e.room)}${e.level ? ', upstairs' : ''}</small></span><b>${e.lock}</b></li>`).join('')}</ul></div>
            <div><h3>Security <small>${sec.length ? `${known} of ${sec.length} found` : ''}</small></h3><ul class="list">${sec.length ? sec.map((x) => `<li class="${x.known ? '' : 'unk'}">${x.known ? icon(x.icon) : '<span class="q">?</span>'}<span>${x.known ? `${esc(x.name)}<small>${esc(x.note)}</small>` : 'Something not seen yet'}</span></li>`).join('') : '<li class="none">Nothing but door locks.</li>'}</ul>
              <h3>The score</h3><ul class="list">${scoreDone(h, st.secured).map((x) => `<li class="${x.done ? 'done' : ''}">${itemIcon(x.item)}<span>${esc(ITEMS[x.item].name)}</span>${x.done ? icon('check', 'ok') : ''}</li>`).join('')}</ul><div class="taken"><span>${st.completed ? 'Completed' : 'Bring these and more of the rest home'}</span><b>${pct(completion(h, st.secured))}</b></div></div>
          </div></section></div>`;
    },
    act(act, arg, host) { if (act === 'house') { sel = arg as HouseId; level = 0; this.render(host); } else if (act === 'level') { level = +arg as Level; this.render(host); } },
  };
}
