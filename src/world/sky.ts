import * as THREE from 'three';
import { hourOf } from '../core/clock';

interface Key { h: number; dirC: number; sky: number; ground: number; haze: number }
const NIGHT: Omit<Key, 'h'> = { dirC: 0xb4c8ea, sky: 0x8499bb, ground: 0x4a525c, haze: 0x0b1118 };
const KEYS: Key[] = [
  { h: 0, ...NIGHT }, { h: 4.6, ...NIGHT },
  { h: 5.6, dirC: 0xd7aca8, sky: 0x8e98b8, ground: 0x4a4b55, haze: 0x27303f },
  { h: 6.6, dirC: 0xffa671, sky: 0xa9a7cd, ground: 0x57504c, haze: 0x6c6470 },
  { h: 8.5, dirC: 0xffe0b5, sky: 0xb7d0ee, ground: 0x6b6857, haze: 0x92a9b8 },
  { h: 12.5, dirC: 0xfff3de, sky: 0xbfd9f6, ground: 0x767260, haze: 0xa4bac9 },
  { h: 16.5, dirC: 0xffe4b8, sky: 0xb9d0ea, ground: 0x706a58, haze: 0x9cafba },
  { h: 18.7, dirC: 0xff9d5c, sky: 0xaeaabf, ground: 0x625650, haze: 0x76656a },
  { h: 19.8, dirC: 0xd2a3a0, sky: 0x8d99b8, ground: 0x4c4c52, haze: 0x2a3140 },
  { h: 21, ...NIGHT }, { h: 24, ...NIGHT },
];
/** Light arriving on open ground over the day. It only ever falls through the evening and rises through the morning. */
const TOTAL: [number, number][] = [[0, 1.75], [4.6, 1.75], [5.6, 2.35], [6.6, 3.7], [8.5, 5.7], [12.5, 6.6], [16.5, 5.9], [18.2, 4.3], [19.5, 2.75], [20.3, 2.1], [21, 1.75], [24, 1.75]];
export function groundLight(h: number): number { let i = 0; while (i + 2 < TOTAL.length && TOTAL[i + 1][0] <= h) i++; const [a, p] = TOTAL[i], [b, q] = TOTAL[i + 1], t = Math.min(1, Math.max(0, (h - a) / (b - a))); return p * (q / p) ** t; }
const lum = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
/** Splits the total between sun or moon, sky and reflections, so the handover at sunrise and sunset never leaves a gap. */
export function shareLight(total: number, day: number, handover: number, height: number, sun: number, sky: number) {
  const env = (0.24 + 0.1 * day) * total, direct = Math.min(0.62, 0.42 + 0.2 * day) * total * handover;
  return { sun: direct / Math.max(0.05, height * sun), env: env / Math.max(0.02, sky * 2.5), hemi: (total - env - direct) / Math.max(0.02, sky) };
}
/** Hours at which the light in the sky changes from sun to moon and back. */
const RISE = 5.5, SET = 19.5;
const RAD = Math.PI / 180;
/** Metres the view may drift inside the shadow frustum. */
const SLACK = 7;

/** Direction towards the sun or moon, and how strong its handover fade is (0 at sunrise and sunset). */
export function celestial(h: number, out: THREE.Vector3): number {
  const day = h >= RISE && h < SET, t = day ? (h - RISE) / (SET - RISE) : ((h - SET + 24) % 24) / (24 - SET + RISE);
  const el = (day ? 13 + 52 * Math.sin(Math.PI * t) : 34 + 22 * Math.sin(Math.PI * t)) * RAD, az = (day ? 112 - 224 * t : 60 - 130 * t) * RAD;
  // East (+x) through north-west of the default camera keeps the faces the player sees modelled by light.
  out.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  return Math.min(1, Math.min(Math.abs(h - RISE), Math.abs(h - SET)) / 0.4);
}

