import * as THREE from 'three';
import { makeLeaves, makeMacro, makeSet, makeSigns, makeSoft, PATTERNS, type PatternId } from './textures';
import type { RoomTable, Slots } from './slots';

/** Lights of ours that only exist to light dynamic objects carry this decay; world surfaces are lit from tables instead. */
export const POOL_DECAY = 1.5;
export const EXT_LIGHTS = 8;

export type MatId =
  | 'brick' | 'siding' | 'stone' | 'stucco' | 'shingle' | 'barreltile' | 'slate' | 'asphalt' | 'concrete' | 'slab' | 'lawn' | 'gravel' | 'dirt'
  | 'hardwood' | 'wood' | 'boards' | 'carpet' | 'tile' | 'marble' | 'plaster' | 'fabric' | 'leather' | 'metal' | 'bark'
  | 'paint' | 'gloss' | 'chrome' | 'glass' | 'pane' | 'water' | 'lamp' | 'led' | 'leaf' | 'needle' | 'blade' | 'sign';

interface MatSpec {
  tex?: PatternId; /** Metres covered by one texture tile. */ size?: number; bump?: number; rough?: number; metal?: number;
  defs?: string[]; opacity?: number; env?: number; noShadow?: boolean;
}
const SPECS: Record<MatId, MatSpec> = {
  brick: { tex: 'brick', size: 1.8, bump: 2.6 }, siding: { tex: 'siding', size: 1.5, bump: 5 }, stone: { tex: 'stone', size: 2.6, bump: 4 }, stucco: { tex: 'stucco', size: 2, bump: 3 },
  shingle: { tex: 'shingle', size: 2.4, bump: 4 }, barreltile: { tex: 'barreltile', size: 2, bump: 5 }, slate: { tex: 'slate', size: 2.4, bump: 4 },
  asphalt: { tex: 'asphalt', size: 5, bump: 1.6, defs: ['WET', 'MACRO'] }, concrete: { tex: 'concrete', size: 3, bump: 1.6, defs: ['WET', 'MACRO'] }, slab: { tex: 'slab', size: 1.6, bump: 2.2, defs: ['WET', 'MACRO'] },
  lawn: { tex: 'lawn', size: 3, bump: 3, defs: ['LAWN', 'MACRO'] }, gravel: { tex: 'gravel', size: 1.7, bump: 3.4, defs: ['MACRO'] }, dirt: { tex: 'dirt', size: 1.6, bump: 3, defs: ['MACRO'] },
  hardwood: { tex: 'hardwood', size: 1.7, bump: 1.4 }, wood: { tex: 'wood', size: 1.1, bump: 1.2 }, boards: { tex: 'boards', size: 1.12, bump: 3 },
  carpet: { tex: 'carpet', size: 1.3, bump: 2 }, tile: { tex: 'tile', size: 1.8, bump: 2.4 }, marble: { tex: 'marble', size: 1.7, bump: 0 }, plaster: { tex: 'plaster', size: 2.4, bump: 1.2 },
  fabric: { tex: 'fabric', size: 0.55, bump: 1.6 }, leather: { tex: 'leather', size: 0.6, bump: 2 }, metal: { tex: 'metal', size: 1.1, bump: 0.8, metal: 0.75, env: 1.3 }, bark: { tex: 'bark', size: 0.8, bump: 4 },
  paint: { rough: 0.62 }, gloss: { rough: 0.2, env: 1.4 }, chrome: { rough: 0.14, metal: 1, env: 1.8 },
  glass: { rough: 0.05, opacity: 0.2, env: 2.2, noShadow: true }, pane: { rough: 0.05, opacity: 0.34, env: 2.4, noShadow: true, defs: ['PANE'] },
  water: { rough: 0.06, opacity: 0.82, env: 2.4, noShadow: true, defs: ['WATER'] },
  lamp: { rough: 0.7, defs: ['LAMP'], noShadow: true }, led: { rough: 0.4, defs: ['LED'], noShadow: true },
  leaf: { rough: 0.85, defs: ['FOLIAGE'] }, needle: { rough: 0.9, defs: ['FOLIAGE'] }, blade: { rough: 0.9, defs: ['FOLIAGE'], noShadow: true }, sign: { rough: 0.6, noShadow: true },
};
export const TILE_SIZE = Object.fromEntries(Object.entries(SPECS).map(([k, s]) => [k, s.size ?? 1])) as Record<MatId, number>;
export const GRAINED = new Set<MatId>(['wood', 'metal']);

