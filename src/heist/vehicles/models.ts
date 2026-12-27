import * as THREE from 'three';
import { propAtlas } from '../props/atlas';
import { Kit, pbrMaterial, surf, type Surf } from '../props/kit';
import { arches, curve, Loft, type HalfRing } from './loft';
import { VAN_BAY } from './packing';

export interface VehicleModel {
  group: THREE.Group;
  /** Rear door leaves (van only): [left, right], rotated about their hinges. */
  doors: THREE.Object3D[];
  /** Origin at the rear right corner of the cargo floor, +z into the van; packed loot is parented here. */
  bay: THREE.Group | null;
  wheels: { steer: THREE.Object3D; spin: THREE.Object3D; front: boolean }[];
  wheelR: number;
  driver: THREE.Object3D;
  body: THREE.Group;
  lamps: { head: THREE.MeshBasicMaterial; tail: THREE.MeshBasicMaterial; reverse: THREE.MeshBasicMaterial; dome: THREE.MeshBasicMaterial | null };
  /** Local headlamp position, y and forward offset. */
  headY: number; headZ: number; headX: number;
  beams: THREE.Mesh;
}

const H = Math.PI / 2;
const TRIM = surf(0x0e1013, 0.6), GLASS = surf(0x0a1016, 0.05, 0.35), CHROME = surf(0xb9c0c6, 0.18, 0.62), SEAM = surf(0x05070a, 0.8), RUBBER = surf(0x121316, 0.92), DARK = surf(0x090a0c, 0.95);

let shared: THREE.MeshStandardMaterial | null = null;
/** The one opaque material used by every prop. */
export const heistMaterial = () => (shared ??= pbrMaterial(propAtlas()));

let coach: THREE.MeshStandardMaterial | null = null;
/** Same surface model with road film, for both vehicles. */
export const coachMaterial = () => (coach ??= pbrMaterial(propAtlas(), THREE.FrontSide, true));

const mesh = (k: Kit, cast = true) => { const m = new THREE.Mesh(k.build(), coachMaterial()); m.castShadow = cast; m.receiveShadow = true; return m; };

function wheelGeometry(r: number, w: number, spokes: number, metal: Surf, deep: number): THREE.BufferGeometry {
  const k = new Kit(), rim = r * 0.66;
  k.lathe([[rim, -w / 2], [r * 0.93, -w / 2], [r, -w * 0.34], [r, w * 0.34], [r * 0.93, w / 2], [rim, w / 2]], RUBBER, 0, 0, 0, { rz: -H }, 30);
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; k.box(w * 0.82, 0.012, 0.018, DARK, 0, Math.cos(a) * r - 0.006, Math.sin(a) * r, { rx: a + 0.25 }); }
  k.lathe([[rim * 0.2, w * 0.5 - deep], [rim * 0.86, w * 0.5 - deep], [rim * 0.95, w * 0.44], [rim, w * 0.51], [rim * 1.03, w * 0.48], [rim * 1.03, -w * 0.4]], metal, 0, 0, 0, { rz: -H }, 30);
  k.cyl(rim * 0.8, rim * 0.8, 0.012, DARK, w * 0.5 - deep - 0.008, -0.006, 0, { rz: H }, 24);
  for (let i = 0; i < spokes; i++) { const a = (i / spokes) * Math.PI * 2; k.rbox(0.026, rim * 0.72, rim * (spokes > 6 ? 0.16 : 0.24), 0.008, metal, w * 0.5 - deep * 0.55, Math.cos(a) * rim * 0.52 - rim * 0.36, Math.sin(a) * rim * 0.52, { rx: a }); }
  k.cyl(rim * 0.24, rim * 0.28, 0.045, metal, w * 0.5 - deep * 0.4, -0.0225, 0, { rz: -H }, 16);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.cyl(0.011, 0.011, 0.03, CHROME, w * 0.5 - deep * 0.25, Math.cos(a) * rim * 0.16 - 0.015, Math.sin(a) * rim * 0.16, { rz: H }, 6); }
  return k.build();
}
function addWheels(body: THREE.Group, geo: THREE.BufferGeometry, r: number, x: number, zs: [number, boolean][]) {
  const out: VehicleModel['wheels'] = [];
  for (const [z, front] of zs) for (const s of [-1, 1]) {
    const steer = new THREE.Group(), spin = new THREE.Mesh(geo, coachMaterial()); spin.castShadow = true;
    steer.position.set(s * x, r, z);
    // Mirror by turning the wheel round so the dished side always faces out.
    const face = new THREE.Group(); face.rotation.y = s < 0 ? Math.PI : 0; face.add(spin); steer.add(face); body.add(steer); out.push({ steer, spin, front });
  }
  return out;
}
function lampMesh(k: Kit): [THREE.Mesh, THREE.MeshBasicMaterial] {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
  // Fluted lens: vertical ribs, darker toward the edges they turn away from, so an unlit lamp still reads as moulded glass.
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLens; varying float vTurn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLens = position; vTurn = abs(normalize(normalMatrix * normal).z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLens; varying float vTurn;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= (0.62 + 0.38 * abs(sin(vLens.x * 78.0))) * (0.8 + 0.2 * step(0.18, fract(vLens.y * 13.0))) * (0.6 + 0.55 * vTurn);');
  };
  m.customProgramCacheKey = () => 'heist-lens'; return [new THREE.Mesh(k.build(), m), m]; }

