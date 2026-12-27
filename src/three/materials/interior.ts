import {
  Color,
  CubeTexture,
  DataTexture,
  DoubleSide,
  FrontSide,
  Matrix4,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  type IUniform,
  type Texture,
} from 'three';
import { FLOOR_SLOTS } from '../exterior/buildingGeometry.ts';
import { INTERIOR, type InteriorPart } from '../interior/kit.ts';
import { stage, SUN_COLOUR, SUN_POWER } from '../stage.ts';
import { atmosphereUniforms, REFLECTION_GLSL, SKY_GLSL } from './atmosphere.ts';

/** Twelve reads around the point soften the edge of the sun. Written out, because Direct3D warns about them in a loop. */
const SUN_READS = Array.from({ length: 12 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 12) * 0.0013;
  const at = [Math.cos(i * 2.399963) * r, Math.sin(i * 2.399963) * r].map((v) => v.toFixed(8)).join(', ');
  return `sum += textureLod(uSunMap, vec3(q.xy + vec2(${at}), q.z - 0.0006), 0.0);`;
}).join('\n  ');

// One small shader for the whole apartment. Diffuse light is baked, the sun is a sharp
// static shadow map, reflections come from a room capture or from a mirrored view.

const grey = new DataTexture(new Uint8Array([150, 150, 150, 255]), 1, 1, RGBAFormat, UnsignedByteType);
grey.needsUpdate = true;
export const blank: Texture = grey;
export const blankCube = new CubeTexture(Array.from({ length: 6 }, () => ({ data: new Uint8Array([90, 88, 84, 255]), width: 1, height: 1 }) as unknown as HTMLImageElement));

export const interiorUniforms = {
  ...atmosphereUniforms,
  uCut: stage.floors.cut,
  uPoche: { value: new Color('#3a3835') },
  /** 0 until baked light has been loaded. */
  uBaked: { value: 0 },
  uDayMap: { value: grey as Texture },
  uNightMap: { value: grey as Texture },
  uSunMap: { value: null as Texture | null },
  uSunMatrix: { value: new Matrix4() },
  uSunLight: { value: new Color(...SUN_COLOUR).multiplyScalar(SUN_POWER / Math.PI) },
  /** Surroundings captured in the current and the previous room. */
  uRoomA: { value: blankCube as unknown as Texture },
  uRoomB: { value: blankCube as unknown as Texture },
  uRoomMix: { value: 0 },
  uBoxMinA: { value: new Vector3(-1e3, -1e3, -1e3) },
  uBoxMaxA: { value: new Vector3(1e3, 1e3, 1e3) },
  uBoxAtA: { value: new Vector3() },
  uBoxMinB: { value: new Vector3(-1e3, -1e3, -1e3) },
  uBoxMaxB: { value: new Vector3(1e3, 1e3, 1e3) },
  uBoxAtB: { value: new Vector3() },
  /** Mirrored views: polished floor and the looking glass in view. */
  uFloorView: { value: blank },
  uMirrorView: { value: blank },
  uFloorOn: { value: 0 },
  uMirrorId: { value: -1 },
  /** World position to picture coordinates of the mirrored views. */
  uFloorMatrix: { value: new Matrix4() },
  uMirrorMatrix: { value: new Matrix4() },
  /** 1 while the visitor is in the apartment. */
  uInside: { value: 0 },
  /** 1 while the storey is seen from above without its ceiling. */
  uOpened: { value: 0 },
};