/** Uniforms shared by every world material; written once a frame. */
export function makeUniforms(slots: Slots, rooms: RoomTable) {
  return {
    uSlots: { value: slots.texture }, uRooms: { value: rooms.texture }, uMacro: { value: makeMacro() as THREE.Texture | null }, uTime: { value: 0 },
    uPlayer: { value: new THREE.Vector3() }, uCamDir: { value: new THREE.Vector2(0.7, 0.7) },
    /** Radius of the see-through circle around the player and how far it has opened (0-1). */
    uHole: { value: new THREE.Vector2(1.2, 0) },
    uExtPos: { value: Array.from({ length: EXT_LIGHTS }, () => new THREE.Vector4(0, 0, 0, 1)) }, uExtCol: { value: Array.from({ length: EXT_LIGHTS }, () => new THREE.Vector3()) },
    uIndoor: { value: 1 }, uHero: { value: new THREE.Vector2(-1, 0) }, uWet: { value: 1 }, uCapColor: { value: new THREE.Color(0.1, 0.1, 0.1) },
    uHaze: { value: new THREE.Color(0x0a0f16) }, uPane: { value: 1 }, uNight: { value: 1 },
  };
}
export type WorldUniforms = ReturnType<typeof makeUniforms>;

const VERT_DECL = /* glsl */ `
attribute vec2 aMeta;
uniform sampler2D uSlots; uniform sampler2D uRooms; uniform float uTime;
varying vec3 vWPos; varying vec2 vCut; varying vec4 vRoomPos; varying vec4 vRoomCol; varying float vGlow; varying float vRoomIdx;
vec3 slotRot(vec3 p, float a, float ax) {
  float s = sin(a), c = cos(a);
  if (ax < 0.5) return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  if (ax < 1.5) return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
  return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
}`;
const VERT_FETCH = /* glsl */ `
int slotI = int(aMeta.x + 0.5); vec4 sl0 = texelFetch(uSlots, ivec2(0, slotI), 0); vec4 sl1 = texelFetch(uSlots, ivec2(1, slotI), 0); vec4 sl2 = texelFetch(uSlots, ivec2(2, slotI), 0);`;
const VERT_MOVE = /* glsl */ `
if (sl0.z != 0.0) transformed = slotRot(transformed - sl1.xyz, sl0.z, sl0.w) + sl1.xyz;
transformed += sl2.xyz;`;
const VERT_WORLD = /* glsl */ `
vec4 wp4 = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
wp4 = instanceMatrix * wp4;
#endif
#ifdef FOLIAGE
{ float k = clamp(position.y * 0.16, 0.0, 1.0); vec2 w = vec2(sin(uTime * 1.3 + wp4.x * 0.7 + wp4.z), cos(uTime * 1.1 + wp4.z * 0.8)) * 0.035 * k; wp4.xz += w; gl_Position = projectionMatrix * viewMatrix * wp4; }
#endif
vWPos = (modelMatrix * wp4).xyz;`;

