import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 4;

/** Scene into a multisampled float buffer, a small bloom chain, then tone mapping, grading and night vision. */
export class Post {
  readonly target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  private mips: THREE.WebGLRenderTarget[] = [];
  private tri = new THREE.Mesh(new THREE.BufferGeometry());
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private out: THREE.ShaderMaterial;
  private size = new THREE.Vector2();

  constructor(private renderer: THREE.WebGLRenderer) {
    this.tri.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.tri.frustumCulled = false; this.scene.add(this.tri);
    const opts = { type: THREE.HalfFloatType, depthBuffer: false } as const; for (let i = 0; i < LEVELS; i++) this.mips.push(new THREE.WebGLRenderTarget(2, 2, opts));
    const mk = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    this.down = mk(`varying vec2 vUv; uniform sampler2D tex; uniform vec2 px; uniform float cut; void main(){ vec3 c = texture2D(tex, vUv).rgb * 4.0; c += texture2D(tex, vUv + px * vec2(-1.0, -1.0)).rgb + texture2D(tex, vUv + px * vec2(1.0, -1.0)).rgb + texture2D(tex, vUv + px * vec2(-1.0, 1.0)).rgb + texture2D(tex, vUv + px * vec2(1.0, 1.0)).rgb; c /= 8.0; if (cut > 0.0) { c = min(c, vec3(9.0)); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(cut, cut * 2.2, l); } gl_FragColor = vec4(c, 1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } });
    this.up = mk(`varying vec2 vUv; uniform sampler2D tex; uniform vec2 px; void main(){ vec3 c = vec3(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) c += texture2D(tex, vUv + px * vec2(float(i), float(j))).rgb * (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0); gl_FragColor = vec4(c / 16.0, 1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.out = mk(/* glsl */ `varying vec2 vUv; uniform sampler2D tex, glow; uniform float gain, nv, time, aspect, night;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(tex, vUv).rgb + texture2D(glow, vUv).rgb * gain; vec2 q = vUv - 0.5; float r = length(q * vec2(min(aspect, 1.6), 1.0));
        c *= 1.0 - smoothstep(0.42, 1.05, r) * mix(0.25, 0.5, night); float l0 = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l0), c, 1.08);
        if (nv > 0.001) { float l = 1.0 - exp(-l0 * 7.5); l += (h(floor(gl_FragCoord.xy / 1.5) + fract(time) * 61.0) - 0.5) * 0.11; l *= 0.93 + 0.07 * sin(gl_FragCoord.y * 1.7); vec3 g = vec3(0.13, 0.95, 0.34) * max(l, 0.0) * 1.25 + vec3(0.5, 0.75, 0.55) * smoothstep(0.75, 1.2, l) * 0.6; g *= 1.0 - smoothstep(0.44, 0.62, r); c = mix(c, g, nv); }
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (h(gl_FragCoord.xy + fract(time)) - 0.5) / 160.0;
      }`, { tex: { value: null }, glow: { value: null }, gain: { value: 0.34 }, nv: { value: 0 }, time: { value: 0 }, aspect: { value: 1 }, night: { value: 1 } }, { toneMapped: true });
  }
  /** Multisampling and bloom follow the graphics quality. */
  setQuality(samples: number, bloom: boolean) { if (this.target.samples !== samples) { this.target.samples = samples; this.target.dispose(); } this.bloom = bloom; }
  private bloom = true;
  resize() { this.renderer.getDrawingBufferSize(this.size); this.target.setSize(this.size.x, this.size.y); this.mips.forEach((m, i) => m.setSize(Math.max(2, this.size.x >> (i + 1)), Math.max(2, this.size.y >> (i + 1)))); this.out.uniforms.aspect.value = this.size.x / this.size.y; }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, clear = true) { this.tri.material = m; this.renderer.setRenderTarget(to); this.renderer.autoClear = clear; this.renderer.render(this.scene, this.cam); this.renderer.autoClear = true; }
  /** Compile and upload everything in the scene, including what is hidden or out of view, with the target the game renders to. */
  async warm(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer, hidden: THREE.Object3D[] = [], off: THREE.Object3D[] = [], culled: THREE.Object3D[] = [];
    // Lights that are off stay off: their number is part of every shader.
    const visit = (o: THREE.Object3D, shown: boolean) => {
      const light = (o as THREE.Light).isLight;
      if (light && !shown && o.visible) { o.visible = false; off.push(o); } else if (!light && !o.visible) { o.visible = true; hidden.push(o); }
      if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
      for (const c of o.children) visit(c, shown && c.visible);
    };
    visit(scene, scene.visible);
    r.setRenderTarget(this.target); const done = r.compileAsync(scene, camera); r.setRenderTarget(null);
    await done;
    this.render(scene, camera, 0, 0, 1);
    for (const o of hidden) o.visible = false; for (const o of off) o.visible = true; for (const o of culled) o.frustumCulled = true;
  }
  render(scene: THREE.Scene, camera: THREE.Camera, nv: number, time: number, night: number) {
    const r = this.renderer; r.setRenderTarget(this.target); r.render(scene, camera);
    let src: THREE.WebGLRenderTarget = this.target; if (this.bloom) this.mips.forEach((m, i) => { this.down.uniforms.tex.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.down.uniforms.cut.value = i ? 0 : 1.1; this.pass(this.down, m); src = m; });
    if (this.bloom) for (let i = LEVELS - 1; i > 0; i--) { this.up.uniforms.tex.value = this.mips[i].texture; this.up.uniforms.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); this.pass(this.up, this.mips[i - 1], false); }
    const u = this.out.uniforms; u.tex.value = this.target.texture; u.glow.value = this.mips[0].texture; u.gain.value = this.bloom ? 0.34 : 0; u.nv.value = nv; u.time.value = time % 97; u.night.value = night; this.pass(this.out, null);
  }
}
