import * as THREE from 'three';
import type { GameContext } from '../core/context';
import { makeNoise } from '../core/noise';
import type { CctvView, ToolId } from '../core/types';
import { JAM } from './rules';

const RING_FRAG = `uniform float uT; uniform float uFill; uniform float uKind; uniform vec3 uColor; varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.x, p.y) / 6.28318 + 0.5, al = 0.0; vec3 c = uColor;
  if (uKind < 0.5) { // interaction dot with hold progress
    al = smoothstep(0.24, 0.15, r) * 0.95 + smoothstep(0.07, 0.0, abs(r - 0.62)) * (uFill > 0.0 ? 0.28 : 0.6);
    if (uFill > 0.0 && 1.0 - a < uFill) al = max(al, smoothstep(0.15, 0.08, abs(r - 0.62)));
  } else if (uKind < 1.5) { // jam: static inside a countdown ring
    float n = hash(floor(vUv * 46.0) + floor(uT * 24.0)); al = step(r, 0.66) * n * 0.62; c = mix(uColor, vec3(1.0), n * 0.6);
    if (1.0 - a < uFill) al = max(al, smoothstep(0.09, 0.04, abs(r - 0.82))); al = max(al, smoothstep(0.03, 0.0, abs(r - 0.82)) * 0.35);
  } else { // aim brackets
    float s = max(abs(p.x), abs(p.y)), pul = 0.78 + sin(uT * 6.0) * 0.05; float near = min(abs(p.x), abs(p.y));
    al = smoothstep(0.07, 0.03, abs(s - pul)) * step(0.42, near) + smoothstep(0.07, 0.03, abs(r - 0.12));
    if (uFill > 0.0 && 1.0 - a < uFill) al = max(al, smoothstep(0.05, 0.02, abs(r - 0.55)) * 0.8);
  }
  if (al < 0.01) discard; gl_FragColor = vec4(c, al);
}`;
/** Camera-facing glyph drawn over the scene. */
export class Glyph {
  readonly mesh: THREE.Mesh; private readonly u: Record<string, THREE.IUniform>;
  constructor(scene: THREE.Scene, kind: 0 | 1 | 2, color: number) {
    this.u = { uT: { value: 0 }, uFill: { value: 0 }, uKind: { value: kind }, uColor: { value: new THREE.Color(color) } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: this.u, fragmentShader: RING_FRAG, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }' });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); this.mesh.visible = false; this.mesh.renderOrder = 20; scene.add(this.mesh);
  }
  show(camera: THREE.OrthographicCamera, x: number, y: number, z: number, px: number, t: number, fill: number, color?: number) {
    const world = ((camera.top - camera.bottom) / camera.zoom / innerHeight) * px;
    this.mesh.visible = true; this.mesh.position.set(x, y, z); this.mesh.quaternion.copy(camera.quaternion); this.mesh.scale.setScalar(world); this.u.uT.value = t; this.u.uFill.value = fill; if (color !== undefined) (this.u.uColor.value as THREE.Color).setHex(color);
  }
  hide() { this.mesh.visible = false; }
}

export interface Tools {
  select(slot: number): void;
  /** Use the active tool; returns true when it handled the press itself (rather than leaving it to the interaction system). */
  use(): boolean;
  stopScope(): void;
  update(dt: number): void;
  reset(): void;
}
const SCOPE_RANGE = 36;

