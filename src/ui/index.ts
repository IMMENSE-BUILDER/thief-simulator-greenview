import type { GameContext } from '../core/context';
import { clearSave, hasSave, resetGame, save } from '../core/state';
import type { HouseId, PanelId, System, UiService } from '../core/types';
import type { Economy } from '../economy';
import { actions, el, esc, key, money, plural } from './dom';
import { createHideout } from './hideout/screen';
import { createHideoutScene } from './hideout/scene';
import { createHints } from './hints';
import { createHud } from './hud';
import { icon, ICON_DEFS, type UiIcon } from './icons';
import { danger } from './logic';
import { createContracts } from './panels/contracts';
import { createMapPanel } from './panels/mapPanel';
import { createNotebook } from './panels/notebook';
import { createPack } from './panels/pack';
import type { Panel, PanelCtx } from './panels/panel';
import { createSettings, QUALITY_RATIO } from './panels/settings';
import { createWait } from './panels/wait';
import './ui.css';

const TABS: [PanelId, UiIcon, string, string][] = [['notebook', 'book', 'Notebook', 'Tab'], ['contracts', 'contract', 'Contracts', 'J'], ['map', 'map', 'Map', 'M'], ['pack', 'pack', 'Pack', 'I'], ['settings', 'gear', 'Pause', 'Esc']];
const HOTKEYS = [['notebook', 'notebook'], ['contracts', 'contracts'], ['map', 'map'], ['pack', 'pack'], ['wait', 'wait']] as const;

