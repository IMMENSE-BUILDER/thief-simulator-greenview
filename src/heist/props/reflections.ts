import * as THREE from 'three';

/** Sky dome with a warm horizon, a few street lamps and window panes, so chrome, glass and paint have something to mirror. */
function surroundings(night: boolean): THREE.Scene {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { uNight: { value: night ? 1 : 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uNight; varying vec3 vP;
      void main(){ float h = vP.y;
        vec3 day = mix(vec3(0.86, 0.9, 0.95), vec3(0.3, 0.5, 0.82), smoothstep(0.0, 0.75, h));
        vec3 dark = mix(vec3(0.13, 0.15, 0.2), vec3(0.025, 0.04, 0.075), smoothstep(0.0, 0.6, h));
        vec3 ground = mix(vec3(0.22, 0.23, 0.2), vec3(0.018, 0.02, 0.022), uNight);
        gl_FragColor = vec4(mix(ground, mix(day, dark, uNight), smoothstep(-0.03, 0.05, h)), 1.0); }`,
  })));
  const card = (w: number, h: number, az: number, y: number, r: number, color: number, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(Math.sin(az) * r, y, Math.cos(az) * r); m.lookAt(0, y * 0.4, 0); scene.add(m);
  };
  // Roofs and trees break up the horizon; the bright cards are lamps and lit windows, or a bank of cloud by day.
  for (let i = 0; i < 9; i++) card(5 + (i % 3) * 2, 2.4 + (i % 4), i * 0.7, 1.1, 16, night ? 0x07090c : 0x39423a, 1);
  if (night) for (let i = 0; i < 6; i++) { card(1.5, 0.9, i * 1.05 + 0.3, 9.5, 11, 0xffc98a, 9); card(1.2, 1.1, i * 1.05 + 0.7, 2.2, 15, 0xffb978, 2.2); }
  else for (let i = 0; i < 4; i++) card(7, 2.6, i * 1.6 + 0.4, 9 + i, 13, 0xffffff, 1.9);
  return scene;
}

/** Two small prefiltered cubes, one per light condition. Built once. */
export function createReflections(renderer: THREE.WebGLRenderer): { day: THREE.Texture; night: THREE.Texture } {
  const pmrem = new THREE.PMREMGenerator(renderer), bake = (night: boolean) => {
    const s = surroundings(night), t = pmrem.fromScene(s, 0.015, 0.1, 60).texture;
    s.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    return t;
  };
  const out = { day: bake(false), night: bake(true) };
  pmrem.dispose();
  return out;
}