/** Clip, fade and the see-through circle around the player. */
const FRAG_CUT = /* glsl */ `
if (vWPos.y > vCut.x) discard;
{
  float keep = vCut.y; vec3 rel = vWPos - uPlayer;
  float ahead = dot(rel.xz, uCamDir);
  if (ahead > 0.45 && rel.y > mix(0.98, 0.5, uHole.y)) {
    float sx = rel.x * uCamDir.y - rel.z * uCamDir.x, sy = (rel.y - 0.9) * 0.8165 - ahead * 0.5774;
    keep *= smoothstep(uHole.x * 0.74, uHole.x, length(vec2(sx, sy)));
  }
  if (keep < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= keep) discard;
}`;
const FRAG_DECL = /* glsl */ `
uniform sampler2D uMacro; uniform float uTime; uniform vec3 uPlayer; uniform vec2 uCamDir; uniform vec2 uHole;
uniform vec4 uExtPos[${EXT_LIGHTS}]; uniform vec3 uExtCol[${EXT_LIGHTS}]; uniform float uIndoor; uniform vec2 uHero; uniform float uWet; uniform vec3 uCapColor; uniform vec3 uHaze; uniform float uPane; uniform float uNight;
varying vec3 vWPos; varying vec2 vCut; varying vec4 vRoomPos; varying vec4 vRoomCol; varying float vGlow; varying float vRoomIdx;
float puddle = 0.0;
float worldHaze() { vec2 q = max(vec2(-122.0, -50.0) - vWPos.xz, vWPos.xz - vec2(124.0, 50.0)); return smoothstep(0.0, 26.0, max(q.x, q.y)); }`;

const patchPointLoop = () => {
  const src = THREE.ShaderChunk.lights_fragment_begin, at = src.indexOf('getPointLightInfo( pointLight, geometryPosition, directLight );'), re = src.indexOf('RE_Direct(', at);
  return `${src.slice(0, re)}if ( abs( pointLight.decay - ${POOL_DECAY.toFixed(1)} ) > 0.01 ) ${src.slice(re)}`;
};
const LIGHTS_EXTRA = /* glsl */ `
{
  IncidentLight wl; wl.visible = true; float indoors = step(0.5, vRoomIdx);
  if (indoors > 0.5) {
    float base = floor((vWPos.y + 0.05) / 3.0) * 3.0, corner = 0.72 + 0.28 * smoothstep(0.0, 0.7, vWPos.y - base);
    vec3 d = vRoomPos.xyz - vWPos; float l = length(d), k = clamp(1.0 - l / (vRoomPos.w * 1.5 + 1.5), 0.0, 1.0), hero = abs(uHero.x - vRoomIdx) < 0.5 ? uHero.y : 0.0;
    wl.direction = normalize((viewMatrix * vec4(d / max(l, 0.01), 0.0)).xyz); wl.color = vRoomCol.rgb * k * (0.7 + 0.9 * k) * 2.2 * (1.0 - hero * 0.72);
    RE_Direct( wl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    irradiance = irradiance * uIndoor * corner + vRoomCol.rgb * (0.42 + 0.3 * k) * corner + vec3(vRoomCol.w) * corner;
  } else {
    for (int i = 0; i < ${EXT_LIGHTS}; i++) {
      vec3 d = uExtPos[i].xyz - vWPos; float l = length(d);
      if (l > uExtPos[i].w) continue;
      float k = 1.0 - l / uExtPos[i].w;
      wl.direction = normalize((viewMatrix * vec4(d / max(l, 0.01), 0.0)).xyz); wl.color = uExtCol[i] * k * k * (1.0 + 2.0 * k);
      RE_Direct( wl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      irradiance += wl.color * 0.22;
    }
  }
  // Eyes adapt: the ground right around the player is never fully black.
  irradiance += vec3(0.2, 0.27, 0.38) * uNight * smoothstep(5.5, 0.0, distance(vWPos, uPlayer));
}`;