const VERTEX = /* glsl */ `
attribute vec3 aTint;
attribute vec2 aFinish;
varying vec3 vWorldP;
varying vec3 vN;
varying vec2 vMapUv;
varying vec3 vTint;
varying vec2 vFinish;
#ifdef ATLAS
attribute vec2 aLight;
varying vec2 vLight;
#endif
#ifdef VERTEX_LIGHT
attribute vec3 aDay;
attribute vec3 aNight;
varying vec3 vDay;
varying vec3 vNight;
#endif
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldP = world.xyz;
  vN = normal;
  vMapUv = uv;
  vTint = aTint;
  vFinish = aFinish;
  #ifdef ATLAS
  vLight = aLight;
  #endif
  #ifdef VERTEX_LIGHT
  vDay = aDay * aDay;
  vNight = aNight * aNight;
  #endif
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAGMENT = /* glsl */ `
${SKY_GLSL}
${REFLECTION_GLSL}
varying vec3 vWorldP;
varying vec3 vN;
varying vec2 vMapUv;
varying vec3 vTint;
varying vec2 vFinish;
uniform float uCut[${FLOOR_SLOTS}];
uniform vec3 uPoche;
uniform float uBaked;
uniform float uOpened;
uniform float uInside;
uniform highp sampler2DShadow uSunMap;
uniform mat4 uSunMatrix;
uniform vec3 uSunLight;
uniform samplerCube uRoomA;
uniform samplerCube uRoomB;
uniform float uRoomMix;
uniform vec3 uBoxMinA;
uniform vec3 uBoxMaxA;
uniform vec3 uBoxAtA;
uniform vec3 uBoxMinB;
uniform vec3 uBoxMaxB;
uniform vec3 uBoxAtB;
#ifdef USE_TEXTURE
uniform sampler2D uTexture;
#endif
#ifdef ATLAS
uniform sampler2D uDayMap;
uniform sampler2D uNightMap;
varying vec2 vLight;
#endif
#ifdef VERTEX_LIGHT
varying vec3 vDay;
varying vec3 vNight;
#endif
#ifdef POLISHED
uniform sampler2D uFloorView;
uniform mat4 uFloorMatrix;
uniform float uFloorOn;
#endif
#ifdef MIRROR
uniform sampler2D uMirrorView;
uniform mat4 uMirrorMatrix;
uniform float uMirrorId;
#endif

/** Stored light holds the square root of the value divided by this range. */
const float LIGHT_RANGE = ${(4).toFixed(1)};

float sunlight(vec3 p, vec3 n) {
  vec3 q = (uSunMatrix * vec4(p + n * 0.014, 1.0)).xyz;
  if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
  float sum = 0.0;
  ${SUN_READS}
  return sum / 12.0;
}

/** Follows a reflected ray to the walls of a room, so reflections stay in place. */
vec3 toBox(vec3 r, vec3 lo, vec3 hi, vec3 at) {
  vec3 t = max((hi - vWorldP) / r, (lo - vWorldP) / r);
  float d = min(min(t.x, t.y), t.z);
  return vWorldP + r * max(d, 0.0) - at;
}

vec3 roomView(vec3 r, float rough) {
  float lod = clamp(sqrt(rough), 0.0, 1.0) * 6.0;
  vec3 a = textureLod(uRoomA, toBox(r, uBoxMinA, uBoxMaxA, uBoxAtA), lod).rgb;
  if (uRoomMix < 0.001) return a;
  return mix(a, textureLod(uRoomB, toBox(r, uBoxMinB, uBoxMaxB, uBoxAtB), lod).rgb, uRoomMix);
}

/** Split-sum approximation of the reflected share of light. */
vec2 gloss(float rough, float facing) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * facing)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}