/** Darkness gathered under the car, where the shadow map alone looks thin. */
export function contactShadow(w: number, l: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.1, l + 1.1).rotateX(-H), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uHalf: { value: new THREE.Vector2(w / 2, l / 2) } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec2 uHalf; varying vec2 vP; void main(){ vec2 q = abs(vP) - uHalf + 0.3; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.3; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * smoothstep(0.42, -0.45, d)); }',
  }));
  m.position.y = 0.025; m.renderOrder = 1; return m;
}

/** Soft wedge of light in front of each headlamp. */
function beams(x: number, y: number, z: number): THREE.Mesh {
  const L = 7.5, k = [new THREE.CylinderGeometry(1.5, 0.1, L, 24, 6, true), new THREE.CylinderGeometry(1.5, 0.1, L, 24, 6, true)], pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
  k.forEach((g, i) => {
    g.translate(0, L / 2, 0).rotateX(H + 0.055).scale(1, 0.55, 1).translate(i ? x : -x, y, z);
    const b = pos.length / 3, P = g.getAttribute('position'), U = g.getAttribute('uv'), N = g.getAttribute('normal');
    for (let j = 0; j < P.count; j++) { pos.push(P.getX(j), P.getY(j), P.getZ(j)); uv.push(U.getX(j), U.getY(j)); nor.push(N.getX(j), N.getY(j), N.getZ(j)); } for (let j = 0; j < g.index!.count; j++) idx.push(b + g.index!.getX(j)); g.dispose();
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uPower: { value: 0 } },
    vertexShader: 'varying float vT; varying float vF; void main(){ vT = uv.y; vec3 n = normalize(normalMatrix * normal); vF = abs(n.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uPower; varying float vT; varying float vF; void main(){ float a = pow(max(0.0, 1.0 - vT), 2.2) * smoothstep(0.0, 0.03, vT) * vF * vF * 0.24 * uPower; gl_FragColor = vec4(vec3(1.0, 0.92, 0.76) * a, 1.0); }',
  });
  const o = new THREE.Mesh(g, m); o.renderOrder = 5; o.visible = false;
  return o;
}

function driverFigure(x: number, y: number, z: number, s: number) {
  const k = new Kit(), c = surf(0x14171b, 0.9), skin = surf(0xb98a68, 0.7);
  k.rbox(0.42 * s, 0.5 * s, 0.26 * s, 0.09, c, 0, 0, 0, { rx: -0.12 }).ball(0.125 * s, c, 0, 0.64 * s, 0.02, { sy: 1.15 }).box(0.13 * s, 0.045 * s, 0.03, skin, 0, 0.635 * s, 0.125 * s);
  for (const i of [-1, 1]) k.tube([[i * 0.2 * s, 0.4 * s, 0], [i * 0.27 * s, 0.2 * s, 0.18 * s], [i * 0.13 * s, 0.26 * s, 0.42 * s]], 0.05 * s, c, 10);
  k.ring(0.17 * s, 0.016, TRIM, 0, 0.26 * s, 0.44 * s, { rx: -0.45 });
  const m = mesh(k, false); m.position.set(x, y, z); m.visible = false; return m;
}

// ---------------------------------------------------------------- van

