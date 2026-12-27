import type { GameContext } from '../core/context';
import { daylight, hourOf } from '../core/clock';
import type { AudioService, Level, LoopId, SfxId, System } from '../core/types';
import { type AnyLoop, LOOPS } from './loops';
import { createMix, type Mix } from './mix';
import { renderSfx, SFX } from './sfx';
import { doppler, hear } from './space';
import type { Rendered } from './worker';

const MAX_VOICES = 36, RATE = 44100;
/** Sounds finished by the worker, which starts with the page so they are ready before the title is. */
const rendered = new Map<string, Float32Array[]>();
let rendering = false;
if (typeof Worker !== 'undefined') {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  rendering = true;
  w.onmessage = ({ data: m }: MessageEvent<Rendered>) => { rendered.set(`${m.kind}:${m.id}`, m.takes); };
  w.onerror = () => { rendering = false; };
  w.postMessage(RATE);
}
interface LoopVoice {
  id: AnyLoop; src: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; lp: BiquadFilterNode;
  volume: number; rate: number; x?: number; z?: number;
  dist: number; bend: number; detour: number; checkIn: number; idle: number;
}
interface Voice { src: AudioBufferSourceNode; until: number; loud: number }
export interface AudioDebug { peak(): number; voices(): number; loops(): string[]; tension(): number }