export function createTools(ctx: GameContext, active: () => ToolId | null): Tools {
  const { state, input, audio } = ctx, look = { x: 0, z: 0 }, aim = { x: 0, z: 0 };
  let scopeEl: HTMLElement | null = null, readout: HTMLElement | null = null, cool = 0, t = 0, target: CctvView | null = null, zeroed = true;
  const jamTotal = new Map<string, number>(), aimGlyph = new Glyph(ctx.scene, 2, 0xa9dcf0), rings: Glyph[] = [];
  const warn = (s: string) => { ctx.ui.toast(s, 'warn'); audio.play('deny'); };

  const startScope = () => {
    const p = state.player; p.scoping = true; p.busy = true; p.speed = 0; aim.x = Math.sin(p.yaw) * 9; aim.z = Math.cos(p.yaw) * 9; audio.play('ui_open', { volume: 0.5 });
    scopeEl = document.createElement('div'); scopeEl.className = 'hm-scope';
    scopeEl.innerHTML = `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><filter id="hm-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="16"/></filter><mask id="hm-lens"><rect x="-800" y="-450" width="3200" height="1800" fill="#fff"/><g fill="#000" filter="url(#hm-soft)"><circle cx="585" cy="450" r="395"/><circle cx="1015" cy="450" r="395"/></g></mask></defs><rect x="-800" y="-450" width="3200" height="1800" fill="#020407" opacity=".93" mask="url(#hm-lens)"/><g stroke="rgba(233,238,242,.6)" fill="none" stroke-width="1.4"><path d="M740 450h42M818 450h42M800 390v42M800 468v42"/><path d="M640 450h70M890 450h70" opacity=".5"/><path d="M660 443v14M680 446v8M700 443v14M900 443v14M920 446v8M940 443v14" opacity=".6"/></g></svg><p class="glass"></p>`;
    readout = scopeEl.querySelector('p'); ctx.ui.overlay.append(scopeEl);
  };
  const stopScope = () => { const p = state.player; if (!p.scoping) return; p.scoping = false; p.busy = false; scopeEl?.remove(); scopeEl = readout = null; };

  const findCamera = (): CctvView | null => {
    const p = state.player; let best: CctvView | null = null, bs = 170;
    for (const c of ctx.ai.cctv) {
      if (Math.abs(c.def.level - p.level) > 1 || c.jammedFor > 0.5 || !c.active) continue;
      const d = Math.hypot(c.def.x - p.x, c.def.z - p.z); if (d > JAM.range) continue;
      const s = ctx.view.project(c.def.x, c.def.y, c.def.z), off = Math.hypot(s.x - input.mouse.x, s.y - input.mouse.y); if (off < bs) { bs = off; best = c; }
    }
    return best;
  };

  return {
    select(slot) {
      if (slot < 0 || slot > 5) return;
      const same = state.activeSlot === slot; stopScope(); state.activeSlot = slot; audio.play('ui_click', { volume: 0.4 });
      if (!state.hotbar[slot]) return;
      // Pressing the number of the tool already in hand uses it.
      if (same) this.use();
    },
    use() {
      const p = state.player, tool = active();
      if (p.scoping) { stopScope(); return true; }
      if (state.carry) { warn('Hands full: press G to put it down'); return true; }
      if (p.hiddenIn && tool !== 'binoculars' && tool !== 'nightvision') return true;
      switch (tool) {
        case 'binoculars': startScope(); return true;
        case 'flashlight': p.flashlight = !p.flashlight; audio.play('flashlight'); return true;
        case 'nightvision': p.nightvision = !p.nightvision; audio.play('nightvision'); return true;
        case 'jammer': {
          if (cool > 0) { warn(`Jammer recharging: ${Math.ceil(cool)} s`); return true; }
          target = findCamera(); if (!target) { warn(`No live camera within ${JAM.range} m of the pointer`); return true; }
          const id = target.def.id; ctx.ai.jamCamera(id, JAM.seconds); jamTotal.set(id, JAM.seconds); cool = JAM.cooldown; p.yaw = Math.atan2(target.def.x - p.x, target.def.z - p.z); audio.play('jammer', { x: target.def.x, z: target.def.z }); makeNoise(ctx, 'breaker', p.x, p.z, p.level, 1.2); target = null; return true;
        }
        default: return false;
      }
    },
    stopScope,
    update(dt) {
      t += dt; cool = Math.max(0, cool - dt); const p = state.player;
      if (p.scoping) {
        if (scopeEl && !scopeEl.isConnected) ctx.ui.overlay.append(scopeEl);
        // Screen axes to ground axes, as player movement does.
        const az = ctx.view.azimuth, kx = +input.down('right') - +input.down('left'), ky = +input.down('down') - +input.down('up');
        const ex = Math.abs(input.mouse.x / innerWidth - 0.5) > 0.42 ? Math.sign(input.mouse.x / innerWidth - 0.5) : 0, ey = Math.abs(input.mouse.y / innerHeight - 0.5) > 0.42 ? Math.sign(input.mouse.y / innerHeight - 0.5) : 0;
        const mx = Math.max(-1, Math.min(1, kx + ex)) * dt * 17 + input.mouse.dx * 0.018, my = (Math.max(-1, Math.min(1, ky + ey)) * dt * 17 + input.mouse.dy * 0.018) * 1.3;
        aim.x += mx * Math.cos(az) + my * Math.sin(az); aim.z += -mx * Math.sin(az) + my * Math.cos(az);
        const d = Math.hypot(aim.x, aim.z); if (d > SCOPE_RANGE) { aim.x *= SCOPE_RANGE / d; aim.z *= SCOPE_RANGE / d; }
        const k = 1 - Math.exp(-dt * 9); look.x += (aim.x - look.x) * k; look.z += (aim.z - look.z) * k; zeroed = false; ctx.view.setLookAhead(look); p.yaw = Math.atan2(look.x, look.z);
        if (readout) { const h = ctx.world.lotAt(p.x + look.x, p.z + look.z), s = `${Math.round(d)} m  ${h ? `${h.number} ${h.name}` : 'Greenview Terrace'}`; if (readout.dataset.s !== s) { readout.dataset.s = s; readout.innerHTML = `${s} &nbsp; <kbd>WASD</kbd> or mouse to look, <kbd>Space</kbd> to lower`; } }
        if (input.rawPressed('escape') || input.pressed('interact') || p.vehicle) stopScope();
      } else if (!zeroed) { const k = Math.exp(-dt * 7); look.x *= k; look.z *= k; if (Math.hypot(look.x, look.z) < 0.05) { zeroed = true; look.x = look.z = 0; ctx.view.setLookAhead(null); } else ctx.view.setLookAhead(look); }
      // Jammer aim and countdown rings.
      const cam = ctx.view.camera; target = active() === 'jammer' && !p.vehicle && !p.busy ? findCamera() : null;
      if (target) aimGlyph.show(cam, target.def.x, target.def.y, target.def.z, 58, t, cool > 0 ? 1 - cool / JAM.cooldown : 0, cool > 0 ? 0x9fb0bd : 0xa9dcf0); else aimGlyph.hide();
      let n = 0; for (const c of ctx.ai.cctv) if (c.jammedFor > 0) { const g = rings[n] ?? (rings[n] = new Glyph(ctx.scene, 1, 0xa9dcf0)); n++; g.show(cam, c.def.x, c.def.y, c.def.z, 60, t, c.jammedFor / Math.max(c.jammedFor, jamTotal.get(c.def.id) ?? JAM.seconds)); } for (; n < rings.length; n++) rings[n].hide();
    },
    reset() { stopScope(); cool = 0; jamTotal.clear(); look.x = look.z = 0; zeroed = true; ctx.view.setLookAhead(null); aimGlyph.hide(); for (const r of rings) r.hide(); },
  };
}