export const VAN = { floorY: 0.66, bayZ: 0.42, doorZ: -2.72 };
export function buildVan(): VehicleModel {
  const PAINT = surf(0x2f3d4c, 0.26, 0.2), R = 0.37, axles = [1.72, -1.63], HALF = 1;
  const roof = curve([[-2.74, 2.1], [-2.5, 2.15], [0.95, 2.16], [1.2, 2.08], [1.86, 1.36], [2.02, 1.29], [2.5, 1.2], [2.66, 1.13], [2.74, 1.0]]);
  const width = curve([[-2.74, 0.985], [-2.4, HALF], [1.7, HALF], [2.4, 0.965], [2.66, 0.93], [2.74, 0.89]]), low = arches(0.4, R, 0.47, axles);
  const half = (z: number): HalfRing => {
    const h = roof(z), w = width(z), belt = Math.min(1.24, h - 0.1), g = h - belt, tuck = 0.15 * Math.min(1, g / 0.8), yb = low(z);
    return [[0, h], [w * 0.45, h - 0.008], [(w - tuck) * 0.82, h - 0.03], [(w - tuck) * 0.93, h - 0.03 - g * 0.04], [w - tuck * 0.98, h - 0.05 - g * 0.12], [w - tuck * 0.12, belt], [w, belt - 0.06], [w, Math.max(yb, 0.86)], [w * 1.004, Math.max(yb, 0.72)], [w * 0.985, Math.max(yb, 0.5)], [w * 0.955, yb]];
  };
  const L = new Loft(half, -2.74, 2.74), k = new Kit();
  L.skin(k, PAINT, 110, [0, 1, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 7, 8, 9, 10]);
  L.cap(k, PAINT, 2.74, true);
  // Roof ribs and drip rail.
  for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) k.rbox(0.055, 0.016, 3.35, 0.007, PAINT, x, roof(-1) - 0.005 - Math.abs(x) * 0.02, -0.75);
  for (const s of [-1, 1]) L.patch(k, SEAM, -2.7, 1.2, s * 3.72, s * 3.88, 0.012, 24, 1);
  // Glass: windscreen, cab doors, quarter light, one pane in the cargo side.
  L.patch(k, GLASS, 1.235, 1.83, -2.7, 2.7, 0.007, 10, 18); L.patch(k, TRIM, 1.2, 1.87, -2.95, 2.95, 0.003, 10, 18);
  for (const s of [-1, 1]) {
    L.patch(k, TRIM, 0.6, 1.76, s * 4.0, s * 5.02, 0.004, 14, 6); L.patch(k, GLASS, 0.66, 1.32, s * 4.1, s * 4.95, 0.008, 8, 6); L.patch(k, GLASS, 1.37, 1.68, s * 4.12, s * 4.95, 0.008, 6, 6);
    // Door shut lines, sliding door rail, rub strip, handles.
    for (const z of [0.55, 1.62]) L.patch(k, SEAM, z - 0.006, z + 0.006, s * 4.05, s * 9.6, 0.003, 1, 14);
    L.patch(k, SEAM, 0.55, 1.62, s * 9.55, s * 9.62, 0.003, 12, 1); L.patch(k, SEAM, -2.55, 0.5, s * 6.3, s * 6.42, 0.004, 12, 1); L.patch(k, SEAM, -0.75, -0.738, s * 4.05, s * 9.6, 0.003, 1, 14);
    L.patch(k, TRIM, -2.7, 2.5, s * 7.5, s * 8.15, 0.012, 60, 2);
    k.rbox(0.03, 0.035, 0.15, 0.01, CHROME, s * 1.012, 1.03, 0.72).rbox(0.03, 0.035, 0.15, 0.01, CHROME, s * 1.012, 1.03, -0.62);
    // Mirrors.
    k.tube([[s * 0.97, 1.22, 1.52], [s * 1.12, 1.27, 1.56]], 0.018, TRIM, 4).rbox(0.09, 0.26, 0.17, 0.03, TRIM, s * 1.18, 1.17, 1.57).box(0.065, 0.2, 0.006, surf(0x8b98a3, 0.05, 0.6), s * 1.18, 1.2, 1.482);
    // Arch lips and mud flaps.
    for (const z of axles) k.ring(0.475, 0.018, TRIM, s * 0.992, R, z, { ry: H }, Math.PI, 22);
    k.box(0.24, 0.26, 0.012, RUBBER, s * 0.86, 0.14, -2.12);
    // Turn signals wrap the front corners.
    k.rbox(0.05, 0.13, 0.08, 0.015, surf(0xd9822b, 0.3, 0, 0.12), s * 0.895, 0.88, 2.7);
    k.box(0.03, 0.07, 0.05, surf(0x8c1a16, 0.3, 0, 0.1), s * 1.0, 0.92, -2.4);
    // Wheel housings and side skirts of the frame.
    for (const z of axles) k.box(0.3, 0.45, 1, DARK, s * 0.72, 0.36, z);
  }
  // Nose: grille, bumper, plate, wipers, aerial.
  k.rbox(1.16, 0.27, 0.05, 0.02, TRIM, 0, 0.8, 2.74); for (let i = 0; i < 5; i++) k.box(1.1, 0.014, 0.02, CHROME, 0, 0.83 + i * 0.05, 2.765); k.rbox(0.13, 0.05, 0.02, 0.008, CHROME, 0, 0.91, 2.775);
  for (const s of [-1, 1]) k.rbox(0.25, 0.25, 0.05, 0.03, CHROME, s * 0.7, 0.805, 2.735);
  k.rbox(1.92, 0.19, 0.17, 0.05, CHROME, 0, 0.44, 2.76).rbox(1.86, 0.17, 0.1, 0.03, TRIM, 0, 0.28, 2.72).rbox(0.44, 0.12, 0.012, 0.004, surf(0xd9dde0, 0.5), 0, 0.475, 2.851);
  k.box(0.012, 0.012, 0.5, TRIM, -0.35, 1.405, 1.84, { ry: 1.35, rx: 0.1 }).box(0.012, 0.012, 0.5, TRIM, 0.3, 1.405, 1.84, { ry: 1.35, rx: 0.1 }).cyl(0.004, 0.006, 0.8, TRIM, -0.88, 1.3, 1.85, { rx: -0.25 }, 6);
  // Rear frame: pillars, header and sill around the cargo opening.
  const f = half(-2.74), shape = new THREE.Shape(); shape.moveTo(f[0][0], f[0][1]); for (const [x, y] of f) shape.lineTo(x, y); for (const [x, y] of [...f].reverse()) shape.lineTo(-x, y);
  const hole = new THREE.Path(); hole.moveTo(-0.85, VAN.floorY - 0.02); hole.lineTo(0.85, VAN.floorY - 0.02); hole.lineTo(0.84, 1.3); hole.lineTo(0.76, 1.98); hole.lineTo(-0.76, 1.98); hole.lineTo(-0.84, 1.3); hole.closePath(); shape.holes.push(hole);
  k.add(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false, curveSegments: 2 }), PAINT, 0, 0, -2.76);
  k.rbox(1.96, 0.16, 0.2, 0.04, CHROME, 0, 0.38, -2.86).box(1.5, 0.012, 0.16, RUBBER, 0, 0.54, -2.86);
  for (const s of [-1, 1]) k.cyl(0.022, 0.022, 0.1, TRIM, s * 0.9, 0.8, -2.77, undefined, 8).cyl(0.022, 0.022, 0.1, TRIM, s * 0.86, 1.72, -2.77, undefined, 8);
  k.cyl(0.03, 0.03, 0.22, surf(0x55504a, 0.5, 0.5), 0.6, 0.18, -2.75, { rx: H }, 10);
  // Underbody.
  k.box(1.5, 0.22, 5.1, DARK, 0, 0.26, 0).box(1.7, 0.04, 3.2, DARK, 0, VAN.floorY - 0.07, -1.15);
  // Cargo bay: ribbed ply floor, lined walls, roof bows, bulkhead with a hatch, tie rails.
  const ply = surf(0x8a6a45, 0.8), wall = surf(0x6b727a, 0.72, 0.05), rib = surf(0x515860, 0.6, 0.1), z0 = VAN.bayZ, len = z0 - VAN.doorZ, mid = (z0 + VAN.doorZ) / 2;
  k.box(1.7, 0.03, len, ply, 0, VAN.floorY - 0.03, mid); for (let i = 0; i < 9; i++) k.box(0.035, 0.008, len - 0.05, surf(0x6e5234, 0.8), (i - 4) * 0.19, VAN.floorY, mid);
  for (const s of [-1, 1]) {
    k.box(0.03, 0.72, len, wall, s * 0.865, VAN.floorY, mid).box(0.03, 0.62, len, wall, s * 0.815, 1.36, mid, { rz: s * 0.13 });
    for (let i = 0; i < 5; i++) k.box(0.03, 0.7, 0.05, rib, s * 0.85, VAN.floorY, z0 - 0.3 - i * 0.62);
    for (const y of [0.98, 1.34]) k.box(0.025, 0.035, len - 0.1, surf(0x9aa1a8, 0.35, 0.5), s * 0.845, y, mid);
  }
  k.box(1.62, 0.02, len, wall, 0, 2.03, mid); for (let i = 0; i < 5; i++) k.box(1.55, 0.03, 0.05, rib, 0, 2.0, z0 - 0.3 - i * 0.62);
  k.box(1.72, 1.38, 0.03, wall, 0, VAN.floorY, z0 + 0.02).rbox(0.62, 0.36, 0.02, 0.02, GLASS, 0, 1.5, z0 - 0.005).box(0.2, 0.05, 0.03, rib, 0, 0.92, z0 - 0.01);
  k.rbox(0.3, 0.28, 0.42, 0.06, surf(0x2b2622, 0.9), 0.42, 0.9, 0.8).rbox(0.46, 0.6, 0.14, 0.05, surf(0x2b2622, 0.9), 0.42, 1.0, 0.62, { rx: -0.1 });

  const group = new THREE.Group(), body = new THREE.Group(); group.add(body); body.add(mesh(k));

  // Rear doors, hinged on the pillars.
  const doors = [1, -1].map((s) => {
    const d = new Kit(), sh = new THREE.Shape(), pts: [number, number][] = [[0.01, 0], [0.845, 0], [0.84, 0.66], [0.765, 1.345], [0.01, 1.36]];
    // Drawn from the centre line outward, then shifted so the hinge is the origin.
    sh.moveTo(...pts[0]); pts.slice(1).forEach((p) => sh.lineTo(...p)); sh.closePath();
    const win = new THREE.Path(); win.moveTo(0.12, 0.78); win.lineTo(0.66, 0.78); win.lineTo(0.6, 1.24); win.lineTo(0.12, 1.24); win.closePath(); sh.holes.push(win);
    const m = (x: number) => (s > 0 ? x : -x) - s * 0.87, flip = s > 0 ? { sx: 1 } : { ry: Math.PI };
    d.add(new THREE.ExtrudeGeometry(sh, { depth: 0.034, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 2 }).translate(0, 0, -0.017), PAINT, -s * 0.87, 0, 0, flip);
    d.box(0.56, 0.48, 0.012, GLASS, m(0.385), 0.77, 0).box(0.7, 0.012, 0.01, SEAM, m(0.42), 0.68, -0.026);
    // Inner trim with map pocket, grab strap and lock bar.
    d.rbox(0.72, 0.6, 0.02, 0.02, surf(0x3f454c, 0.8), m(0.43), 0.07, 0.03).rbox(0.5, 0.2, 0.03, 0.015, surf(0x2c3136, 0.85), m(0.43), 0.14, 0.045).rbox(0.42, 0.14, 0.03, 0.015, surf(0x2c3136, 0.85), m(0.43), 0.46, 0.042).cyl(0.012, 0.012, 1.1, CHROME, m(0.075), 0.12, 0.04, undefined, 8);
    d.rbox(0.05, 0.16, 0.03, 0.01, CHROME, m(0.1), 0.42, -0.04); if (s > 0) d.rbox(0.42, 0.12, 0.012, 0.004, surf(0xd9dde0, 0.5), m(0.42), 0.2, -0.03);
    const o = mesh(d); o.position.set(s * 0.87, VAN.floorY - 0.02, -2.775); body.add(o); return o;
  });

  const wheels = addWheels(body, wheelGeometry(R, 0.25, 8, surf(0x8d949b, 0.35, 0.5), 0.05), R, 0.85, [[axles[0], true], [axles[1], false]]);
  const hk = new Kit(), tk = new Kit(), rk = new Kit(), dk = new Kit(), W = surf(0xffffff);
  for (const s of [-1, 1]) { hk.rbox(0.205, 0.205, 0.03, 0.028, W, s * 0.7, 0.827, 2.75); tk.rbox(0.09, 0.3, 0.03, 0.012, W, s * 0.925, 0.92, -2.775); rk.rbox(0.09, 0.09, 0.03, 0.012, W, s * 0.925, 0.82, -2.775); }
  dk.rbox(0.12, 0.018, 0.3, 0.006, W, 0, 1.985, -1.3);
  const [head, headM] = lampMesh(hk), [tail, tailM] = lampMesh(tk), [rev, revM] = lampMesh(rk), [dome, domeM] = lampMesh(dk); body.add(head, tail, rev, dome);
  const bay = new THREE.Group(); bay.position.set(-VAN_BAY.w / 2, VAN.floorY + 0.008, VAN.doorZ + 0.08); body.add(bay);
  const driver = driverFigure(0.42, 1.02, 0.86, 1); body.add(driver);
  const bm = beams(0.7, 0.93, 2.75); body.add(bm);
  return { group, body, doors, bay, wheels, wheelR: R, driver, lamps: { head: headM, tail: tailM, reverse: revM, dome: domeM }, headX: 0.7, headY: 0.93, headZ: 2.75, beams: bm };
}

