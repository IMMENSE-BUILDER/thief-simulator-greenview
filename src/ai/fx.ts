import * as THREE from 'three';
import type { HouseId, Level, NoiseEvent } from '../core/types';
import { FONT, paint } from './canvas';
import type { Npc } from './npc';
import { sightReach } from './perception';
import { dist, type Sim } from './sim';

const CONES = 8, RAYS = 30, RINGS = 22, ARC = 48;
const COLOR = { routine: new THREE.Color(1, 0.83, 0.42), suspicious: new THREE.Color(1, 0.62, 0.1), search: new THREE.Color(1, 0.38, 0.06), alert: new THREE.Color(1, 0.1, 0.07), away: new THREE.Color(1, 1, 1), stunned: new THREE.Color(0.4, 0.7, 1) };

interface Cone { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; key: string; owner: Npc | null; fade: number }
interface Ring { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; t: number; life: number; radius: number; origin: NoiseEvent; stop: Float32Array; next: number; clip: boolean }

/** Vision cones on the floor, expanding sound rings and the badges over people's heads. */
export class Effects {
  private readonly cones: Cone[] = [];
  private readonly rings: Ring[] = [];
  private readonly badges = new Map<Npc, THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>();
  private readonly atlas: THREE.Texture;
  private readonly badgePlane = new THREE.PlaneGeometry(0.62, 0.62);
  private readonly torches: THREE.SpotLight[] = [];
  private readonly hazes: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  private reach = 1;
  private readonly a = new THREE.Vector3(); private readonly b = new THREE.Vector3();

  constructor(private sim: Sim) {
    const { view, scene, bus } = sim.ctx;
    const coneIdx: number[] = []; for (let i = 0; i < RAYS; i++) coneIdx.push(0, i + 1, i + 2);
    for (let k = 0; k < CONES; k++) {
      const g = new THREE.BufferGeometry(), fan = new Float32Array((RAYS + 2) * 2); fan[1] = 0.5; for (let i = 0; i <= RAYS; i++) { fan[(i + 1) * 2] = 1; fan[(i + 1) * 2 + 1] = i / RAYS; }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RAYS + 2) * 3), 3)); g.setAttribute('aFan', new THREE.BufferAttribute(fan, 2)); g.setIndex(coneIdx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 24);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { uColor: { value: new THREE.Color() }, uMax: { value: 1 }, uAlpha: { value: 0 }, uTime: { value: 0 } },
        vertexShader: 'attribute vec2 aFan; varying vec2 vFan; varying vec2 vP; void main() { vFan = aFan; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 uColor; uniform float uMax, uAlpha, uTime; varying vec2 vFan, vP;
