import * as THREE from 'three';
import { SHADOW_CACHE, SHADOW_IN, SHADOW_OUT } from './builder';

type Lamp = THREE.DirectionalLight | THREE.SpotLight;
interface Kept { light: Lamp; layers: number[]; map: THREE.WebGLRenderTarget | null; key: string; want: string }

/**
 * Keeps the static part of a light's shadow map between frames. A frame then only copies the kept depth and adds things
 * that move, instead of drawing the whole neighbourhood again. Lights that move themselves are drawn in full.
 */
export class ShadowCache {
  private kept: Kept[] = [];
  private copy: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private from = new THREE.ShaderMaterial({
    uniforms: { tex: { value: null as THREE.Texture | null } }, depthFunc: THREE.AlwaysDepth,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: '#include <packing>\nvarying vec2 vUv; uniform sampler2D tex; void main(){ vec4 d = texture2D(tex, vUv); gl_FragColor = d; gl_FragDepth = unpackRGBAToDepth(d); }',
  });
  /** Shadow maps rendered in the last frame, and how many of them redrew static geometry. */
  readonly passes = { total: 0, full: 0 };

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.copy = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); this.copy.name = 'shadow cache'; this.copy.frustumCulled = false; this.copy.castShadow = true; this.copy.customDepthMaterial = this.from as unknown as THREE.MeshDepthMaterial; this.copy.layers.set(SHADOW_CACHE);
    // First in the scene, so later casters are tested against the copied depth.
    scene.add(this.copy); scene.children.unshift(scene.children.pop()!);
    const map = renderer.shadowMap as THREE.WebGLShadowMap & { render(lights: THREE.Light[], scene: THREE.Scene, camera: THREE.Camera): void }, draw = map.render.bind(map);
    map.render = (lights, sc, camera) => {
      const mask = camera.layers.mask; this.passes.total = this.passes.full = 0;
      const pass = (l: Lamp, layers: number[]) => { camera.layers.mask = 0; for (const k of layers) camera.layers.enable(k); draw([l], sc, camera); this.passes.total++; };
      for (const light of lights as Lamp[]) {
        const s = light.shadow; if (!s.autoUpdate && !s.needsUpdate) continue;
        const k = this.kept.find((q) => q.light === light);
        if (!k) { pass(light, [0, SHADOW_OUT, SHADOW_IN]); this.passes.full++; continue; }
        if (k.key !== k.want || !k.map) { const spare = k.map; pass(light, k.layers); this.passes.full++; k.map = s.map as THREE.WebGLRenderTarget; s.map = spare; k.key = k.want; }
        this.from.uniforms.tex.value = k.map.texture; this.from.uniformsNeedUpdate = true; pass(light, [0, SHADOW_CACHE]);
      }
      camera.layers.mask = mask;
    };
  }
  /** Start keeping the static shadows of a light. */
  keep(light: Lamp, indoors: boolean) { this.kept.push({ light, layers: indoors ? [SHADOW_OUT, SHADOW_IN] : [SHADOW_OUT], map: null, key: '', want: '-' }); }
  /** Name the current state of a light's static casters; a new name redraws them once. */
  state(light: Lamp, key: string) { const k = this.kept.find((q) => q.light === light); if (k) k.want = key; }
  resize(light: Lamp, size: number) {
    const s = light.shadow; if (s.mapSize.x === size) return; s.mapSize.set(size, size); (s.map as THREE.WebGLRenderTarget | null)?.dispose(); s.map = null; const k = this.kept.find((q) => q.light === light); if (k) { k.map?.dispose(); k.map = null; k.key = ''; }
  }
}