function patch(mat: THREE.Material, u: WorldUniforms, kind: 'surface' | 'depth', solid: boolean, key: string) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    let v = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_DECL}`), f = s.fragmentShader;
    if (kind === 'depth') {
      s.vertexShader = v.replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_FETCH}${VERT_MOVE}`).replace('#include <project_vertex>', '#include <project_vertex>\nif (vRoomIdx > 1.0e9) vWPos = transformed;');
      return;
    }
    v = v.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERT_FETCH}\nif (sl0.z != 0.0) objectNormal = slotRot(objectNormal, sl0.z, sl0.w);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_MOVE}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_WORLD}
        vCut = sl0.xy; vGlow = sl1.w; int roomI = int(aMeta.y + 0.5); vRoomIdx = float(roomI); vRoomPos = texelFetch(uRooms, ivec2(0, roomI), 0); vRoomCol = texelFetch(uRooms, ivec2(1, roomI), 0);
        if (sl0.y < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`);
    f = f.replace('#include <common>', `#include <common>\n${FRAG_DECL}`)
      .replace('#include <clipping_planes_fragment>', FRAG_CUT)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        #ifdef MACRO
        { vec3 ma = texture2D(uMacro, vWPos.xz * 0.043).rgb, mb = texture2D(uMacro, vWPos.xz * 0.21 + 0.3).rgb;
          diffuseColor.rgb *= 0.8 + 0.42 * ma.g * (0.6 + 0.8 * mb.b);
          #ifdef WET
          puddle = smoothstep(0.53, 0.6, ma.r * 0.82 + mb.r * 0.2) * uWet * step(vRoomIdx, 0.5); float damp = smoothstep(0.34, 0.58, ma.r * 0.8 + mb.g * 0.24) * uWet * step(vRoomIdx, 0.5);
          roughnessFactor = mix(mix(roughnessFactor, roughnessFactor * 0.52, damp), 0.15, puddle); diffuseColor.rgb *= 1.0 - 0.34 * damp - 0.26 * puddle;
          #endif
          #ifdef LAWN
          diffuseColor.rgb *= 1.0 + 0.09 * smoothstep(-0.25, 0.25, sin(vWPos.x * 4.2 + ma.b)) - 0.045; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.45, 1.12, 0.7), smoothstep(0.52, 0.72, mb.r) * 0.35); diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.8);
          #endif
        }
        #endif
        #ifdef FOLIAGE
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.66) * vec3(1.12, 1.0, 0.84);
        #endif
        if (vRoomIdx > 0.5 && metalness < 0.5) roughnessFactor = max(roughnessFactor, 0.34);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        #ifdef FOLIAGE
        normal = normalize(vNormal + (viewMatrix * vec4(uCamDir.x, 1.3, uCamDir.y, 0.0)).xyz * 0.45);
        #endif
        #ifdef WET
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), puddle));
        #endif
        #ifdef WATER
        { vec2 q = vWPos.xz; float t = uTime; vec3 wn = vec3(sin(q.x * 5.0 + t * 1.3) + sin(q.x * 3.1 - q.y * 4.7 + t), 22.0, cos(q.y * 5.6 - t * 1.1) + sin(q.y * 7.3 + q.x * 2.0 + t * 1.6)); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }
        #endif`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        #ifdef LAMP
        totalEmissiveRadiance += diffuseColor.rgb * (vRoomIdx > 0.5 ? vRoomCol.rgb * 2.6 : vec3(vGlow * 5.0));
        #endif
        #ifdef LED
        totalEmissiveRadiance += diffuseColor.rgb * vGlow * 1.7;
        #endif
        #ifdef PANE
        totalEmissiveRadiance += (vRoomCol.rgb * vec3(1.7, 1.15, 0.62) + vec3(vRoomCol.w) * 0.2) * uPane;
        #endif`)
      .replace('#include <lights_fragment_begin>', `${patchPointLoop()}\n${LIGHTS_EXTRA}`)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nif (vRoomIdx > 0.5) { iblIrradiance *= uIndoor; radiance *= 0.25 + 0.4 * uIndoor; radiance += vRoomCol.rgb * 0.16; }')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (vRoomIdx < 0.5) reflectedLight.directSpecular /= 1.0 + 4.0 * reflectedLight.directSpecular;')
      .replace('#include <opaque_fragment>', `${solid ? 'if (!gl_FrontFacing) outgoingLight = uCapColor;' : ''}
        outgoingLight = mix(outgoingLight, uHaze, worldHaze());\n#include <opaque_fragment>`);
    s.vertexShader = v; s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => key;
}

