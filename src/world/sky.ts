import * as THREE from 'three';
import { hourOf } from '../core/clock';

interface Key { h: number; dir: number; dirC: number; hemi: number; sky: number; ground: number; haze: number; env: number }
const NIGHT: Omit<Key, 'h'> = { dir: 1.7, dirC: 0xb4c8ea, hemi: 1.75, sky: 0x8499bb, ground: 0x4a525c, haze: 0x0b1118, env: 0.5 };
const KEYS: Key[] = [
  { h: 0, ...NIGHT }, { h: 4.6, ...NIGHT },
  { h: 5.6, dir: 0.5, dirC: 0xd7a5a8, hemi: 1.15, sky: 0x7f8fc0, ground: 0x3c3f49, haze: 0x27303f, env: 0.6 },
  { h: 6.6, dir: 2.6, dirC: 0xffa671, hemi: 1.75, sky: 0xa9a7cd, ground: 0x57504c, haze: 0x6c6470, env: 0.8 },
  { h: 8.5, dir: 3.4, dirC: 0xffe0b5, hemi: 1.6, sky: 0xb7d0ee, ground: 0x6b6857, haze: 0x92a9b8, env: 1 },
  { h: 12.5, dir: 4, dirC: 0xfff3de, hemi: 1.8, sky: 0xbfd9f6, ground: 0x767260, haze: 0xa4bac9, env: 1.1 },
  { h: 16.5, dir: 3.6, dirC: 0xffe4b8, hemi: 1.65, sky: 0xb9d0ea, ground: 0x706a58, haze: 0x9cafba, env: 1 },
  { h: 18.7, dir: 3, dirC: 0xff9d5c, hemi: 1.75, sky: 0xa99fc4, ground: 0x5a4c46, haze: 0x7a626a, env: 0.8 },
  { h: 19.8, dir: 0.5, dirC: 0xc98fa5, hemi: 1.15, sky: 0x7683bd, ground: 0x3a3a48, haze: 0x2d3044, env: 0.6 },
  { h: 21, ...NIGHT }, { h: 24, ...NIGHT },
];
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
    const a = KEYS[i], b = KEYS[i + 1], t = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h))), mix = (p: number, q: number) => p + (q - p) * t, col = (out: THREE.Color, p: number, q: number) => out.set(p).lerp(this.c.set(q), t);
    const k = celestial(h, this.dir);
    this.sun.intensity = mix(a.dir, b.dir) * k; col(this.sun.color, a.dirC, b.dirC); this.hemi.intensity = mix(a.hemi, b.hemi); col(this.hemi.color, a.sky, b.sky); col(this.hemi.groundColor, a.ground, b.ground); col(this.haze, a.haze, b.haze);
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
    const e = this.hemi.color, m = mix(a.env, b.env), d = Math.abs(e.r * m - this.stamp.r) + Math.abs(e.g * m - this.stamp.g) + Math.abs(e.b * m - this.stamp.b);
    if (d > 0.035) { this.stamp.setRGB(e.r * m, e.g * m, e.b * m); this.domeU.uSky.value.copy(this.stamp); this.domeU.uGround.value.copy(this.hemi.groundColor).multiplyScalar(m); this.domeU.uGlow.value.copy(this.sun.color).multiplyScalar(this.sun.intensity); const old = this.env; this.env = this.pmrem.fromScene(this.dome, 0, 0.1, 60); this.scene.environment = this.env.texture; old?.dispose(); }
  }
}
