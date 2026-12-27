import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { cellUv, WHITE_CELL } from './atlas';

/** Surface: colour, roughness, metalness and self-illumination, all stored per vertex. */
export interface Surf { c: number; r: number; m: number; e: number }
export const surf = (c: number, r = 0.7, m = 0, e = 0): Surf => ({ c, r, m, e });
export interface Place { rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _c = new THREE.Color();

/**
 * Collects primitives into one geometry with per-vertex PBR values, so a whole prop, or a whole car body,
 * is a single draw call that shares one material with every other prop in the game.
 */
export class Kit {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private pbr: number[] = []; private uv: number[] = []; private idx: number[] = [];

  add(g: THREE.BufferGeometry, s: Surf, x = 0, y = 0, z = 0, o: Place = {}, cell: number = WHITE_CELL): this {
    const base = this.pos.length / 3, P = g.getAttribute('position'), N = g.getAttribute('normal'), T = g.getAttribute('uv');
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), _s.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    _nm.getNormalMatrix(_m); _c.setHex(s.c);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m); _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z); this.col.push(_c.r, _c.g, _c.b); this.pbr.push(s.r, s.m, s.e);
      const w = cellUv(cell, T && cell !== WHITE_CELL ? T.getX(i) : 0.5, T && cell !== WHITE_CELL ? T.getY(i) : 0.5); this.uv.push(w[0], w[1]);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    g.dispose();
    return this;
  }
  /** Box centred on x and z, standing on y. */
  box(w: number, h: number, d: number, s: Surf, x = 0, y = 0, z = 0, o?: Place) { return this.add(new THREE.BoxGeometry(w, h, d), s, x, y + h / 2, z, o); }
  /** Box with rounded edges, standing on y. */
  rbox(w: number, h: number, d: number, r: number, s: Surf, x = 0, y = 0, z = 0, o?: Place, seg = 2) { return this.add(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), s, x, y + h / 2, z, o); }
  /** Upright cylinder standing on y; rotate with `o` about its centre. */
  cyl(rt: number, rb: number, h: number, s: Surf, x = 0, y = 0, z = 0, o?: Place, seg = 20) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), s, x, y + h / 2, z, o); }
  /** Solid of revolution from [radius, height] pairs. */
  lathe(pts: [number, number][], s: Surf, x = 0, y = 0, z = 0, o?: Place, seg = 24) { return this.add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg), s, x, y, z, o); }
  ball(r: number, s: Surf, x = 0, y = 0, z = 0, o?: Place, seg = 14) { return this.add(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), s, x, y, z, o); }
  ring(R: number, r: number, s: Surf, x = 0, y = 0, z = 0, o?: Place, arc = Math.PI * 2, seg = 28) { return this.add(new THREE.TorusGeometry(R, r, 8, seg, arc), s, x, y, z, o); }
  gem(r: number, s: Surf, x = 0, y = 0, z = 0, o?: Place) {
    const g = new THREE.CylinderGeometry(r, 0.0001, r * 1.1, 8, 1).toNonIndexed(), t = new THREE.CylinderGeometry(r * 0.58, r, r * 0.4, 8, 1).toNonIndexed();
    g.computeVertexNormals(); t.computeVertexNormals();
    return this.add(g, s, x, y + r * 0.55, z, o).add(t, s, x, y + r * 1.3, z, o);
  }
  tube(pts: [number, number, number][], r: number, s: Surf, seg = 24, closed = false) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), seg, r, 6, closed), s); }
  extrude(shape: THREE.Shape, depth: number, bevel: number, s: Surf, x = 0, y = 0, z = 0, o?: Place, curveSegments = 10) {
    return this.add(new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments }).translate(0, 0, -(depth - bevel * 2) / 2), s, x, y, z, o);
  }
  /** Printed quad facing +z, centred at x, y, z; the picture comes from an atlas cell. */
  decal(cell: number, w: number, h: number, x: number, y: number, z: number, o?: Place, s: Surf = surf(0xffffff, 0.6), sub: [number, number, number, number] = [0, 0, 1, 1]) {
    const g = new THREE.PlaneGeometry(w, h), t = g.getAttribute('uv');
    for (let i = 0; i < t.count; i++) t.setXY(i, sub[0] + t.getX(i) * (sub[2] - sub[0]), sub[1] + t.getY(i) * (sub[3] - sub[1]));
    return this.add(g, s, x, y, z, o, cell);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('aPbr', new THREE.Float32BufferAttribute(this.pbr, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** Standard material that reads roughness, metalness and glow from the `aPbr` attribute. */
export function pbrMaterial(map: THREE.Texture | null, side: THREE.Side = THREE.FrontSide, dirt = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, side });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPbr; varying vec3 vPbr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = aPbr;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPbr;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vPbr.z;');
    if (dirt) {
      sh.vertexShader = sh.vertexShader.replace('varying vec3 vPbr;', 'varying vec3 vPbr; varying vec3 vBody;').replace('vPbr = aPbr;', 'vPbr = aPbr; vBody = position;');
      sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vPbr;', `varying vec3 vPbr; varying vec3 vBody;
        float grit(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 a = vec4(0.0, 57.0, 113.0, 170.0) + dot(i, vec3(1.0, 57.0, 113.0));
          vec4 lo = fract(sin(a) * 43758.5453), hi = fract(sin(a + 1.0) * 43758.5453), x = mix(lo, hi, f.x); vec2 y = mix(x.xz, x.yw, f.y); return mix(y.x, y.y, f.z); }`)
        // Road film rises from the sills in streaks; the roof and bonnet only keep a little dust.
        .replace('#include <color_fragment>', `#include <color_fragment>
          float film = grit(vec3(vBody.x * 5.0, vBody.y * 2.2, vBody.z * 5.0)) * 0.6 + grit(vBody * 23.0) * 0.4;
          float grime = smoothstep(0.95, 0.12, vBody.y + (film - 0.5) * 0.55) * (0.35 + film * 0.5) + film * film * 0.08;
          grime *= 1.0 - vPbr.z; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.095, 0.08, 0.062), grime * 0.62);`)
        .replace('float roughnessFactor = vPbr.x;', 'float roughnessFactor = mix(vPbr.x, 0.92, clamp(grime * 0.8, 0.0, 1.0));');
    }
  };
  m.customProgramCacheKey = () => (dirt ? 'heist-pbr-dirt' : 'heist-pbr');
  return m;
}