export class Sky {
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  readonly haze = new THREE.Color();
  readonly dir = new THREE.Vector3();
  /** 1 in full night, 0 in daylight. */
  night = 1;
  private pmrem: THREE.PMREMGenerator;
  private dome = new THREE.Scene();
  private env: THREE.WebGLRenderTarget | null = null;
  private domeU = { uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uDir: { value: this.dir } };
  private stamp = new THREE.Color(-9, -9, -9);
  private c = new THREE.Color();
  private right = new THREE.Vector3(); private up = new THREE.Vector3();

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.dome.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: this.domeU, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vD; uniform vec3 uSky, uGround, uGlow, uDir; void main(){ vec3 d = normalize(vD); float h = d.y; vec3 c = mix(uSky * (0.55 + 0.45 * exp(-max(h, 0.0) * 3.0)), uGround * 0.5, smoothstep(0.03, -0.12, h)); c += uGlow * (pow(max(dot(d, uDir), 0.0), 60.0) * 3.0 + pow(max(dot(d, uDir), 0.0), 6.0) * 0.22); gl_FragColor = vec4(c, 1.0); }' })));
    const s = this.sun.shadow; this.sun.castShadow = true; s.mapSize.set(2048, 2048); s.bias = -0.0004; s.normalBias = 0.035; s.radius = 3; s.camera.near = 1; s.camera.far = 150;
    scene.add(this.sun, this.sun.target, this.hemi);
  }
  /** Changes whenever the static shadows of the sun or moon have to be drawn again. */
  shadowKey = '';
  private depth = 0;
  /** Direction the shadows are drawn from: follows the sky in steps too small to see. */
  private cast = new THREE.Vector3();
  private centre = { u: NaN, v: NaN, w: 0, half: 0 };

  update(time: number, fx: number, fy: number, fz: number, reach: number) {
    const h = hourOf(time); let i = 0; while (i + 2 < KEYS.length && KEYS[i + 1].h <= h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h))), col = (out: THREE.Color, p: number, q: number) => out.set(p).lerp(this.c.set(q), t);
    const k = celestial(h, this.dir);
    col(this.sun.color, a.dirC, b.dirC); col(this.hemi.color, a.sky, b.sky); col(this.hemi.groundColor, a.ground, b.ground); col(this.haze, a.haze, b.haze);
    const total = groundLight(h), share = shareLight(total, Math.min(1, (total - 1.75) / 4), k, this.dir.y, lum(this.sun.color), lum(this.hemi.color)); this.sun.intensity = share.sun; this.hemi.intensity = share.hemi;
    this.night = Math.min(1, Math.max(0, h < 12 ? (7 - h) / 2 : (h - 18.6) / 2));
    // The shadow frustum is a little larger than the view and only moves when the view nears its edge, so its static part can be kept.
    if (this.cast.dot(this.dir) < 0.99999) this.cast.copy(this.dir);
    const d3 = this.cast; this.right.set(0, 1, 0).cross(d3).normalize(); this.up.copy(d3).cross(this.right).normalize();
    const half = [28, 42, 60].find((v) => v >= reach + SLACK) ?? 60, at = this.centre, u = fx * this.right.x + fy * this.right.y + fz * this.right.z, v = fx * this.up.x + fy * this.up.y + fz * this.up.z;
    if (at.half !== half || !(Math.abs(u - at.u) < SLACK && Math.abs(v - at.v) < SLACK)) { at.u = Math.round(u); at.v = Math.round(v); at.half = half; }
    at.w = fx * d3.x + fy * d3.y + fz * d3.z;
    const key = `${at.u}/${at.v}/${half}/${d3.x.toFixed(5)}/${d3.z.toFixed(5)}`; if (key !== this.shadowKey) { this.shadowKey = key; this.depth = at.w; }
    this.sun.target.position.copy(this.right).multiplyScalar(at.u).addScaledVector(this.up, at.v).addScaledVector(d3, this.depth); this.sun.position.copy(this.sun.target.position).addScaledVector(d3, 75); this.sun.target.updateMatrixWorld();
    const cam = this.sun.shadow.camera; if (cam.right !== half) { cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.updateProjectionMatrix(); }
    // The reflection map follows the sky in small steps.
    const e = this.hemi.color, m = share.env, d = Math.abs(e.r * m / this.stamp.r - 1) + Math.abs(e.g * m / this.stamp.g - 1) + Math.abs(e.b * m / this.stamp.b - 1);
    if (d > 0.12) { this.stamp.setRGB(e.r * m, e.g * m, e.b * m); this.domeU.uSky.value.copy(this.stamp); this.domeU.uGround.value.copy(this.hemi.groundColor).multiplyScalar(m); this.domeU.uGlow.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.6); const old = this.env; this.env = this.pmrem.fromScene(this.dome, 0, 0.1, 60); this.scene.environment = this.env.texture; old?.dispose(); }
  }
}