export function createAudio(ctx: GameContext): AudioService & System & { debug: AudioDebug } {
  const { state, world, bus } = ctx;
  let ac: AudioContext | null = null, mix: Mix | null = null, master = state.settings.volume;
  const takes = new Map<SfxId, AudioBuffer[]>(), loopBuf = new Map<AnyLoop, AudioBuffer>(), last = new Map<SfxId, number>(), lastAt = new Map<SfxId, number>();
  const loops = new Map<string, LoopVoice>(), voices: Voice[] = [], queue: (() => void)[] = [];
  /** Loops another subsystem drives itself; the built-in version steps aside for those. */
  const driven = new Set<LoopId>();
  const ear = { x: 0, z: 0, az: 0 };
  let tension = 0, danger = 0, scan = 0, tvKey: { x: number; z: number } | null = null, tvVol = 0, fridge: { x: number; z: number } | null = null, indoor = 0, hidden = false;

  const toBuffer = (d: Float32Array) => { const b = ac!.createBuffer(1, d.length, RATE); b.getChannelData(0).set(d); return b; };
  const take = (id: SfxId) => {
    let list = takes.get(id);
    if (!list) { list = (rendered.get(`sfx:${id}`) ?? Array.from({ length: SFX[id].takes ?? 1 }, (_, i) => renderSfx(id, i, RATE))).map(toBuffer); rendered.delete(`sfx:${id}`); takes.set(id, list); }
    // Never the same take twice in a row.
    let k = Math.floor(Math.random() * list.length);
    if (list.length > 1 && k === last.get(id)) k = (k + 1) % list.length;
    last.set(id, k);
    return list[k];
  };
  const loopBuffer = (id: AnyLoop) => { let b = loopBuf.get(id); if (!b) { b = toBuffer(rendered.get(`loop:${id}`)?.[0] ?? LOOPS[id].make(RATE)); rendered.delete(`loop:${id}`); loopBuf.set(id, b); } return b; };

  const unlock = () => {
    if (!ac) {
      const AC = window.AudioContext;
      if (!AC) return;
      ac = new AC({ latencyHint: 'interactive' });
      mix = createMix(ac);
      mix.master.gain.value = master;
      // Without a worker, render ahead a little per frame so the first door or dog does not hitch.
      for (const id of Object.keys(SFX) as SfxId[]) queue.push(() => { if (!takes.has(id)) take(id); });
      for (const id of Object.keys(LOOPS) as AnyLoop[]) queue.push(() => { loopBuffer(id); });
    }
    if (ac.state === 'suspended') void ac.resume();
  };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) void ac.suspend(); else void ac.resume(); });

  /** Extra distance sound travels past walls between the player and a source. */
  const detour = (x: number, z: number, level: Level) => {
    if (state.mode !== 'playing') return 0;
    const p = state.player;
    if (Math.hypot(p.x - x, p.z - z) > 60 || (!world.roomAt(p.x, p.z, p.level) && !world.roomAt(x, z, level))) return 0;
    return Math.max(0, world.soundDistance(p, { x, z, level }) - Math.hypot(p.x - x, p.z - z));
  };

  const play: AudioService['play'] = (id, o = {}) => {
    if (!ac || !mix || ac.state !== 'running') return;
    const def = SFX[id], now = ac.currentTime;
    if (now - (lastAt.get(id) ?? -1) < 0.012) return;
    lastAt.set(id, now);
    let g = def.gain * (o.volume ?? 1), pan = 0, cutoff = 20000;
    const placed = !def.ui && o.x !== undefined && o.z !== undefined;
    if (placed) {
      const level = o.level ?? state.player.level, h = hear(o.x! - ear.x, o.z! - ear.z, Math.abs(level - state.player.level), ear.az, def.reach ?? 6, detour(o.x!, o.z!, level));
      g *= h.gain; pan = h.pan; cutoff = h.cutoff;
    }
    if (g < 0.004) return;
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i].until < now) voices.splice(i, 1);
    if (voices.length >= MAX_VOICES) {
      let q = 0;
      for (let i = 1; i < voices.length; i++) if (voices[i].loud < voices[q].loud) q = i;
      if (voices[q].loud > g) return;
      voices[q].src.stop(); voices.splice(q, 1);
    }
    const src = ac.createBufferSource(), gain = ac.createGain(), buffer = take(id), rate = o.rate ?? 1;
    src.buffer = buffer; src.playbackRate.value = rate; gain.gain.value = g;
    src.connect(gain);
    let tail: AudioNode = gain;
    if (cutoff < 17000) { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; lp.Q.value = 0.4; tail.connect(lp); tail = lp; }
    if (pan) { const p = ac.createStereoPanner(); p.pan.value = pan; tail.connect(p); tail = p; }
    tail.connect(def.ui ? mix.bus.ui : mix.bus.sfx);
    if (!def.ui) tail.connect(mix.room);
    src.start();
    voices.push({ src, until: now + buffer.duration / rate, loud: g });
  };

  const setLoop = (id: AnyLoop, volume: number, o: { key?: string; x?: number; z?: number; rate?: number } = {}) => {
    if (!ac || !mix) return;
    const key = `${id}:${o.key ?? ''}`;
    let v = loops.get(key);
    if (!v) {
      if (volume <= 0.001) return;
      const def = LOOPS[id], src = ac.createBufferSource(), gain = ac.createGain(), pan = ac.createStereoPanner(), lp = ac.createBiquadFilter();
      src.buffer = loopBuffer(id); src.loop = true; gain.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 20000; lp.Q.value = 0.3;
      src.connect(lp).connect(gain).connect(pan).connect(mix.bus[def.bus]);
      if (def.bus === 'sfx') pan.connect(mix.room);
      src.start(0, id === 'heartbeat' || id === 'siren' ? 0 : Math.random() * src.buffer.duration);
      v = { id, src, gain, pan, lp, volume: 0, rate: 1, dist: NaN, bend: 1, detour: 0, checkIn: 0, idle: 0 };
      loops.set(key, v);
    }
    v.volume = volume; v.rate = o.rate ?? 1; v.x = o.x; v.z = o.z;
  };

  const updateLoops = (dt: number) => {
    const t = ac!.currentTime;
    for (const [key, v] of loops) {
      const def = LOOPS[v.id];
      let g = def.gain * v.volume, pan = 0, cutoff = 20000;
      if (v.x !== undefined && v.z !== undefined && v.volume > 0) {
        const dx = v.x - ear.x, dz = v.z - ear.z, d = Math.hypot(dx, dz);
        if ((v.checkIn -= dt) <= 0) { v.checkIn = 0.3 + Math.random() * 0.1; v.detour = detour(v.x, v.z, state.player.level); }
        if (def.doppler) { const speed = Number.isNaN(v.dist) || dt <= 0 ? 0 : (d - v.dist) / dt; v.bend += (doppler(speed) - v.bend) * Math.min(1, dt * 6); v.dist = d; }
        const h = hear(dx, dz, 0, ear.az, def.reach ?? 8, v.detour);
        g *= h.gain; pan = h.pan; cutoff = h.cutoff;
      }
      v.gain.gain.setTargetAtTime(g, t, 0.12); v.pan.pan.setTargetAtTime(pan, t, 0.06); v.lp.frequency.setTargetAtTime(cutoff, t, 0.1);
      v.src.playbackRate.setTargetAtTime(v.rate * v.bend, t, 0.05);
      v.idle = v.volume <= 0.001 ? v.idle + dt : 0;
      if (v.idle > 1.2) { v.src.stop(); v.pan.disconnect(); loops.delete(key); }
    }
  };

  /** Four times a second: how close trouble is, and what household machines are near. */
  const survey = () => {
    const p = state.player, pol = state.police.phase;
    danger = pol === 'searching' || pol === 'responding' ? 1 : pol === 'countdown' ? 0.75 : pol === 'leaving' ? 0.3 : 0;
    let room = 0;
    for (const n of ctx.ai.npcs) {
      const d = Math.hypot(n.x - p.x, n.z - p.z), near = Math.max(0, 1 - d / 38);
      const w = n.state === 'alert' ? 0.95 : n.state === 'search' ? 0.7 : n.state === 'suspicious' ? 0.6 : 0;
      room = Math.max(room, w * (0.35 + 0.65 * near));
      if (n.kind !== 'resident' && n.state !== 'away' && n.level === p.level && d < 9) room = Math.max(room, 0.35);
    }
    for (const id in state.houses) { const h = state.houses[id as keyof typeof state.houses]; if (h.entryDelay !== null) room = Math.max(room, 0.7); }
    if (p.visibility > 0.55 && world.lotAt(p.x, p.z)) room = Math.max(room, p.visibility * 0.6);
    danger = Math.max(danger, room);

    const here = world.houseAt(p.x, p.z, p.level);
    indoor = here ? 1 : 0; hidden = p.hiddenIn !== null;
    const lot = world.lotAt(p.x, p.z);
    fridge = null; tvKey = null; tvVol = 0;
    if (!lot) return;
    const f = lot.furniture.find((q) => q.type === 'fridge');
    if (f && here && f.level === p.level) fridge = f;
    const watcher = ctx.ai.npcs.find((n) => n.houseId === lot.id && n.state === 'routine' && /tv|watch|cinema|theat|stream/i.test(n.activity));
    if (watcher) { const room = world.roomAt(watcher.x, watcher.z, watcher.level), set = lot.furniture.find((q) => (q.type === 'tv_stand' || q.type === 'projector_screen') && q.roomId === room?.id) ?? null; if (set) { tvKey = set; tvVol = set.level === p.level ? 1 : 0.35; } }
  };

  const ambience = (dt: number) => {
    const playing = state.mode === 'playing', day = daylight(state.time), h = hourOf(state.time), p = state.player;
    if (playing && !state.paused) { if ((scan -= dt) <= 0) { scan = 0.25; survey(); } }
    else if (!playing) { danger = 0; indoor = 0; tvVol = 0; fridge = null; }
    tension += (danger - tension) * (1 - Math.exp(-dt * (danger > tension ? 1.8 : 0.35)));
    const open = (playing ? 1 - indoor * 0.72 : state.mode === 'title' ? 0.7 : 0.14) * (state.paused ? 0.6 : 1);
    const night = Math.max(0, 1 - day * 1.6), dawn = h > 4.6 && h < 11 ? Math.min(1, (h - 4.6) / 1.2) * Math.min(1, (11 - h) / 3) : h >= 11 && h < 19 ? 0.28 : 0;
    setLoop('crickets', night * open * (1 - tension * 0.5), { key: 'ambient' });
    setLoop('birds', dawn * open, { key: 'ambient' });
    setLoop('wind', open * (0.45 + 0.2 * day), { key: 'ambient' });
    setLoop('hideout', state.mode === 'hideout' || state.mode === 'title' ? 1 : 0);
    const music = playing && !state.paused ? 1 : 0;
    setLoop('tension_low', music * Math.min(1, tension * 1.5) * (tension > 0.05 ? 1 : 0));
    setLoop('tension_high', music * Math.max(0, tension - 0.6) * 2.5, { rate: 0.94 + tension * 0.1 });
    if (!driven.has('heartbeat')) setLoop('heartbeat', music * (hidden ? Math.min(1, tension * 1.3) : Math.max(0, p.visibility - 0.6) * tension * 1.6), { rate: 1 + tension * 0.55 });
    if (!driven.has('fridge')) setLoop('fridge', playing && fridge ? 1 : 0, fridge ?? {});
    if (!driven.has('tv')) setLoop('tv', playing ? tvVol : 0, tvKey ?? {});
    // Vehicles, alarms and sirens sound even if nobody drives their loops explicitly.
    if (!driven.has('engine')) { const v = p.vehicle ? state.vehicles[p.vehicle] : null; setLoop('engine', playing && v ? 0.7 + Math.min(0.3, Math.abs(v.speed) / 30) : 0, v ? { x: v.x, z: v.z, rate: (v.kind === 'sports' ? 1.35 : 0.9) + Math.abs(v.speed) * 0.075 } : {}); }
    if (!driven.has('alarm')) for (const house of ctx.houses) setLoop('alarm', playing && !state.paused && state.houses[house.id].alarmTripped && state.police.phase !== 'none' && state.police.phase !== 'leaving' ? 1 : 0, { key: house.id, ...house.center });
    if (!driven.has('siren')) for (let i = 0; i < 3; i++) { const c = playing ? ctx.ai.policeCars[i] : undefined; setLoop('siren', c && !state.paused && state.police.phase === 'responding' ? 0.9 : c && state.police.phase === 'searching' && !state.paused ? 0.12 : 0, { key: String(i), rate: 1 + i * 0.035, ...(c ? { x: c.x, z: c.z } : {}) }); }
  };

  bus.on('modeChanged', ({ mode }) => { if (mode !== 'playing') { tension = 0; for (const v of loops.values()) if (LOOPS[v.id].bus === 'sfx') v.volume = 0; } if (mode === 'busted') play('busted'); });

  const samples = new Float32Array(2048);
  return {
    unlock, play,
    loop(id, volume, o) { driven.add(id); setLoop(id, state.mode === 'playing' && !state.paused ? volume : 0, o); },
    setMaster(v) { master = Math.min(1, Math.max(0, v)); if (ac && mix) mix.master.gain.setTargetAtTime(master, ac.currentTime, 0.03); },
    update(dt) {
      if (!ac || !mix) return;
      const c = state.mode === 'playing' ? ctx.view.pick(innerWidth / 2, innerHeight / 2) : null, p = state.player;
      const ok = c && Number.isFinite(c.x) && Math.hypot(c.x - p.x, c.z - p.z) < 60;
      ear.x = ok ? c.x : p.x; ear.z = ok ? c.z : p.z; ear.az = ctx.view.azimuth;
      if (state.paused) for (const [key, v] of loops) if (driven.has(v.id as LoopId) && !key.endsWith('ambient')) v.volume = 0;
      ambience(dt);
      updateLoops(dt);
      mix.roomWet.gain.setTargetAtTime(indoor ? 0.75 : 0.1, ac.currentTime, 0.3);
      const t0 = performance.now();
      while (!rendering && queue.length && performance.now() - t0 < 2) queue.shift()!();
    },
    debug: { peak() { if (!mix) return 0; mix.tap.getFloatTimeDomainData(samples); let m = 0; for (const s of samples) m = Math.max(m, Math.abs(s)); return m; }, voices: () => voices.length, loops: () => [...loops].filter(([, v]) => v.volume > 0.01).map(([k]) => k), tension: () => tension },
  };
}
