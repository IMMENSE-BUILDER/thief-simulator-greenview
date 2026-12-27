import * as THREE from 'three';
import type { WorldModel } from '../core/world';
import type { PlayerState } from '../core/types';
import { approach } from './cutaway';
import type { WorldUniforms } from './materials';

const RAYS = 30, STEPS = 6, SPREAD = 0.36, RANGE = 11;

/** The player's flashlight: a real shadowed spotlight and a beam that stops at walls. */
export class Torch {
  readonly light = new THREE.SpotLight(0xfff0d2, 0, 19, SPREAD * 1.12, 0.55, 1);
  readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private level = 0;
  private yaw = 0;
  private pos: Float32Array;
  private u: { uOn: { value: number }; uTime: { value: number }; uMacro: { value: THREE.Texture | null }; uCam: { value: THREE.Vector3 } };
  private night: { value: number };

  constructor(scene: THREE.Scene, private world: WorldModel, shared: WorldUniforms) {
    this.night = shared.uNight; const s = this.light.shadow; this.light.castShadow = true; s.mapSize.set(1024, 1024); s.bias = -0.0015; s.normalBias = 0.02; s.radius = 3; s.camera.near = 0.15; s.autoUpdate = false;
    const n = (STEPS + 1) * (RAYS + 1), g = new THREE.BufferGeometry(), idx: number[] = [], t = new Float32Array(n * 2); this.pos = new Float32Array(n * 3);
    for (let j = 0; j <= STEPS; j++) for (let i = 0; i <= RAYS; i++) { const k = j * (RAYS + 1) + i; t[k * 2] = j / STEPS; t[k * 2 + 1] = i / RAYS; if (j < STEPS && i < RAYS) idx.push(k, k + 1, k + RAYS + 1, k + 1, k + RAYS + 2, k + RAYS + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aT', new THREE.BufferAttribute(t, 2)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    this.u = { uOn: { value: 0 }, uTime: shared.uTime, uMacro: shared.uMacro, uCam: { value: new THREE.Vector3() } };
    this.beam = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec2 aT; varying vec2 vT; varying vec3 vP; varying vec3 vN; void main(){ vT = aT; vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vT; varying vec3 vP; varying vec3 vN; uniform float uOn, uTime; uniform sampler2D uMacro; uniform vec3 uCam;
        void main(){ float edge = pow(abs(dot(normalize(vN), uCam)), 1.5); float dust = 0.7 + 0.6 * texture2D(uMacro, vP.xz * 0.16 + vec2(uTime * 0.012, vP.y * 0.2 - uTime * 0.02)).b;
        float a = uOn * edge * dust * pow(max(0.0, 1.0 - vT.x), 1.35) * smoothstep(0.0, 0.05, vT.x) * 0.3; gl_FragColor = vec4(vec3(1.0, 0.9, 0.72) * a, 1.0); }`,
    }));
    this.beam.frustumCulled = false; this.beam.renderOrder = 6; this.beam.matrixAutoUpdate = false;
    scene.add(this.light, this.light.target, this.beam);
  }
  update(dt: number, p: PlayerState, active: boolean, cam: THREE.Vector3) {
    const on = active && p.flashlight && !p.vehicle && !p.hiddenIn; this.level = approach(this.level, on ? 1 : 0, 18, 4, dt); this.light.shadow.autoUpdate = this.level > 0; this.beam.visible = this.level > 0; this.light.intensity = this.level * 34; this.u.uOn.value = this.level * (0.25 + 0.75 * this.night.value); if (!this.level) return;
    let d = p.yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-dt * 16)); this.u.uCam.value.copy(cam);
    const h = p.crouch ? 0.72 : 1.18, sx = Math.sin(this.yaw), cz = Math.cos(this.yaw), ox = p.x + sx * 0.42 - cz * 0.12, oy = p.y + h, oz = p.z + cz * 0.42 + sx * 0.12, dip = p.crouch ? 0.05 : 0.11;
    this.light.position.set(ox, oy, oz); this.light.target.position.set(ox + sx * 6, oy - Math.sin(dip) * 6, oz + cz * 6); this.light.target.updateMatrixWorld();
    const pos = this.pos, nor = this.beam.geometry.getAttribute('normal') as THREE.BufferAttribute, na = nor.array as Float32Array, w = RAYS + 1;
    for (let i = 0; i <= RAYS; i++) {
      const a = (i / RAYS) * Math.PI * 2, yaw = this.yaw + Math.cos(a) * SPREAD * 0.92, pitch = -dip + Math.sin(a) * SPREAD * 0.92, cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp;
      let len = RANGE; if (dy < 0) len = Math.min(len, (h - 0.03) / -dy); const flat = this.world.sightRange(ox, oz, h, yaw, len * cp, p.level, Math.max(0.05, h + dy * len)); len = Math.min(len, flat / cp);
      const nx = Math.cos(a) * cz, ny = Math.sin(a), nz = -Math.cos(a) * sx;
      for (let j = 0; j <= STEPS; j++) { const k = (j * w + i) * 3, t = (j / STEPS) * len; pos[k] = ox + dx * t; pos[k + 1] = oy + dy * t; pos[k + 2] = oz + dz * t; na[k] = nx; na[k + 1] = ny; na[k + 2] = nz; }
    }
    this.beam.geometry.getAttribute('position').needsUpdate = true; nor.needsUpdate = true;
    // Fade along the true range, not the clipped one, so a near wall does not darken the beam.
    const t = this.beam.geometry.getAttribute('aT') as THREE.BufferAttribute, ta = t.array as Float32Array; for (let i = 0; i <= RAYS; i++) { const e = (STEPS * w + i) * 3, len = Math.hypot(pos[e] - ox, pos[e + 1] - oy, pos[e + 2] - oz); for (let j = 0; j <= STEPS; j++) ta[(j * w + i) * 2] = ((j / STEPS) * len) / RANGE; } t.needsUpdate = true;
  }
}