void main() { float r = length(vP) / uMax, side = abs(vFan.y / max(vFan.x, 1e-3)), rim = smoothstep(0.975, 1.0, vFan.x);
  float a = mix(0.17, 0.035, smoothstep(0.0, 1.0, r)) * smoothstep(0.0, 0.05, r) * (1.0 - smoothstep(0.86, 1.0, side)) + rim * 0.16 + 0.02 * smoothstep(0.9, 1.0, sin(r * 20.0 - uTime * 3.0));
  gl_FragColor = vec4(uColor, a * uAlpha);
  #include <colorspace_fragment>
}` }));
      m.renderOrder = 3; m.visible = false; view.add(m, 0, null); this.cones.push({ mesh: m, key: '', owner: null, fade: 0 });
    }
    const ringIdx: number[] = []; for (let i = 0; i < ARC; i++) for (let j = 0; j < 3; j++) { const n = (i + 1) % ARC, p = i * 4 + j, q = n * 4 + j; ringIdx.push(p, q, q + 1, p, q + 1, p + 1); }
    for (let k = 0; k < RINGS; k++) {
      const g = new THREE.BufferGeometry(), v = new Float32Array(ARC * 4); for (let i = 0; i < ARC * 4; i++) v[i] = i % 4;
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC * 12), 3)); g.setAttribute('aLane', new THREE.BufferAttribute(v, 1)); g.setAttribute('aLoud', new THREE.BufferAttribute(new Float32Array(ARC * 4).fill(1), 1)); g.setIndex(ringIdx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        // Plain blending with a colour below the bloom threshold: overlapping rings can never add up to a glow.
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 } },
        vertexShader: 'attribute float aLane, aLoud; varying float vLane, vLoud; void main() { vLane = aLane; vLoud = aLoud; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        // lane 0-1 faint trail on the floor, 1-2 the line itself, 2-3 its soft outer edge
        fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying float vLane, vLoud;
void main() { float a = vLane < 1.0 ? vLane * vLane * 0.1 : vLane < 2.0 ? 1.0 : clamp(3.0 - vLane, 0.0, 1.0); gl_FragColor = vec4(uColor, a * uAlpha * vLoud); }` }));
      m.renderOrder = 6; m.visible = false; view.add(m, 0, null);
      this.rings.push({ mesh: m, t: 1, life: 1, radius: 1, origin: null as never, stop: new Float32Array(ARC), next: 0, clip: false });
    }
    this.atlas = paint(1280, 128, (g) => {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round';
      g.font = `700 92px ${FONT}`; g.fillText('?', 64, 68); g.fillText('!', 320, 68); g.font = `700 44px ${FONT}`; g.fillText('z', 555, 82); g.font = `700 58px ${FONT}`; g.fillText('Z', 588, 56);
      g.lineWidth = 11; g.beginPath(); g.arc(184, 56, 22, 0, 7); g.moveTo(201, 73); g.lineTo(222, 94); g.stroke();
      g.save(); g.translate(448, 64); g.rotate(-0.6); g.lineWidth = 13; g.beginPath(); g.arc(0, 26, 40, Math.PI * 1.22, Math.PI * 1.78); g.stroke(); g.beginPath(); g.roundRect(-42, -7, 22, 26, 6); g.roundRect(20, -7, 22, 26, 6); g.fill(); g.restore();
      const icon = (i: number, draw: () => void) => { g.save(); g.translate(64 + i * 128, 64); g.lineWidth = 11; g.beginPath(); draw(); g.restore(); };
      icon(5, () => { g.lineWidth = 14; g.moveTo(-28, 2); g.lineTo(-8, 24); g.lineTo(30, -22); g.stroke(); });
      icon(6, () => { g.roundRect(-20, -14, 40, 50, 7); g.fill(); g.moveTo(-12, -14); g.lineTo(-12, -40); g.stroke(); g.globalCompositeOperation = 'destination-out'; g.fillRect(-11, -5, 22, 11); });
      icon(7, () => { g.arc(0, -8, 25, Math.PI, Math.PI * 2.1); g.quadraticCurveTo(22, 12, 8, 20); g.quadraticCurveTo(6, 40, -12, 36); g.stroke(); g.beginPath(); g.lineWidth = 8; g.arc(0, -8, 10, Math.PI, Math.PI * 2.4); g.stroke(); });
      icon(8, () => { g.moveTo(-38, 0); g.quadraticCurveTo(0, -38, 38, 0); g.quadraticCurveTo(0, 38, -38, 0); g.stroke(); g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); });
      icon(9, () => { g.roundRect(-36, -32, 72, 48, 14); g.moveTo(-14, 14); g.lineTo(-20, 36); g.lineTo(6, 14); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); for (const x of [-18, 0, 18]) { g.moveTo(x + 5, -8); g.arc(x, -8, 5.5, 0, 7); } g.fill(); });
    });
    this.atlas.colorSpace = THREE.NoColorSpace;
    // Two real torch beams follow whoever carries a light closest to the player; the rest show only their haze.
    for (let i = 0; i < 2; i++) { const l = new THREE.SpotLight(0xffeccb, 0, 15, 0.36, 0.55, 1.3); scene.add(l, l.target); this.torches.push(l); }
    const haze = new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(haze, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying float vZ; varying vec3 vN, vV; void main() { vZ = position.z; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = vec3(0.0, 0.0, 1.0); gl_Position = projectionMatrix * p; }',
        fragmentShader: 'varying float vZ; varying vec3 vN, vV; void main() { float f = pow(abs(dot(normalize(vN), vV)), 1.6); gl_FragColor = vec4(vec3(1.0, 0.92, 0.74) * f * pow(max(0.0, 1.0 - vZ), 1.7) * 0.34, 1.0); }' }));
      m.renderOrder = 7; m.visible = false; view.add(m, 0, null); this.hazes.push(m);
    }
    bus.on('noise', (e) => this.ring(e));
  }

  private ring(e: NoiseEvent) {
    const p = this.sim.player, floor = e.level === p.level;
    if (e.kind === 'engine' || e.radius < 0.8 || !floor || Math.hypot(e.x - p.x, e.z - p.z) > 45) return;
    let r = this.rings[0];
    for (const q of this.rings) { if (q.t >= 1) { r = q; break; } if (q.t > r.t) r = q; }
    r.t = 0; r.radius = e.radius; r.life = 0.55 + Math.min(1.1, e.radius * 0.055); r.origin = { ...e }; r.next = 0; r.clip = e.radius > 2.5; r.stop.fill(r.clip ? Infinity : e.radius);
    const c = r.mesh.material.uniforms.uColor.value as THREE.Color, loud = Math.min(1, e.radius / 14);
    if (!e.byPlayer) c.setRGB(0.6, 0.12, 0.07); else c.setRGB(0.3 + 0.3 * loud, 0.5 - 0.19 * loud, 0.58 - 0.49 * loud);
    const h = this.sim.ctx.world.houseAt(e.x, e.z, e.level); this.sim.ctx.view.setLevel(r.mesh, e.level, h?.id ?? null);
    r.mesh.position.set(e.x, this.sim.ctx.world.groundY(e.x, e.z, e.level) + 0.06, e.z);
  }
  private drawRing(r: Ring, dt: number) {
    r.t += dt / r.life;
    if (r.t >= 1) { r.mesh.visible = false; return; }
    const e = 1 - (1 - r.t) ** 2, front = r.radius * e, g = r.mesh.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute, loud = g.getAttribute('aLoud') as THREE.BufferAttribute, a = pos.array as Float32Array, l = loud.array as Float32Array, w = 0.022 + front * 0.004, tail = Math.min(front, 0.2 + front * 0.1);
    // Where walls soak the sound up, that part of the front stops: test eight directions at a time.
    if (r.clip) for (let k = 0; k < 8; k++) { const i = (r.next = (r.next + 7) % ARC); if (r.stop[i] < front || front < 0.8) continue; const an = (i / ARC) * Math.PI * 2; if (this.sim.ctx.world.soundDistance(r.origin, { x: r.origin.x + Math.sin(an) * front, z: r.origin.z + Math.cos(an) * front, level: r.origin.level }) > r.radius) r.stop[i] = front; }
    for (let i = 0; i < ARC; i++) {
      const an = (i / ARC) * Math.PI * 2, s = Math.sin(an), c = Math.cos(an), f = Math.min(front, Math.max(r.stop[i], front - 0.7)), fade = r.stop[i] < front ? Math.max(0, 1 - (front - r.stop[i]) / 0.7) : 1, o = i * 12;
      const inner = Math.max(0, f - tail), mid = Math.max(0, f - w);
      a[o] = s * inner; a[o + 1] = 0; a[o + 2] = c * inner; a[o + 3] = s * mid; a[o + 4] = 0.01; a[o + 5] = c * mid; a[o + 6] = s * f; a[o + 7] = 0.02; a[o + 8] = c * f; a[o + 9] = s * (f + w); a[o + 10] = 0.02; a[o + 11] = c * (f + w);
      l[i * 4] = l[i * 4 + 1] = l[i * 4 + 2] = l[i * 4 + 3] = fade;
    }
    pos.needsUpdate = loud.needsUpdate = true; r.mesh.visible = true;
    r.mesh.material.uniforms.uAlpha.value = (1 - r.t) * Math.max(0, Math.min(1, (front - 0.45) / 0.5)) * (0.24 + Math.min(0.4, r.radius * 0.03));
  }

  /** Build the badges at load instead of when somebody first notices something. */
  prepare(npcs: readonly Npc[]) { for (const n of npcs) this.badge(n); }
  private badge(n: Npc) {
    let m = this.badges.get(n);
    if (!m) {
      m = new THREE.Mesh(this.badgePlane, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uMap: { value: this.atlas }, uIcon: { value: 0 }, uFill: { value: 0 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uPop: { value: 1 } },
        vertexShader: 'uniform float uPop; varying vec2 vUv; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy * uPop; gl_Position = projectionMatrix * p; }',
        fragmentShader: `uniform sampler2D uMap; uniform float uIcon, uFill, uAlpha; uniform vec3 uColor; varying vec2 vUv;
void main() { vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(-p.x, -p.y) / 6.2831853 + 0.5, w = fwidth(r) * 1.2;
  float disc = 1.0 - smoothstep(0.76 - w, 0.76, r), ring = smoothstep(0.8 - w, 0.8, r) * (1.0 - smoothstep(0.97 - w, 0.97, r)), on = step(a, uFill);
  float icon = uIcon < 0.0 ? 0.0 : texture2D(uMap, vec2((uIcon + clamp(p.x * 0.72 + 0.5, 0.0, 1.0)) / 10.0, clamp(p.y * 0.72 + 0.5, 0.0, 1.0))).a * disc;
  vec3 c = mix(vec3(0.035, 0.05, 0.07), uColor, max(icon, ring * max(on, 0.0)));
  gl_FragColor = vec4(c, uAlpha * max(max(disc * 0.8, ring * mix(0.45, 1.0, on)), icon));
  #include <colorspace_fragment>
}` }));
      m.renderOrder = 30; m.visible = false; n.rig.group.add(m); this.badges.set(n, m);
    }
    return m;
  }
  private drawBadge(n: Npc, dt: number) {
    const meter = n.detect > 0.04, icon = n.calling > 0 ? 3 : n.remarkIcon >= 0 && n.state !== 'alert' ? n.remarkIcon : n.state === 'alert' ? 2 : n.state === 'search' ? 1 : n.state === 'suspicious' ? 0 : n.asleep ? 4 : meter ? 0 : -1, show = icon >= 0 && dist(n, this.sim.player) < 40;
    if (!show && !this.badges.get(n)?.visible) return;
    const m = this.badge(n), u = m.material.uniforms;
    u.uAlpha.value += ((show ? (n.asleep ? 0.6 : 1) : 0) - u.uAlpha.value) * (1 - Math.exp(-dt * 12)); m.visible = u.uAlpha.value > 0.02;
    if (icon >= 0 && u.uIcon.value !== icon) { u.uIcon.value = icon; if (icon !== 4) u.uPop.value = 1.5; }
    u.uPop.value += (1 - u.uPop.value) * (1 - Math.exp(-dt * 9)); u.uFill.value = n.calling > 0 ? n.calling : n.state === 'alert' ? 1 : n.detect;
    const c = u.uColor.value as THREE.Color; if (n.asleep) c.setRGB(0.62, 0.74, 0.9); else if (n.calling > 0) c.setRGB(1, 0.32, 0.22); else c.copy(n.state === 'routine' && meter ? COLOR.suspicious : COLOR[n.state]);
    m.position.y = n.kind === 'dog' ? 1.35 : n.seatedHeight + 2.12;
  }

  animate(dt: number) {
    const { sim } = this, { view, world } = sim.ctx, p = sim.player;
    for (const r of this.rings) if (r.t < 1) this.drawRing(r, dt);
    for (const n of sim.npcs) if (n.present) this.drawBadge(n, dt);
    // ---- cones: nearest eyes first
    this.reach += (Math.max(0.12, p.visibility) - this.reach) * (1 - Math.exp(-dt * 4));
    const shown = sim.npcs.filter((n) => n.present && !n.asleep && n.level === p.level && dist(n, p) < 30).sort((a, b) => dist(a, p) - dist(b, p)).slice(0, CONES);
    for (const c of this.cones) if (c.owner && !shown.includes(c.owner)) { c.owner = null; c.mesh.visible = false; c.fade = 0; }
    for (const n of shown) {
      const c = this.cones.find((k) => k.owner === n) ?? this.cones.find((k) => !k.owner)!, u = c.mesh.material.uniforms; c.owner = n; c.fade = Math.min(1, c.fade + dt * 3);
      const h: HouseId | null = world.houseAt(n.x, n.z, n.level)?.id ?? null, key = `${h}/${n.level}`; if (key !== c.key) { c.key = key; view.setLevel(c.mesh, n.level as Level, h); }
      const pos = c.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, a = pos.array as Float32Array, R = sightReach(n.range, this.reach);
      for (let i = 0; i <= RAYS; i++) { const yaw = n.yaw + (i / RAYS - 0.5) * n.fov, r = world.sightRange(n.x, n.z, 1.35, yaw, R, n.level, 0.95), o = (i + 1) * 3; a[o] = Math.sin(yaw) * r; a[o + 2] = Math.cos(yaw) * r; }
      pos.needsUpdate = true; c.mesh.position.set(n.x + n.ox, n.level * 3 + 0.055, n.z + n.oz); c.mesh.visible = n.y - n.level * 3 < 0.7;
      u.uMax.value = R; u.uTime.value = sim.now; u.uAlpha.value = c.fade * (n.state === 'routine' ? 0.62 : 1); (u.uColor.value as THREE.Color).lerp(COLOR[n.state], 1 - Math.exp(-dt * 8));
    }
    // ---- torches
    const lit = sim.npcs.filter((n) => n.present && n.torch && dist(n, p) < 60).sort((a, b) => dist(a, p) - dist(b, p));
    this.hazes.forEach((m, i) => {
      const n = lit[i], l = this.torches[i], ok = !!n && n.rig.group.visible && n.rig.torchAt(this.a, this.b);
      m.visible = ok; if (l) l.intensity = ok ? 46 : 0;
      if (!ok) return;
      const flat = Math.hypot(this.b.x, this.b.z) || 1, len = Math.min(7.5, world.sightRange(this.a.x, this.a.z, 1.1, Math.atan2(this.b.x, this.b.z), 7.5 * flat, n.level, 0.4) / flat);
      m.position.copy(this.a); m.lookAt(this.a.x + this.b.x, this.a.y + this.b.y, this.a.z + this.b.z); m.scale.set(len * 0.3, len * 0.3, len);
      const h = world.houseAt(n.x, n.z, n.level)?.id ?? null; view.setLevel(m, n.level, h);
      if (l) { l.position.copy(this.a); l.target.position.copy(this.a).addScaledVector(this.b, 6); l.target.updateMatrixWorld(); }
    });
  }
  reset() { for (const r of this.rings) { r.t = 1; r.mesh.visible = false; } }
}