export interface MaterialLib { get(id: MatId): THREE.MeshStandardMaterial; depth(id: MatId): THREE.MeshDepthMaterial; castsShadow(id: MatId): boolean; decal(mode: 'shadow' | 'light'): THREE.ShaderMaterial; uniforms: WorldUniforms }

export function createMaterials(uniforms: WorldUniforms): MaterialLib {
  const cache = new Map<string, THREE.Material>();
  const lib: MaterialLib = {
    uniforms,
    castsShadow: (id) => !SPECS[id].noShadow,
    get(id) {
      let m = cache.get(id) as (THREE.MeshStandardMaterial & { defines?: Record<string, string> }) | undefined;
      if (m) return m;
      const s = SPECS[id], see = s.opacity !== undefined, foliage = id === 'leaf' || id === 'needle' || id === 'blade';
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: s.rough ?? 1, metalness: s.metal ?? 0, side: see ? THREE.FrontSide : THREE.DoubleSide, envMapIntensity: s.env ?? 1, transparent: see, opacity: s.opacity ?? 1, depthWrite: !see });
      if (s.tex) { const t = makeSet(PATTERNS[s.tex], 512, s.bump); m.map = t.map; m.normalMap = t.normalMap; m.roughnessMap = t.roughnessMap; }
      if (foliage && id !== 'blade') { m.map = makeLeaves(id === 'needle'); m.alphaTest = 0.45; }
      if (id === 'sign') { m.map = makeSigns(); m.alphaTest = 0.4; }
      if (see) m.forceSinglePass = true;
      m.defines = { STANDARD: '', ...Object.fromEntries((s.defs ?? []).map((d) => [d, ''])) };
      m.name = id;
      patch(m, uniforms, 'surface', !see && !foliage && id !== 'sign', `world-${id}`);
      cache.set(id, m);
      return m;
    },
    depth(id) {
      const foliage = id === 'leaf' || id === 'needle', key = foliage ? `depth-${id}` : 'depth';
      let m = cache.get(key) as THREE.MeshDepthMaterial | undefined;
      if (m) return m;
      m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
      if (foliage) { m.map = lib.get(id).map; m.alphaTest = 0.45; }
      patch(m, uniforms, 'depth', false, `world-${key}`);
      cache.set(key, m);
      return m;
    },
    decal(mode) {
      let m = cache.get(`decal-${mode}`) as THREE.ShaderMaterial | undefined;
      if (m) return m;
      m = new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uSoft: { value: cache.get('soft') ? null : makeSoft() } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        blending: mode === 'light' ? THREE.AdditiveBlending : THREE.NormalBlending, defines: mode === 'light' ? { LIGHT: '' } : {},
        vertexShader: /* glsl */ `attribute vec3 color; varying vec2 vUv2; varying vec3 vCol;\n${VERT_DECL}\nvoid main() {${VERT_FETCH}\nvec3 transformed = position;${VERT_MOVE}${VERT_WORLD}
          vCut = sl0.xy; vGlow = sl1.w; int roomI = int(aMeta.y + 0.5); vRoomIdx = float(roomI); vRoomCol = texelFetch(uRooms, ivec2(1, roomI), 0); vRoomPos = vec4(0.0); vUv2 = uv; vCol = color; gl_Position = projectionMatrix * viewMatrix * vec4(vWPos, 1.0); if (sl0.y < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
        fragmentShader: /* glsl */ `varying vec2 vUv2; varying vec3 vCol; uniform sampler2D uSoft;\n${FRAG_DECL}\nvoid main() { if (vWPos.y > vCut.x) discard; float a = texture2D(uSoft, vUv2).a * vCut.y * (1.0 - worldHaze());
          #ifdef LIGHT
          gl_FragColor = vec4(vCol * (vRoomIdx > 0.5 ? vRoomCol.rgb : vec3(vGlow)) * a, 1.0);
          #else
          gl_FragColor = vec4(vCol * 0.006, a * vGlow * 0.8);
          #endif
        }`,
      });
      m.name = `decal-${mode}`; cache.set(`decal-${mode}`, m);
      return m;
    },
  };
  return lib;
}
