import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mulberry } from '../../audio/dsp';
import type { GearId, HeldItem } from '../../core/types';
import { ITEMS } from '../../data/items';
import { itemGeometry, propScale, variantOf } from '../../heist/props/items';
import { buildSports, buildVan, heistMaterial } from '../../heist/vehicles/models';
import { box, M, mesh, orb, tube } from './props';
import * as T from './textures';

export type Station = 'title' | 'debrief' | 'pawn' | 'contracts' | 'gear' | 'stash' | 'leave';
/** Camera position, look-at point and how far the subject is pushed left to clear the panel (share of the width). */
const SHOTS: Record<Station, { from: [number, number, number]; to: [number, number, number]; shift: number; fov: number }> = {
  title: { from: [-4.4, 1.7, 1.1], to: [8, 1.35, 0.25], shift: -0.13, fov: 42 },
  debrief: { from: [-0.6, 2.35, 4.1], to: [-1.6, 1, -4], shift: 0.23, fov: 46 },
  pawn: { from: [-2.1, 2.05, 0], to: [-2.45, 1.15, -4.2], shift: 0.2, fov: 40 },
  contracts: { from: [1.75, 1.75, -0.5], to: [1.6, 1.72, -4.4], shift: 0.23, fov: 38 },
  gear: { from: [-2.6, 2.1, 0.5], to: [-3.05, 1.75, -4.4], shift: 0.2, fov: 38 },
  stash: { from: [-1.9, 1.75, 1.5], to: [-6, 1.35, 1.2], shift: 0.23, fov: 44 },
  leave: { from: [-1.4, 1.75, 0.2], to: [8, 1.35, 0.2], shift: 0.23, fov: 46 },
};

