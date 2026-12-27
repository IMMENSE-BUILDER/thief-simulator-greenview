import * as THREE from 'three';

/** One or two bones with the weight of the second. */
export type Bind = number | [a: number, b: number, w: number];
export interface Ring {
  /** Centre of the ring in bind pose. */
  x?: number; y: number; z?: number;
  rx: number; rz: number;
  bone?: Bind;
  color?: number;
  /** Superellipse exponent: 2 is an ellipse, larger is boxier. */
  n?: number;
}
/** Woven patterns drawn in the shader so they stay crisp: 1 pinstripe, 2 horizontal bands, 3 check, 4 rib knit. */
export type Pattern = 0 | 1 | 2 | 3 | 4;
export interface Surf { color: number; rough?: number; metal?: number; pattern?: Pattern }
export interface LoftOpts extends Partial<Surf> {
  bone?: Bind;
  segs?: number;
  /** `z` stacks the rings along z (shoes, muzzles); the ring's `y` is then its centre height and `z` its station. */
  axis?: 'y' | 'z';
  capStart?: boolean; capEnd?: boolean;
  /** Move vertices: receives angle (0 at +z, growing to +x), ring index, and a mutable point. */
  warp?: (a: number, i: number, p: THREE.Vector3) => void;
  /** Override colour per vertex; return undefined to keep the ring colour. */
  paint?: (a: number, i: number, p: THREE.Vector3) => number | undefined;
}

const c0 = new THREE.Color(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

/** Accumulates skinned, vertex-coloured surfaces into a single geometry so that a whole character is one draw call. */
export class SkinBuilder {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private surf: number[] = [];
  private si: number[] = []; private sw: number[] = []; private idx: number[] = [];

  private bind(b: Bind) { if (typeof b === 'number') { this.si.push(b, 0, 0, 0); this.sw.push(1, 0, 0, 0); } else { this.si.push(b[0], b[1], 0, 0); this.sw.push(1 - b[2], b[2], 0, 0); } }
  private vert(p: THREE.Vector3, n: THREE.Vector3, color: number, rough: number, metal: number, bone: Bind, pattern: Pattern = 0) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z);
    c0.setHex(color); this.col.push(c0.r, c0.g, c0.b);
    this.surf.push(rough, metal, pattern); this.bind(bone);
  }

  /** Closed tube through a stack of rings. */
  loft(rings: Ring[], o: LoftOpts = {}): this {
    const segs = o.segs ?? 16, axisZ = o.axis === 'z', base = this.pos.length / 3, pts: THREE.Vector3[] = [];
    rings.forEach((r, i) => {
      const n = 2 / (r.n ?? 2);
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
        const u = Math.sign(s) * Math.abs(s) ** n * r.rx, w = Math.sign(c) * Math.abs(c) ** n * r.rz;
        const p = axisZ ? new THREE.Vector3((r.x ?? 0) + u, r.y - w, r.z ?? 0) : new THREE.Vector3((r.x ?? 0) + u, r.y, (r.z ?? 0) + w);
        o.warp?.(a, i, p); pts.push(p);
      }
    });
    const nor = pts.map(() => new THREE.Vector3()), tri: number[] = [], up = rings.length > 1 && (axisZ ? (rings[rings.length - 1].z ?? 0) >= (rings[0].z ?? 0) : rings[rings.length - 1].y >= rings[0].y);
    const face = (a: number, b: number, c: number) => { if (up) tri.push(a, b, c); else tri.push(a, c, b); };
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < segs; k++) {
      const a = i * segs + k, b = i * segs + ((k + 1) % segs), c = a + segs, d = b + segs;
      face(a, b, d); face(a, d, c);
    }
    const caps: [number, boolean][] = [];
    if (o.capStart !== false) caps.push([0, true]);
    if (o.capEnd !== false) caps.push([rings.length - 1, false]);
    for (const [ri, start] of caps) {
      const m = new THREE.Vector3();
      for (let k = 0; k < segs; k++) m.add(pts[ri * segs + k]);
      m.divideScalar(segs); pts.push(m); nor.push(new THREE.Vector3());
      const mi = pts.length - 1;
      for (let k = 0; k < segs; k++) { const a = ri * segs + k, b = ri * segs + ((k + 1) % segs); if (start) face(mi, b, a); else face(mi, a, b); }
    }
    for (let t = 0; t < tri.length; t += 3) {
      const a = pts[tri[t]], b = pts[tri[t + 1]], c = pts[tri[t + 2]];
      v0.subVectors(b, a); v1.subVectors(c, a); v2.crossVectors(v0, v1);
      nor[tri[t]].add(v2); nor[tri[t + 1]].add(v2); nor[tri[t + 2]].add(v2);
    }
    pts.forEach((p, i) => {
      const ri = i < rings.length * segs ? Math.floor(i / segs) : caps[i - rings.length * segs][0], a = ((i % segs) / segs) * Math.PI * 2;
      const color = o.paint?.(a, ri, p) ?? rings[ri].color ?? o.color ?? 0xffffff;
      this.vert(p, nor[i].normalize(), color, o.rough ?? 0.85, o.metal ?? 0, rings[ri].bone ?? o.bone ?? 0, o.pattern);
    });
    for (const t of tri) this.idx.push(base + t);
    return this;
  }

  /** Append any geometry, rigidly bound. */
  geo(g: THREE.BufferGeometry, m: THREE.Matrix4, s: Surf, bone: Bind): this {
    const base = this.pos.length / 3, p = g.getAttribute('position'), n = g.getAttribute('normal'), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) this.vert(v0.fromBufferAttribute(p, i).applyMatrix4(m), v1.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(), s.color, s.rough ?? 0.7, s.metal ?? 0, bone);
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    return this;
  }
  /** Bevelled box: size is full extents. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, s: Surf, bone: Bind, rot: [number, number, number] = [0, 0, 0]): this {
    return this.geo(bevelBox(w, h, d), new THREE.Matrix4().compose(v2.set(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1)), s, bone);
  }
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, s: Surf, bone: Bind, detail = 10): this {
    return this.geo(new THREE.SphereGeometry(1, detail, Math.max(5, Math.round(detail * 0.7))), new THREE.Matrix4().makeScale(rx, ry, rz).setPosition(x, y, z), s, bone);
  }
  /** Flattened ribbon or cord along a path; for straps, strings and belts. */
  strap(pts: [number, number, number][], w: number, t: number, s: Surf, bone: Bind | ((i: number) => Bind), out: (p: THREE.Vector3) => THREE.Vector3): this {
    const base = this.pos.length / 3, P = pts.map((p) => new THREE.Vector3(...p));
    P.forEach((p, i) => {
      const dir = new THREE.Vector3().subVectors(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(), o = out(p).clone().normalize(), side = new THREE.Vector3().crossVectors(dir, o).normalize();
      const b = typeof bone === 'function' ? bone(i) : bone;
      for (const [sx, so] of [[-1, 0], [-0.8, 1], [0.8, 1], [1, 0]]) this.vert(p.clone().addScaledVector(side, (sx * w) / 2).addScaledVector(o, so * t), o.clone().multiplyScalar(0.7 + so).addScaledVector(side, sx * 0.6).normalize(), s.color, s.rough ?? 0.8, s.metal ?? 0, b);
    });
    for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < 3; k++) { const a = base + i * 4 + k; this.idx.push(a, a + 1, a + 5, a, a + 5, a + 4); }
    return this;
  }

  build(radius: number, centreY: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 3));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, centreY, 0), radius);
    return g;
  }
}