export function createUi(ctx: GameContext): UiService & System {
  const { state: s, input, bus } = ctx, root = document.getElementById('ui')!;
  root.innerHTML = ICON_DEFS;
  const layer = (cls: string) => { const n = el('div', cls); root.append(n); return n; };
  const hudHost = layer('layer'), overlay = layer('layer overlay'), hideHost = layer('layer'), panelHost = layer('layer'), titleHost = layer('layer'), endHost = layer('layer'), askHost = layer('layer'), veil = layer('veil');
  const eco = () => ctx.economy as Economy;

  // ------------------------------------------------------------ confirm box
  let asking = false;
  const confirm: PanelCtx['confirm'] = (o, then) => {
    asking = true;
    const box = el('div', 'ask', `<div class="glass"><h2>${esc(o.title)}</h2><p>${esc(o.text)}</p><div class="acts"><button class="btn quiet" data-act="no">Cancel</button><button class="btn ${o.danger ? 'danger' : 'primary'}" data-act="yes">${esc(o.yes)}</button></div></div>`);
    actions(box, (a) => { asking = false; box.remove(); ctx.audio.play('ui_click'); if (a === 'yes') then(); });
    askHost.append(box); box.querySelector<HTMLElement>('[data-act=yes]')!.focus();
  };
  const dropAsk = () => { asking = false; askHost.replaceChildren(); };

  // ------------------------------------------------------------ waiting
  let waiting: { target: number; from: number } | null = null, fastOn = false, waitStarted = 0;
  const stopTime = (why?: string) => { if (!waiting && !fastOn) return; const w = waiting; waiting = null; fastOn = false; s.timeScale = 1; if (w && !panel) input.captured = false; if (why) hud.toast(why, 'warn'); };
  const startWait = (target: number) => { fastOn = false; waiting = { target, from: s.time }; waitStarted = 0; input.captured = true; };
  bus.on('playerSpotted', () => stopTime('You were seen')); bus.on('policeCalled', () => stopTime('Someone called the police')); bus.on('alarmTripped', () => stopTime());
  addEventListener('keydown', (e) => { if (waiting && waitStarted > 0.25 && !e.repeat) stopTime(); });

  const hud = createHud(ctx, hudHost, {
    open: (p) => open(p), get fastOn() { return fastOn; }, get waiting() { return waiting; },
    fast() { if (fastOn) stopTime(); else { const d = danger(ctx); if (d) hud.toast(d, 'warn'); else { fastOn = true; s.timeScale = 6; } } },
  });
  const hints = createHints(ctx, hudHost);

  // ------------------------------------------------------------ panels
  let panel: PanelId | null = null;
  const close = () => {
    if (!panel) return;
    (document.activeElement as HTMLElement | null)?.blur();
    panel = null; panelHost.replaceChildren(); hideHost.classList.remove('behind'); titleHost.classList.remove('behind');
    s.paused = false; input.captured = s.mode !== 'playing' || !!ctx.heist.minigame;
    ctx.audio.play('ui_close');
  };
  const pc: PanelCtx = { ctx, eco, close, confirm };
  const notebook = createNotebook(pc);
  const toTitle = () => { close(); if (s.mode === 'playing') { save(s); } s.mode = 'title'; bus.emit('modeChanged', { mode: 'title' }); };
  const panels: Record<PanelId, Panel> = {
    notebook, contracts: createContracts(pc), pack: createPack(pc), wait: createWait(pc, startWait),
    map: createMapPanel(pc, (id: HouseId) => { notebook.select(id); open('notebook'); }),
    settings: createSettings(pc, {
      quit: toTitle,
      reset() { resetGame(s); close(); s.mode = 'title'; bus.emit('modeChanged', { mode: 'title' }); clearSave(); title(); },
      hints() { if (s.tutorial < 0) hints.restart(); else s.tutorial = -1; },
    }),
  };
  let body: HTMLElement | null = null;
  const open = (id: PanelId) => {
    if (s.mode === 'busted' || endHost.childElementCount || (s.mode !== 'playing' && id !== 'settings') || ctx.heist.minigame) return;
    stopTime();
    const first = panel === null;
    panel = id; s.paused = s.mode === 'playing'; input.captured = true;
    const tabs = s.mode === 'playing' && id !== 'wait', frame = el('div', `panel p-${id} ${first ? 'in' : ''}`, `<div class="glass box">${tabs ? `<nav class="ptabs">${TABS.map(([t, i, n, k]) => `<button class="${t === id ? 'sel' : ''}" data-act="panel:${t}">${icon(i)}<span>${n}</span>${key(k)}</button>`).join('')}<button class="x" data-act="close" aria-label="Close">${icon('cross')}</button></nav>` : `<button class="x lone" data-act="close" aria-label="Close">${icon('cross')}</button>`}<div class="body"></div></div>`);
    body = frame.querySelector<HTMLElement>('.body')!;
    const at = body;
    actions(frame, (act, arg) => { if (act === 'panel') { open(arg as PanelId); } else if (act === 'close') close(); else { if (!['accept', 'deliver', 'drop', 'ltool', 'dropitem'].includes(act)) ctx.audio.play('ui_click'); panels[id].act?.(act, arg, at); } });
    frame.addEventListener('pointerdown', (e) => { if (e.target === frame) close(); });
    panelHost.replaceChildren(frame);
    hideHost.classList.toggle('behind', s.mode === 'hideout'); titleHost.classList.toggle('behind', s.mode === 'title');
    if (first) ctx.audio.play('ui_open');
    hints.opened(id);
    panels[id].render(at);
    frame.setAttribute('role', 'dialog'); frame.setAttribute('aria-modal', 'true'); frame.setAttribute('aria-label', id === 'settings' ? 'Pause' : id); frame.tabIndex = -1; frame.focus({ preventScroll: true });
  };
  // A panel or a lock being worked owns the keyboard: focus cannot wander to a button behind it.
  addEventListener('focusin', (e) => { const top = asking ? askHost : panel ? panelHost : ctx.heist?.minigame ? overlay : null; if (top && e.target instanceof HTMLElement && e.target !== document.body && !top.contains(e.target)) e.target.blur(); });

  // ------------------------------------------------------------ backdrop
  let stage: ReturnType<typeof createHideoutScene> | null = null, exposure = 1;
  const backdrop = (on: boolean) => {
    if (on && !stage) stage = createHideoutScene(ctx.renderer);
    if (on && !shown) { exposure = ctx.renderer.toneMappingExposure; shown = true; ctx.view.setBackdrop({ scene: stage!.scene, camera: stage!.camera }); } else if (!on && shown) { shown = false; ctx.renderer.toneMappingExposure = exposure; ctx.view.setBackdrop(null); }
  };
  let shown = false;
  const hideout = createHideout(pc, hideHost, { station: (t) => stage?.set(t), menu: () => open('settings') });

  // ------------------------------------------------------------ title
  function title() {
    const saved = hasSave(), done = Object.values(s.houses).filter((h) => h.completed).length;
    titleHost.innerHTML = `<div class="title"><div class="tcol"><h1><small>Thief Simulator</small>Greenview<br>Terrace</h1><p>Six houses, one van, and a street that goes to bed at eleven.</p><div class="menu">${saved ? `<button class="btn primary" data-act="continue">Continue<small>${money(s.cash)}, ${plural(done, 'house')} completed</small></button>` : ''}<button class="btn ${saved ? '' : 'primary'}" data-act="new">New game</button><button class="btn" data-act="settings">Settings and controls</button></div></div></div>`;
  }
  const fade = (then: () => void) => { veil.classList.add('on'); setTimeout(() => { then(); requestAnimationFrame(() => veil.classList.remove('on')); }, 420); };
  let busy = false;
  const once = (fn: () => void) => { if (busy) return; busy = true; fade(() => { busy = false; fn(); }); };
  actions(titleHost, (a) => {
    ctx.audio.unlock(); ctx.audio.play('ui_click');
    if (a === 'settings') open('settings');
    else if (a === 'continue') once(() => eco().continueGame());
    else if (a === 'new') { const begin = () => once(() => eco().newGame()); if (hasSave()) confirm({ title: 'Start over?', text: 'This replaces your saved game.', yes: 'New game', danger: true }, begin); else begin(); }
  });

  // ------------------------------------------------------------ arrest and ending
  const bustedScreen = () => {
    const r = eco().summary;
    endHost.innerHTML = `<div class="busted"><div class="lights"><i></i><i></i></div><div class="bcol"><h1>Busted</h1><p>${r?.caughtBy ? `Caught by ${esc(r.caughtBy)}.` : 'Caught in the act.'}</p><div class="sum"><div><small>Goods confiscated</small><b>${r?.items.length ?? 0}</b></div><div><small>Their value</small><b>${money(r?.worth ?? 0)}</b></div><div><small>Fine</small><b class="bad">${money(r?.fine ?? 0)}</b></div></div><p class="dim">Your tools, stash and contracts are safe at the hideout.</p><button class="btn primary" data-act="release">Back to the hideout</button></div></div>`;
  };
  const endingScreen = () => {
    const t = s.stats, day = Math.floor(s.time / 1440) + 1;
    ctx.audio.play('safe_open');
    endHost.innerHTML = `<div class="ending"><div class="ecol"><h1>Crown Ridge is empty</h1><p>The Old Master, the gold and the egg are on your shelves, and by morning Sebastian Crown will be on every channel. On Greenview Terrace they will talk about it for years. Nobody will think to ask about the van.</p><div class="sum"><div><small>Earned</small><b class="good">${money(s.totalEarned)}</b></div><div><small>Days</small><b>${day}</b></div><div><small>Trips</small><b>${t.heists}</b></div><div><small>Items taken</small><b>${t.itemsStolen}</b></div><div><small>Locks picked</small><b>${t.locksPicked}</b></div><div><small>Safes opened</small><b>${t.safesCracked}</b></div><div><small>Arrests</small><b>${t.arrests}</b></div></div><p class="credit">Thief Simulator: Greenview Terrace</p><button class="btn primary" data-act="free">Keep playing</button></div></div>`;
  };
  actions(endHost, (a) => { ctx.audio.play('ui_click'); if (a === 'release') once(() => eco().release()); else if (a === 'free') once(() => { eco().finishEnding(); endHost.replaceChildren(); hideout.redraw(); }); });

  // ------------------------------------------------------------ mode changes
  const enter = (mode: typeof s.mode) => {
    stopTime(); dropAsk();
    if (panel) { panel = null; panelHost.replaceChildren(); }
    s.paused = false; hideHost.classList.remove('behind'); titleHost.classList.remove('behind');
    input.captured = mode !== 'playing';
    backdrop(mode === 'title' || mode === 'hideout');
    if (mode !== 'title') titleHost.replaceChildren();
    if (mode !== 'busted' && mode !== 'hideout') endHost.replaceChildren();
    hideout.root.classList.toggle('off', mode !== 'hideout');
    if (mode === 'title') { stage!.set('title', true); title(); }
    else if (mode === 'busted') bustedScreen();
    else if (mode === 'hideout') { endHost.replaceChildren(); hideout.enter(); stage!.set('debrief', true); if (eco().endingDue) endingScreen(); }
  };
  bus.on('modeChanged', ({ mode }) => enter(mode));
  bus.on('contractDone', () => { if (s.mode === 'hideout') hideout.redraw(); });

  const applySettings = () => { ctx.audio.setMaster(s.settings.volume); ctx.renderer.setPixelRatio(Math.min(Math.max(1, devicePixelRatio), QUALITY_RATIO[s.settings.quality])); dispatchEvent(new Event('resize')); };
  let quality = s.settings.quality;
  bus.on('settingsChanged', (q) => { if (q.quality !== quality) { quality = q.quality; applySettings(); } });

  let booted = false, engaged = false;
  return {
    get panel() { return panel; }, overlay, open, close, toast: hud.toast,
    update(dt) {
      if (!booted) { booted = true; applySettings(); enter(s.mode); }
      const playing = s.mode === 'playing';
      if (asking) { if (input.rawPressed('escape')) dropAsk(); }
      else if (panel) {
        if (input.rawPressed('escape')) close();
        else for (const [a, id] of HOTKEYS) if (input.rawPressed(a) && playing) { if (panel === id) close(); else open(id); break; }
        if (panel && body) panels[panel].update?.(body, dt);
      } else if (s.mode === 'hideout' && !endHost.childElementCount) {
        if (input.rawPressed('escape')) open('settings');
        for (let i = 0; i < 6; i++) if (input.rawPressed(`slot${i + 1}` as 'slot1')) hideout.key(i);
      } else if (playing && !waiting && !engaged && !ctx.heist.minigame) {
        if (input.pressed('escape')) open('settings');
        else for (const [a, id] of HOTKEYS) if (input.pressed(a)) { open(id); break; }
      }
      // Whatever Escape closed this frame must not also open the pause menu.
      engaged = !!ctx.heist.minigame || s.player.scoping;

      if (playing && !s.paused && (waiting || fastOn)) {
        const d = danger(ctx);
        if (d) stopTime(d);
        else if (waiting) {
          waitStarted += dt;
          const left = waiting.target - s.time;
          if (left <= 0.5) { stopTime(); hud.toast('Time to move'); } else s.timeScale = Math.min(Math.max(20, (waiting.target - waiting.from) / 5), 20 + waitStarted * 200, Math.max(8, left * 3));
        }
      }
      // A minigame that starts under an open panel would fight it for keys.
      if (panel && ctx.heist.minigame) close();
      hud.lock(!!panel || asking || !!ctx.heist.minigame); hud.update(dt); hints.update(dt);
      if (s.mode === 'hideout') hideout.update(dt);
      if (shown && stage) {
        ctx.renderer.toneMappingExposure = 1.15;
        stage.sync(s.stash, s.gear); stage.update(dt, innerWidth, innerHeight);
      }
    },
  };
}