/** The lock-up: one lit workshop with an open roller door onto a night street. Rendered as the backdrop of the title and the hideout. */
export function createHideoutScene(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(44, 1, 0.05, 160);
  scene.background = new THREE.Color(0x05080d); scene.fog = new THREE.Fog(0x0d1420, 26, 90);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(new RoomEnvironment(), 0.04); scene.environment = env.texture; scene.environmentIntensity = 0.3; pm.dispose();
  const X0 = -6, X1 = 8, Z0 = -4.5, Z1 = 4.5, H = 3.7, D0 = -3.1, D1 = 3.7, DH = 3;

  // ---- shell
  const floorTex = T.concreteFloor(); for (const t of [floorTex.map, floorTex.rough]) t.repeat.set(3, 2);
  const floor = mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorTex.map, roughnessMap: floorTex.rough, roughness: 0.9, bumpMap: floorTex.map, bumpScale: 0.6, envMapIntensity: 1.9 }), (X0 + X1) / 2, 0, 0); floor.castShadow = false; scene.add(floor);
  const wallTex = T.blockWall(), wall = (w: number, h: number, x: number, y: number, z: number, ry: number) => { const t = wallTex.clone(); t.repeat.set(w / 3.2, h / 1.6); const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 1.6, roughness: 0.93 }), x, y, z); m.rotation.y = ry; m.castShadow = false; scene.add(m); };
  wall(X1 - X0, H, (X0 + X1) / 2, H / 2, Z0, 0); wall(X1 - X0, H, (X0 + X1) / 2, H / 2, Z1, Math.PI); wall(Z1 - Z0, H, X0, H / 2, 0, Math.PI / 2);
  wall(D0 - Z0, H, X1, H / 2, (D0 + Z0) / 2, -Math.PI / 2); wall(Z1 - D1, H, X1, H / 2, (D1 + Z1) / 2, -Math.PI / 2); wall(D1 - D0, H - DH, X1, (H + DH) / 2, (D0 + D1) / 2, -Math.PI / 2);
  const ceil = mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x24282b, roughness: 1 }), (X0 + X1) / 2, H, 0); ceil.castShadow = false; scene.add(ceil);
  for (let x = X0 + 1; x < X1; x += 2) scene.add(box(0.12, 0.22, Z1 - Z0, M.darkSteel, x, H - 0.11, 0));
  scene.add(box(X1 - X0, 0.09, 0.09, M.steel, 1, 3.2, Z0 + 0.1), tube(0.035, 3.2, M.steel, -5.8, 1.6, Z0 + 0.12));
  // Painted dado with a worn edge, a kerb where wall meets floor, and conduit down to the bench.
  const dado = new THREE.MeshStandardMaterial({ map: T.dado(), transparent: true, roughness: 0.55, depthWrite: false });
  for (const [w, x, z, ry] of [[X1 - X0, (X0 + X1) / 2, Z0 + 0.012, 0], [X1 - X0, (X0 + X1) / 2, Z1 - 0.012, Math.PI], [Z1 - Z0, X0 + 0.012, 0, Math.PI / 2]]) { const m = dado.clone(); m.map = dado.map!.clone(); m.map.repeat.set(w / 4, 1); const q = mesh(new THREE.PlaneGeometry(w, 1.25), m, x, 0.625, z); q.rotation.y = ry; q.castShadow = false; scene.add(q); }
  scene.add(box(X1 - X0, 0.09, 0.05, M.darkSteel, (X0 + X1) / 2, 0.045, Z0 + 0.03), box(0.05, 0.09, Z1 - Z0, M.darkSteel, X0 + 0.03, 0.045, 0), tube(0.016, 2.1, M.steel, -0.55, 2.15, Z0 + 0.05), box(0.1, 0.14, 0.05, M.steel, -0.55, 1.12, Z0 + 0.05));
  /** Soft contact shadow: grounds what the few real shadow maps do not reach. */
  const shade = T.glow(), ground = (x: number, z: number, w: number, d: number, o = 0.75) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, map: shade, transparent: true, opacity: o, depthWrite: false })); m.position.set(x, 0.006 + scene.children.length * 1e-6, z); scene.add(m); };
  ground(4.4, 2.55, 7.6, 3.6, 0.95); ground(4.4, 2.55, 6.2, 2.6, 0.9); ground(-2.75, Z0 + 0.5, 5.6, 2, 0.8); ground(X0 + 0.4, 1.2, 1.9, 7.4, 0.8); ground(3.9, -3.95, 3.6, 1.8); ground(6.1, -3.7, 2.4, 1.6); ground(-2.6, -2.9, 0.9, 0.9, 0.7);
  // Roller door, part-way up.
  const slat = new THREE.BoxGeometry(0.05, 0.1, D1 - D0), slats = new THREE.InstancedMesh(slat, new THREE.MeshStandardMaterial({ color: 0x5a656c, roughness: 0.45, metalness: 0.7 }), 7), mat4 = new THREE.Matrix4();
  for (let i = 0; i < 7; i++) slats.setMatrixAt(i, mat4.makeTranslation(X1 - 0.02, DH - 0.04 - i * 0.105, (D0 + D1) / 2)); slats.castShadow = true; scene.add(slats);
  const roll = tube(0.2, D1 - D0 + 0.2, M.darkSteel, X1 - 0.24, DH + 0.22, (D0 + D1) / 2); roll.rotation.x = Math.PI / 2; scene.add(roll);
  for (const z of [D0, D1]) scene.add(box(0.1, DH, 0.12, M.darkSteel, X1 - 0.03, DH / 2, z));

  // ---- street outside
  const wet = mesh(new THREE.PlaneGeometry(70, 90).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b2229, roughnessMap: floorTex.rough, roughness: 0.75, metalness: 0.1, envMapIntensity: 1.4 }), X1 + 35, -0.02, 0); wet.castShadow = false; scene.add(wet);
  scene.add(box(2.2, 0.14, 90, M.darkSteel, X1 + 13, 0.05, 0));
  const sky = mesh(new THREE.PlaneGeometry(190, 62), new THREE.MeshBasicMaterial({ map: T.nightSky(), fog: false }), X1 + 66, 22, 0); sky.rotation.y = -Math.PI / 2; sky.castShadow = false; scene.add(sky);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x141a21, roughness: 0.95 }), roofShape = new THREE.Shape([new THREE.Vector2(-5.4, 0), new THREE.Vector2(5.4, 0), new THREE.Vector2(0, 3.4)]), roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 7, bevelEnabled: false });
  for (let i = 0; i < 6; i++) { const z = -33 + i * 12.6, tex = T.houseFront(40 + i), m = mesh(new THREE.PlaneGeometry(9.8, 6), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.85, roughness: 1 }), X1 + 19 + (i % 2) * 2, 3, z); m.rotation.y = -Math.PI / 2; m.castShadow = false; const roof = mesh(roofGeo, roofMat, m.position.x - 0.2, 5.9, z); roof.rotation.y = Math.PI / 2; roof.castShadow = false; scene.add(m, roof); }
  const glowTex = T.glow(), glow = (x: number, y: number, z: number, s: number, color: number, o: number) => { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, opacity: o, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); q.position.set(x, y, z); q.scale.setScalar(s); scene.add(q); return q; };
  for (const z of [-15, -1.2, 13]) { scene.add(tube(0.07, 5, M.black, X1 + 11.6, 2.5, z), box(1.2, 0.07, 0.1, M.black, X1 + 11.1, 5, z), box(0.5, 0.07, 0.2, M.bulb, X1 + 10.6, 4.94, z)); glow(X1 + 10.6, 4.9, z, 5, 0xffb765, 0.7); glow(X1 + 10.6, 0.1, z, 7, 0xff9d45, 0.16); }
  const lamp = new THREE.PointLight(0xffb566, 150, 34, 2); lamp.position.set(X1 + 10.4, 4.7, -1.2); scene.add(lamp);
  const moon = new THREE.SpotLight(0x8fb2ee, 520, 30, 0.42, 0.7, 2); moon.position.set(X1 + 13, 8, 5); moon.target.position.set(X1 - 4, 0, 0.2); scene.add(moon, moon.target);

  // ---- workbench, pegboard, corkboard, shelves
  const benchTop = new THREE.MeshStandardMaterial({ map: T.wood([132, 92, 58], 19), roughness: 0.62 }), bx = -2.75;
  scene.add(box(4.2, 0.09, 0.85, benchTop, bx, 0.93, Z0 + 0.48), box(4.1, 0.06, 0.7, benchTop, bx, 0.3, Z0 + 0.45));
  for (const x of [-2, 2]) for (const z of [0.13, 0.82]) scene.add(box(0.1, 0.9, 0.1, M.darkSteel, bx + x, 0.45, Z0 + z));
  const peg = mesh(new THREE.PlaneGeometry(4.2, 1.45), new THREE.MeshStandardMaterial({ map: (() => { const t = T.pegboard(); t.repeat.set(3, 1); return t; })(), roughness: 0.85 }), bx, 2, Z0 + 0.03); peg.castShadow = false; scene.add(peg);
  const board = new THREE.Group(); board.position.set(1.6, 1.85, Z0 + 0.04);
  board.add(mesh(new THREE.PlaneGeometry(3.1, 1.8), new THREE.MeshStandardMaterial({ map: T.corkboard(), roughness: 0.95 }), 0, 0, 0.012)); for (const [w, h, x, y] of [[3.24, 0.07, 0, 0.93], [3.24, 0.07, 0, -0.93], [0.07, 1.86, 1.585, 0], [0.07, 1.86, -1.585, 0]]) board.add(box(w, h, 0.06, M.wood, x, y, 0.02)); scene.add(board);
  // Pawn corner: scale, loupe lamp, ledger, cash.
  const b = new THREE.Group(); b.position.set(bx, 0.975, Z0 + 0.45); scene.add(b);
  b.add(box(0.34, 0.07, 0.24, M.darkSteel, 0.35, 0.035, 0.02), tube(0.12, 0.015, M.steel, 0.35, 0.09, 0.02), box(0.18, 0.05, 0.02, new THREE.MeshStandardMaterial({ color: 0x0d1a12, emissive: 0x2c8a4c, emissiveIntensity: 0.9 }), 0.35, 0.04, 0.145), box(0.42, 0.02, 0.3, M.leather, -0.32, 0.01, 0.08), box(0.38, 0.012, 0.27, M.paper, -0.32, 0.026, 0.08), tube(0.045, 0.1, M.red, -0.85, 0.05, 0.16), tube(0.038, 0.012, M.leather, -0.85, 0.098, 0.16));
  for (let i = 0; i < 7; i++) b.add(box(0.17, 0.028, 0.08, M.cash, 0.82 + (i % 2) * 0.19, 0.014 + Math.floor(i / 2) * 0.03, 0.1 + (i % 3) * 0.006));
  const radio = new THREE.Group(); radio.position.set(-1.6, 0, -0.12); radio.add(box(0.42, 0.24, 0.14, M.red, 0, 0.12), box(0.17, 0.16, 0.01, M.black, -0.09, 0.12, 0.075), box(0.15, 0.05, 0.01, new THREE.MeshStandardMaterial({ color: 0xffd7a0, emissive: 0xc88030, emissiveIntensity: 1.2 }), 0.1, 0.17, 0.075), tube(0.03, 0.02, M.steel, 0.1, 0.08, 0.08), tube(0.004, 0.42, M.steel, 0.18, 0.42, 0)); b.add(radio);
  // Tools on the pegboard; the ones the player owns appear with the gear.
  const tools = new THREE.Group(); tools.position.set(bx, 2, Z0 + 0.07); scene.add(tools);
  const bar = (x: number, y: number, w: number, h: number, mat: THREE.Material, r = 0) => { const m = box(w, h, 0.03, mat, x, y, 0.02); m.rotation.z = r; return m; }, hang: Partial<Record<GearId, THREE.Object3D>> = {}, add = (id: GearId, ...m: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...m); hang[id] = g; tools.add(g); };
  const lay = (m: THREE.Mesh) => { m.rotation.x = Math.PI / 2; return m; };
  add('crowbar', bar(-1.85, 0, 0.035, 0.82, M.red), bar(-1.81, 0.41, 0.12, 0.035, M.red, 0.5), bar(-1.86, -0.42, 0.05, 0.05, M.steel));
  add('lockpick_basic', ...[0, 1, 2].map((i) => bar(-1.55 + i * 0.07, 0.38, 0.012, 0.2, M.steel)), bar(-1.48, 0.28, 0.2, 0.06, M.leather)); add('lockpick_pro', ...[0, 1, 2, 3, 4].map((i) => bar(-1.58 + i * 0.05, 0.03, 0.01, 0.22, M.steel)), bar(-1.48, -0.08, 0.28, 0.08, M.black));
  add('flashlight', bar(-1.12, 0.3, 0.05, 0.26, M.black), bar(-1.12, 0.46, 0.08, 0.07, M.darkSteel)); add('glasscutter', bar(-0.88, 0.3, 0.03, 0.2, M.wood), bar(-0.88, 0.42, 0.07, 0.05, M.steel), lay(tube(0.035, 0.02, M.steel, -0.88, 0.48, 0.03)));
  add('binoculars', lay(tube(0.055, 0.14, M.black, -0.58, 0.34, 0.08)), lay(tube(0.055, 0.14, M.black, -0.44, 0.34, 0.08)), bar(-0.51, 0.36, 0.1, 0.05, M.darkSteel)); add('stethoscope', mesh(new THREE.TorusGeometry(0.12, 0.012, 8, 28), M.black, -0.12, 0.38, 0.02), lay(tube(0.045, 0.03, M.steel, -0.12, 0.2, 0.03)));
  add('hackdevice', bar(0.25, 0.32, 0.18, 0.3, M.darkSteel), bar(0.25, 0.38, 0.14, 0.1, new THREE.MeshStandardMaterial({ color: 0x0b2a33, emissive: 0x2a93ad, emissiveIntensity: 0.7 }))); add('jammer', bar(0.62, 0.28, 0.15, 0.24, M.black), bar(0.62, 0.48, 0.012, 0.18, M.steel), orb(0.018, M.red, 0.62, 0.28, 0.045)); add('nightvision', lay(tube(0.05, 0.13, M.darkSteel, 0.94, 0.33, 0.07)), lay(tube(0.05, 0.13, M.darkSteel, 1.08, 0.33, 0.07)), bar(1.01, 0.42, 0.3, 0.05, M.black));
  tools.add(...[0, 1, 2, 3, 4, 5].map((i) => bar(1.4 + i * 0.1, 0.28 - i * 0.025, 0.032, 0.42 - i * 0.05, M.steel)), bar(-0.75, -0.3, 0.6, 0.12, M.steel), bar(-1.1, -0.3, 0.14, 0.17, M.wood), bar(0.4, -0.3, 0.035, 0.4, M.wood), bar(0.4, -0.1, 0.18, 0.07, M.darkSteel), bar(0.75, -0.3, 0.04, 0.34, M.blue), bar(0.92, -0.32, 0.04, 0.3, M.red));
  const packs = new THREE.Group(); packs.position.set(-0.35, 0, Z0 + 0.55); scene.add(packs); 
  const bag = (h: number, mat: THREE.Material) => {
    const g = new THREE.Group(), shell = new RoundedBoxGeometry(1, 1, 1, 6, 0.28), pocket = new RoundedBoxGeometry(1, 1, 1, 5, 0.22), loop = new THREE.TorusGeometry(0.055, 0.012, 8, 18, Math.PI);
    g.add(mesh(shell, mat, 0, h * 0.5, 0, 0.36, h, 0.24), mesh(pocket, mat, 0, h * 0.3, 0.13, 0.28, h * 0.42, 0.12), mesh(loop, M.rubber, 0, h * 0.98, -0.04), box(0.23, 0.012, 0.01, M.steel, 0, h * 0.45, 0.19), box(0.29, 0.012, 0.01, M.steel, 0, h * 0.72, 0.121));
    for (const x of [-0.1, 0.1]) g.add(box(0.026, h * 0.3, 0.012, M.rubber, x, h * 0.7, 0.122), box(0.032, 0.03, 0.016, M.steel, x, h * 0.57, 0.126));
    for (const x of [-0.185, 0.185]) g.add(mesh(pocket, mat, x, h * 0.26, 0, 0.07, h * 0.34, 0.17));
    g.rotation.x = -0.09; return g;
  };
  const bag2 = bag(0.55, M.blue), bag3 = bag(0.78, M.black); bag3.position.x = 0.42; packs.add(bag2, bag3); hang.backpack_2 = bag2; hang.backpack_3 = bag3;
  const shoes = new THREE.Group(); for (const x of [0, 0.15]) shoes.add(box(0.1, 0.07, 0.28, M.black, x, 0.065, 0), box(0.1, 0.03, 0.29, M.paper, x, 0.015, 0), box(0.09, 0.07, 0.12, M.black, x, 0.12, -0.07)); shoes.position.set(-4.4, 0.33, Z0 + 0.45); scene.add(shoes); hang.sneakers = shoes;

  const shelfWood = new THREE.MeshStandardMaterial({ map: T.wood([112, 88, 62], 23), roughness: 0.75 }), LEVELS = [0.28, 0.98, 1.68, 2.38], shelfZ = [-1.6, 4];
  for (const y of LEVELS) scene.add(box(0.62, 0.05, shelfZ[1] - shelfZ[0], shelfWood, X0 + 0.36, y, (shelfZ[0] + shelfZ[1]) / 2));
  for (const z of [shelfZ[0], 0.25, 2.1, shelfZ[1]]) for (const x of [0.06, 0.66]) scene.add(box(0.05, 2.75, 0.05, M.darkSteel, X0 + x, 1.37, z));
  const r = mulberry(77);
  for (let i = 0; i < 7; i++) { const s = 0.24 + r() * 0.16; scene.add(box(0.42, s, 0.45, M.card, X0 + 0.36, LEVELS[3] + s / 2 + 0.025, -1.2 + i * 0.78)); }
  // Floor clutter.
  for (let i = 0; i < 3; i++) { const t = mesh(new THREE.TorusGeometry(0.27, 0.11, 12, 28), M.rubber, 5.6, 0.11 + i * 0.21, -3.6); t.rotation.x = Math.PI / 2; scene.add(t); }
  scene.add(box(0.75, 0.62, 0.62, M.card, 4.2, 0.31, -3.9), box(0.6, 0.45, 0.5, M.card, 4.25, 0.85, -3.92), tube(0.29, 0.86, M.blue, 6.7, 0.43, -3.8), box(0.5, 0.9, 0.55, M.red, 3.3, 0.45, -4.1)); for (let i = 0; i < 4; i++) scene.add(box(0.44, 0.02, 0.01, M.steel, 3.3, 0.18 + i * 0.2, -3.82));
  // The same van the player drives, backed in with its doors open, and the sports car once it has been brought home.
  const ride = buildVan(); ride.group.position.set(4.4, 0, 2.55); ride.group.rotation.y = Math.PI / 2; ride.doors[0].rotation.y = -1.86; ride.doors[1].rotation.y = 1.8; ride.driver.visible = false; ride.beams.visible = false; ride.lamps.dome?.color.setHex(0xffe2b0).multiplyScalar(2.2); scene.add(ride.group);
  const cargoLight = new THREE.PointLight(0xffd9a0, 5, 4.5, 1.6); cargoLight.position.set(2.5, 1.85, 2.55); scene.add(cargoLight);
  let coupe: THREE.Group | null = null;
  const stool = new THREE.Group(); stool.add(tube(0.2, 0.06, M.leather, 0, 0.66), tube(0.03, 0.62, M.steel, 0, 0.33), tube(0.22, 0.03, M.steel, 0, 0.02)); stool.position.set(-2.6, 0, -2.9); scene.add(stool);

  // ---- lights
  const pendant = (x: number, z: number, power: number, shadow: boolean) => {
    const shade = mesh(new THREE.ConeGeometry(0.3, 0.24, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x27443c, roughness: 0.4, metalness: 0.4, side: THREE.DoubleSide }), x, 2.62, z); shade.castShadow = false;
    scene.add(shade, orb(0.055, M.bulb, x, 2.55, z), tube(0.008, H - 2.7, M.black, x, (H + 2.72) / 2, z)); scene.children.at(-2)!.castShadow = false;
    const l = new THREE.SpotLight(0xffc98a, power * 2.4, 11, 1.12, 0.55, 1.7); l.position.set(x, 2.56, z); l.target.position.set(x, 0, z - 0.25); scene.add(l, l.target);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 0.2; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.radius = 5; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; }
    glow(x, 2.53, z, 0.9, 0xffc27a, 0.55);
    const c = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.9, 40, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float h; varying vec3 n; varying vec3 e; void main(){ h = uv.y; vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix * normal; e = -p.xyz; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float h; varying vec3 n; varying vec3 e; void main(){ float f = pow(abs(dot(normalize(n), normalize(e))), 1.6); gl_FragColor = vec4(1., .78, .5, 1.) * f * h * h * .055; }' })); c.position.set(x, 1.62, z); scene.add(c);
    return l;
  };
  const main = pendant(-2.5, -3.35, 32, true), second = pendant(1.6, -2.35, 24, false);
  const shelfLamp = pendant(-4.35, 1.3, 13, true); pendant(0.7, 1.7, 30, false);
  const fill = new THREE.HemisphereLight(0x6f8db0, 0x3a2f24, 0.8); scene.add(fill);

  // ---- live parts
  const shelf = new THREE.Group(); scene.add(shelf);
  const goal = { pos: new THREE.Vector3(), to: new THREE.Vector3(), shift: 0, fov: 44 }, now = { pos: new THREE.Vector3(), to: new THREE.Vector3(), shift: 0, fov: 44 };
  let time = 0, station: Station = 'title', key = '';
  const set = (s: Station, snap = false) => { station = s; const q = SHOTS[s]; goal.pos.set(...q.from); goal.to.set(...q.to); goal.shift = q.shift; goal.fov = q.fov; if (snap) { now.pos.copy(goal.pos); now.to.copy(goal.to); now.shift = goal.shift; now.fov = goal.fov; } };
  set('title', true);
  return {
    scene, camera, set,
    get station() { return station; },
    /** Put the real stash on the shelves and the real gear on the board. */
    sync(stash: readonly HeldItem[], gear: readonly GearId[]) {
      const k = `${stash.map((i) => i.uid).join()}|${gear.join()}`;
      if (k === key) return;
      key = k;
      for (const id in hang) hang[id as GearId]!.visible = gear.includes(id as GearId);
      shelf.clear();
      if (stash.some((i) => i.item === 'sports_car')) { if (!coupe) { const c = buildSports(); c.driver.visible = false; c.beams.visible = false; c.group.position.set(4.6, 0, -1.35); c.group.rotation.y = Math.PI / 2; scene.add(c.group); coupe = c.group; } coupe.visible = true; } else if (coupe) coupe.visible = false;
      const at = [0, 1, 2].map(() => shelfZ[0] + 0.2);
      for (const i of [...stash].sort((a, b) => ITEMS[b.item].size[0] - ITEMS[a.item].size[0])) {
        if (i.item === 'sports_car') continue;
        const seed = i.lootId ?? i.uid, size = propScale(i.item), [w, h] = ITEMS[i.item].size.map((n) => n * size), wide = Math.max(w, 0.17), row = h > 0.66 ? -1 : at.findIndex((z) => z + wide < shelfZ[1] - 0.1), p = mesh(itemGeometry(i.item, variantOf(seed)), heistMaterial(), 0, 0, 0); p.scale.setScalar(size);
        if (row < 0) { const n = shelf.children.filter((c) => c.userData.floor).length; if (n > 9) continue; p.userData.floor = true; p.position.set(X0 + 1 + (n % 3) * 0.13, 0, -1.2 + n * 0.5); p.rotation.y = Math.PI / 2; } else { p.position.set(X0 + 0.42, LEVELS[[1, 2, 0][row]] + 0.026, at[row] + wide / 2); p.rotation.y = Math.PI / 2; at[row] += wide + 0.07; }
        shelf.add(p);
      }
      main.shadow.needsUpdate = true; shelfLamp.shadow.needsUpdate = true;
    },
    update(dt: number, w: number, h: number) {
      time += dt;
      const k = 1 - Math.exp(-dt * 3.2);
      now.pos.lerp(goal.pos, k); now.to.lerp(goal.to, k); now.shift += (goal.shift - now.shift) * k; now.fov += (goal.fov - now.fov) * k;
      camera.position.copy(now.pos); camera.position.x += Math.sin(time * 0.13) * 0.07; camera.position.y += Math.sin(time * 0.19) * 0.03;
      camera.lookAt(now.to);
      camera.aspect = w / h; camera.fov = now.fov * (w / h < 1.5 ? 1.12 : 1);
      if (Math.abs(now.shift) > 0.002) camera.setViewOffset(w, h, now.shift * w, 0, w, h); else camera.clearViewOffset();
      camera.updateProjectionMatrix();
      const flick = Math.sin(time * 31) * Math.sin(time * 2.3) > 0.93 ? 0.72 : 1;
      second.intensity = 82 * flick;
    },
  };
}