const boxCache = new Map<string, THREE.BufferGeometry>();
/** Box with chamfered edges, so small gear catches light instead of reading as a cube. */
export function bevelBox(w: number, h: number, d: number, b = Math.min(w, h, d) * 0.22): THREE.BufferGeometry {
  const key = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${b.toFixed(3)}`, hit = boxCache.get(key);
  if (hit) return hit;
  const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b;
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1 });
  g.translate(0, 0, -(d - 2 * b) / 2); g.deleteAttribute('uv');
  boxCache.set(key, g);
  return g;
}

export const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
export const shade = (c: number, k: number) => (k < 1 ? mix(c, 0x000000, 1 - k) : mix(c, 0xffffff, k - 1));

const makeMaterial = (rim: number, fill: number) => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSurf; varying vec3 vSurf; varying vec3 vBind; varying vec3 vBindN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vBind = position; vBindN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vSurf; varying vec3 vBind; varying vec3 vBindN;
float cHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float cNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y), mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float cFold = cNoise(vBind * vec3(26.0, 14.0, 26.0)) * 0.6 + cNoise(vBind * 60.0) * 0.4;
float cAlong = abs(vBindN.z) > abs(vBindN.x) ? vBind.x : vBind.z + 0.013;
float cPat = floor(vSurf.z + 0.5), cAA = fwidth(cAlong * 42.0) + 0.02;
if (cPat == 1.0) diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.55, 0.78), 1.0 - smoothstep(0.1, 0.1 + cAA, abs(fract(cAlong * 42.0) - 0.5)));
else if (cPat == 2.0) diffuseColor.rgb *= mix(1.0, 0.42, step(0.62, fract(vBind.y * 13.0)));
else if (cPat == 3.0) diffuseColor.rgb *= mix(1.0, 0.5, step(0.5, fract(vBind.y * 15.0))) * mix(1.0, 0.55, step(0.5, fract(cAlong * 15.0))) + 0.05 * step(0.94, fract(vBind.y * 15.0 + 0.25));
else if (cPat == 4.0) diffuseColor.rgb *= 0.82 + 0.3 * smoothstep(0.2, 0.8, abs(fract(atan(vBind.x, vBind.z) * 9.0) - 0.5) * 2.0);
diffuseColor.rgb *= mix(1.0, 0.8 + cFold * 0.4, smoothstep(0.6, 0.85, vSurf.x));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float h = cFold * 0.006 * smoothstep(0.6, 0.85, vSurf.x); vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); vec3 gr = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - gr); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float cFace = saturate(dot(normal, normalize(vViewPosition))), cTop = 0.5 + 0.5 * dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  // Own colour lifted from the camera side, then a pale edge: enough to pick a person out of any room.
  totalEmissiveRadiance += (diffuseColor.rgb + 0.035) * (0.35 + 0.65 * cFace) * (0.55 + 0.45 * cTop) * ${fill.toFixed(3)};
  totalEmissiveRadiance += mix(vec3(0.42, 0.55, 0.75), vec3(0.9, 0.86, 0.78), 0.35) * pow(max(0.0, 1.0 - cFace), 2.4) * ${rim.toFixed(3)}; }`);
  };
  m.customProgramCacheKey = () => `character-${rim}-${fill}`;
  return m;
};
/** A faint cool rim keeps dark clothing readable against dark lawns; the thief gets a little more of it. */
export const BODY_MATERIAL = makeMaterial(0.2, 0.2);
/** The same surface for unskinned things. Sharing one material between both makes the renderer look its program up again at every switch. */
export const PROP_MATERIAL = makeMaterial(0.2, 0.2);
/** Likewise for the shadow pass. */
export const SKIN_DEPTH = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
export const THIEF_MATERIAL = makeMaterial(0.2, 0.06);