// ---------------------------------------------------------------- sports car

export function buildSports(): VehicleModel {
  const PAINT = surf(0xb8141f, 0.16, 0.2), CARBON = surf(0x15171b, 0.35, 0.2), R = 0.345, axles = [1.32, -1.3];
  const top = curve([[-2.2, 0.8], [-2.08, 0.89], [-1.7, 0.9], [-0.72, 1.13], [-0.3, 1.16], [0.02, 1.13], [0.82, 0.8], [1.35, 0.7], [1.85, 0.58], [2.12, 0.5], [2.2, 0.44]]);
  const fender = curve([[-2.2, 0.78], [-1.95, 0.88], [-1.35, 0.92], [-0.7, 0.8], [0.2, 0.75], [0.85, 0.77], [1.32, 0.79], [1.75, 0.7], [2.1, 0.55], [2.2, 0.46]]);
  const width = curve([[-2.2, 0.88], [-2, 0.95], [-1.3, 0.985], [-0.55, 0.94], [0.45, 0.92], [1.3, 0.965], [1.8, 0.93], [2.08, 0.84], [2.2, 0.7]]), low = arches(0.15, R, 0.4, axles);
  const half = (z: number): HalfRing => {
    const h = top(z), s = fender(z), w = width(z), g = Math.max(0, h - s), k = Math.min(1, g / 0.3), c = 0.7 - k * 0.02, yb = low(z), y = (v: number) => Math.max(yb, Math.min(v, s - 0.01));
    return [[0, h], [c * 0.5, h - 0.006], [c * 0.8, h - 0.02 - 0.012 * k], [c * 0.93, h - 0.03 - g * 0.12], [c + 0.05 * k, Math.max(h - 0.05 - g * 0.55, s - 0.03 * (1 - k))], [c + 0.1, s - 0.015 + 0.015 * k], [w * 0.92, s], [w * 0.99, y(s - 0.06)], [w, y(s * 0.72)], [w * 0.975, y(0.42)], [w * 0.985, y(0.3)], [w * 0.95, yb]];
  };
  const L = new Loft(half, -2.2, 2.2), k = new Kit();
  L.skin(k, PAINT, 110, [0, 1, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 9, 10, 11]); L.cap(k, CARBON, 2.2, true); L.cap(k, CARBON, -2.2, false);
  L.patch(k, GLASS, 0.05, 0.76, -3.0, 3.0, 0.006, 12, 18); L.patch(k, GLASS, -1.5, -0.74, -2.6, 2.6, 0.006, 10, 14); for (let i = 0; i < 4; i++) L.patch(k, CARBON, -1.42 + i * 0.17, -1.35 + i * 0.17, -2.4, 2.4, 0.022, 2, 12);
  // Twin bonnet stripes and vents.
  for (const s of [-1, 1]) {
    L.patch(k, GLASS, -0.98, 0.5, s * 3.45, s * 4.85, 0.006, 16, 6); L.patch(k, CARBON, -0.32, -0.29, s * 3.4, s * 4.9, 0.009, 2, 6);
    L.patch(k, CARBON, 1.0, 1.42, s * 1.2, s * 2.2, 0.006, 6, 4); for (const z of [-0.55, 0.62]) L.patch(k, SEAM, z - 0.005, z + 0.005, s * 5, s * 10.4, 0.003, 1, 14); L.patch(k, SEAM, -0.55, 0.62, s * 10.36, s * 10.42, 0.003, 10, 1);
    // Side intake ahead of the rear wheel, sill, mirrors, handles.
    L.patch(k, CARBON, -0.92, -0.6, s * 7.6, s * 9.4, 0.004, 5, 5); k.rbox(0.06, 0.07, 1.75, 0.02, CARBON, s * 0.92, 0.11, 0).tube([[s * 0.86, 0.82, 0.55], [s * 0.98, 0.9, 0.56]], 0.014, CARBON, 4).rbox(0.17, 0.09, 0.12, 0.035, PAINT, s * 1.03, 0.87, 0.55).box(0.13, 0.06, 0.005, surf(0x8b98a3, 0.05, 0.6), s * 1.03, 0.885, 0.487).box(0.012, 0.018, 0.13, CHROME, s * 0.945, 0.66, -0.38);
    k.rbox(0.42, 0.13, 0.05, 0.02, DARK, s * 0.46, 0.2, 2.19); for (const z of axles) k.box(0.28, 0.36, 0.86, DARK, s * 0.72, 0.3, z);
    k.cyl(0.05, 0.055, 0.12, CHROME, s * 0.3, 0.2, -2.24, { rx: H }, 18).cyl(0.04, 0.04, 0.01, DARK, s * 0.3, 0.255, -2.3, { rx: H }, 14).cyl(0.05, 0.055, 0.12, CHROME, s * 0.44, 0.2, -2.24, { rx: H }, 18).cyl(0.04, 0.04, 0.01, DARK, s * 0.44, 0.255, -2.3, { rx: H }, 14).rbox(0.035, 0.2, 0.05, 0.01, CARBON, s * 0.6, 0.86, -2.02);
  }
  k.rbox(1.62, 0.028, 0.26, 0.012, CARBON, 0, 1.055, -2.04, { rx: 0.1 }).rbox(1.72, 0.04, 0.2, 0.015, CARBON, 0, 0.1, 2.14).rbox(1.6, 0.16, 0.1, 0.02, CARBON, 0, 0.14, -2.18); for (let i = -2; i <= 2; i++) k.box(0.012, 0.12, 0.2, CARBON, i * 0.16, 0.08, -2.2);
  k.rbox(0.42, 0.1, 0.01, 0.004, surf(0xd9dde0, 0.5), 0, 0.42, -2.215).add(new THREE.CircleGeometry(0.035, 18), surf(0xe6b23c, 0.25, 0.4, 0.1), 0, 0.565, 2.02, { rx: -1.1 }).box(1.4, 0.16, 3.9, DARK, 0, 0.14, 0).box(1.2, 0.3, 1.1, surf(0x2a1712, 0.7), 0, 0.3, -0.2);
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body); body.add(mesh(k));
  const wheels = addWheels(body, wheelGeometry(R, 0.27, 5, surf(0x3a3e44, 0.28, 0.6), 0.04), R, 0.835, [[axles[0], true], [axles[1], false]]);
  const hk = new Kit(), tk = new Kit(), rk = new Kit(), W = surf(0xffffff);
  for (const s of [-1, 1]) { L.patch(hk, W, 1.83, 2.05, s * 4.6, s * 6.1, 0.008, 5, 5); L.patch(hk, W, 1.62, 1.84, s * 5.9, s * 6.25, 0.008, 5, 2); tk.rbox(0.5, 0.045, 0.02, 0.01, W, s * 0.56, 0.68, -2.21).ring(0.055, 0.014, W, s * 0.62, 0.55, -2.21); rk.rbox(0.12, 0.03, 0.02, 0.008, W, s * 0.4, 0.55, -2.21); }
  const [head, headM] = lampMesh(hk), [tail, tailM] = lampMesh(tk), [rev, revM] = lampMesh(rk); body.add(head, tail, rev);
  const driver = driverFigure(0.35, 0.36, -0.22, 0.86); body.add(driver);
  const bm = beams(0.68, 0.6, 2.05); body.add(bm);
  return { group, body, doors: [], bay: null, wheels, wheelR: R, driver, lamps: { head: headM, tail: tailM, reverse: revM, dome: null }, headX: 0.68, headY: 0.6, headZ: 2.05, beams: bm };
}