void finish(vec3 color, float alpha) {
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

void main() {
  if (vWorldP.y > uCut[FLOOR_SLOT]) discard;
  vec3 eye = normalize(vWorldP - cameraPosition);
  vec3 n = normalize(vN);

  #if defined(GLOW)
  float on = mix(vFinish.x, 1.0, uNight);
  vec3 lit = vTint * (vFinish.y > 0.0 ? 1.5 : 5.0) * on;
  finish(mix(vec3(0.62, 0.60, 0.56), lit, clamp(on, 0.0, 1.0)), 1.0);

  #elif defined(GLASS)
  if (vFinish.x > 0.5) {
    // Sheer cloth.
    finish(vTint * mix(0.45, 0.15, uNight), 0.5);
    return;
  }
  float into = dot(eye, n);
  float fresnel = 0.05 + 0.95 * pow(1.0 - abs(into), 5.0);
  vec3 r = reflect(eye, into < 0.0 ? n : -n);
  bool outside = into < 0.0 && uInside < 0.5;
  vec3 seen = outside ? mirrorSky(r) : roomView(r, 0.0);
  finish(seen * fresnel, fresnel * 0.9 + 0.03);

  #elif defined(MIRROR)
  if (!gl_FrontFacing) discard;
  vec4 at = uMirrorMatrix * vec4(vWorldP, 1.0);
  vec3 seen = textureLod(uMirrorView, at.xy / at.w, 0.0).rgb;
  if (abs(vFinish.y - uMirrorId) > 0.5) seen = roomView(reflect(eye, n), 0.0);
  finish(seen * vTint, 1.0);

  #else
  // Pictures are read before anything returns early, because they need screen derivatives.
  vec3 albedo = vTint;
  #ifdef USE_TEXTURE
  albedo *= texture2D(uTexture, vMapUv).rgb;
  #endif
  if (!gl_FrontFacing) {
    finish(uPoche * mix(1.0, 0.35, uNight), 1.0);
    return;
  }
  float rough = vFinish.x;
  float metal = vFinish.y;

  #ifdef ATLAS
  vec3 day = textureLod(uDayMap, vLight, 0.0).rgb;
  vec3 night = textureLod(uNightMap, vLight, 0.0).rgb;
  day *= day;
  night *= night;
  #else
  vec3 day = vDay;
  vec3 night = vNight;
  #endif
  vec3 light = mix(day, night, uNight) * LIGHT_RANGE;
  if (uBaked < 0.5) light = mix(vec3(0.62, 0.62, 0.63), vec3(0.42, 0.33, 0.25), uNight) * (0.8 + 0.2 * n.y) * (0.92 + 0.08 * n.x);

  float sun = max(dot(n, uSun), 0.0) * pow(max(0.0, 1.0 - uNight * 1.25), 1.6);
  if (sun > 0.001) light += uSunLight * sun * sunlight(vWorldP, n) * 0.8;
  light *= 1.0 + 0.35 * uOpened * (1.0 - 0.4 * uNight);

  float facing = clamp(-dot(eye, n), 0.0, 1.0);
  vec2 g = gloss(rough, facing);
  vec3 share = mix(vec3(0.04), albedo, metal) * g.x + g.y;
  vec3 seen;
  #ifdef POLISHED
  if (uFloorOn > 0.5) {
    vec4 at = uFloorMatrix * vec4(vWorldP, 1.0);
    seen = textureLod(uFloorView, at.xy / at.w, 1.0).rgb;
  } else seen = roomView(reflect(eye, n), rough);
  #else
  seen = roomView(reflect(eye, n), rough);
  #endif
  // Corners that receive little light do not mirror bright windows either.
  float open = clamp(dot(light, vec3(0.2126, 0.7152, 0.0722)) * 2.2, 0.0, 1.0);
  seen *= mix(1.0, open, smoothstep(0.05, 0.4, rough) * 0.8);

  finish(albedo * (1.0 - metal) * light * (1.0 - share) + seen * share, 1.0);
  #endif
}
`;

export type InteriorTextures = Partial<Record<InteriorPart, Texture>>;

export function createInteriorMaterials(textures: InteriorTextures, level: number): Partial<Record<InteriorPart, ShaderMaterial>> {
  const make = (part: InteriorPart, defines: Record<string, unknown>, options: Partial<ShaderMaterial> = {}): ShaderMaterial => {
    const uniforms: Record<string, IUniform> = { ...interiorUniforms };
    const map = textures[part];
    if (map) uniforms.uTexture = { value: map };
    const { light } = INTERIOR[part];
    return new ShaderMaterial({
      name: `interior-${part}`,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms,
      defines: {
        FLOOR_SLOT: level,
        ...(map ? { USE_TEXTURE: '' } : {}),
        ...(light === 'atlas' ? { ATLAS: '' } : light === 'vertex' ? { VERTEX_LIGHT: '' } : {}),
        ...defines,
      },
      side: DoubleSide,
      ...options,
    });
  };
  return {
    plaster: make('plaster', {}),
    marble: make('marble', { POLISHED: '' }, { side: FrontSide }),
    deck: make('deck', {}, { side: FrontSide }),
    stoneDark: make('stoneDark', {}, { side: FrontSide }),
    stoneWhite: make('stoneWhite', {}),
    tileGrey: make('tileGrey', {}, { side: FrontSide }),
    stoneBlack: make('stoneBlack', {}),
    solid: make('solid', {}),
    fabric: make('fabric', {}),
    wood: make('wood', {}),
    cushion: make('cushion', {}),
    rug: make('rug', {}, { side: FrontSide }),
    mirror: make('mirror', { MIRROR: '' }),
    glass: make('glass', { GLASS: '' }, { transparent: true, premultipliedAlpha: true, depthWrite: false }),
    glow: make('glow', { GLOW: '' }),
  };
}
