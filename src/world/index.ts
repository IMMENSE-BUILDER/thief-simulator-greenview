import * as THREE from 'three';
import type { GameContext } from '../core/context';
import type { HouseId, Level, System, ViewService } from '../core/types';

/** Placeholder view: flat boxes from the collision model. Replaced by the world subsystem. */
export function createView(ctx: GameContext): ViewService & System & { render(): void } {
  const { scene, renderer, state } = ctx;
  scene.background = new THREE.Color(0x10161e);
  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x405040, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(30, 60, 20); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 120).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3c5a38 })); scene.add(ground);
  const mats = [new THREE.MeshStandardMaterial({ color: 0xb8b0a0 }), new THREE.MeshStandardMaterial({ color: 0x8ea0b8 })];
  const upper = new THREE.Group(); scene.add(upper);
  for (const b of ctx.world.boxes) {
    if (b.opening || b.y0 > 1) continue;
    const h = Math.min(b.y1, 1.2) - b.y0, m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, h, b.z1 - b.z0), mats[b.level]);
    m.position.set((b.x0 + b.x1) / 2, b.level * 3 + b.y0 + h / 2, (b.z0 + b.z1) / 2);
    (b.level ? upper : scene).add(m);
  }
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  let target = Math.PI / 4, az = target, zoom = 11, look = { x: 0, z: 0 };
  const cut = { houseId: null as HouseId | null, level: 0 as Level };
  const resize = () => { renderer.setSize(innerWidth, innerHeight); };
  addEventListener('resize', resize); resize();
  const ray = new THREE.Raycaster(), v = new THREE.Vector3();
  let backdrop: Parameters<ViewService['setBackdrop']>[0] = null;
  return {
    camera, cut,
    setBackdrop(b) { backdrop = b; },
    get azimuth() { return az; },
    rotate(d) { target += (d * Math.PI) / 2; },
    setLookAhead(o) { look = o ?? { x: 0, z: 0 }; },
    pick(cx, cy) {
      ray.setFromCamera(new THREE.Vector2((cx / innerWidth) * 2 - 1, 1 - (cy / innerHeight) * 2), camera);
      ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -state.player.level * 3), v);
      return { x: v.x, z: v.z, level: state.player.level };
    },
    project(x, y, z) { v.set(x, y, z).project(camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, visible: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 }; },
    add(o) { scene.add(o); }, setLevel() {}, remove(o) { scene.remove(o); }, shake() {},
    update(dt) {
      if (ctx.input.pressed('rotateL')) target += Math.PI / 2;
      if (ctx.input.pressed('rotateR')) target -= Math.PI / 2;
      az += (target - az) * (1 - Math.exp(-dt * 10));
      zoom = Math.min(30, Math.max(5, zoom * (1 + ctx.input.mouse.wheel * 0.001)));
      const p = state.player;
      const h = ctx.world.houseAt(p.x, p.z, p.level); cut.houseId = h?.id ?? null; cut.level = p.level;
      upper.visible = p.level === 1;
      const a = innerWidth / innerHeight;
      camera.left = -zoom * a; camera.right = zoom * a; camera.top = zoom; camera.bottom = -zoom; camera.updateProjectionMatrix();
      const c = Math.cos(Math.atan(Math.SQRT1_2)), s = Math.sin(Math.atan(Math.SQRT1_2));
      camera.position.set(p.x + look.x + Math.sin(az) * c * 120, p.y + s * 120, p.z + look.z + Math.cos(az) * c * 120);
      camera.lookAt(p.x + look.x, p.y, p.z + look.z);
    },
    render() { renderer.render(backdrop?.scene ?? scene, backdrop?.camera ?? camera); },
  };
}
