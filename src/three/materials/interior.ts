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
import { HUNG, INTERIOR, type InteriorPart } from '../interior/kit.ts';
import { ATLAS_SIZE } from '../interior/lightmap.ts';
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
  /** Fine relief for every surface: red and green lean it, blue is a speckle. */
  uGrain: { value: grey as Texture },
  /** 1 when the device can afford relief, joints and worn polish. */
  uFine: { value: 1 },
  /** Sharpest to softest picture of a room, in mipmap levels. */
  uRoomLods: { value: 7 },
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
uniform sampler2D uGrain;
uniform float uFine;
uniform float uRoomLods;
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

#ifdef ATLAS
/** Stored light, read with a cubic filter. Its texels are centimetres wide, and slanted shadows would show them as steps. */
vec3 stored(sampler2D map) {
  vec2 p = vLight * ATLAS - 0.5;
  vec2 f = fract(p);
  p = floor(p) + 0.5;
  vec2 e = 1.0 - f;
  vec2 a = e * e * e / 6.0;
  vec2 d = f * f * f / 6.0;
  vec2 b = 2.0 / 3.0 - f * f * (1.0 - 0.5 * f);
  vec2 low = a + b;
  vec4 at = vec4(p + b / low - 1.0, p + d / (1.0 - low) + 1.0) / ATLAS;
  return mix(
    mix(textureLod(map, at.zw, 0.0).rgb, textureLod(map, at.xw, 0.0).rgb, low.x),
    mix(textureLod(map, at.zy, 0.0).rgb, textureLod(map, at.xy, 0.0).rgb, low.x),
    low.y);
}
#endif

/** Follows a reflected ray to the walls of a room, so reflections stay in place. */
vec3 toBox(vec3 r, vec3 lo, vec3 hi, vec3 at) {
  vec3 t = max((hi - vWorldP) / r, (lo - vWorldP) / r);
  float d = min(min(t.x, t.y), t.z);
  return vWorldP + r * max(d, 0.0) - at;
}

vec3 roomView(vec3 r, float rough) {
  float lod = clamp(sqrt(rough), 0.0, 1.0) * uRoomLods;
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

/** Leans a surface along the two axes of the plane it mostly lies in. */
vec3 lean(vec3 n, vec2 d) {
  vec3 a = abs(n);
  vec3 t = a.y > max(a.x, a.z) ? vec3(d.x, 0.0, d.y) : a.x > a.z ? vec3(0.0, d.y, d.x) : vec3(d.x, d.y, 0.0);
  return normalize(n + t);
}

vec2 onPlane(vec3 p, vec3 n) {
  vec3 a = abs(n);
  return a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy;
}

#ifdef WEAVE
/** Turns a change of height from pixel to pixel into a leaning surface (Mikkelsen 2010). */
vec3 emboss(vec3 n, vec2 dh) {
  vec3 sx = dFdx(vWorldP);
  vec3 sy = dFdy(vWorldP);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2) + n * 1e-9);
}
#endif

void finish(vec3 color, float alpha) {
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

void main() {
  // Distance to the cut in pixels, so that its edge can be smoothed.
  float below = (uCut[FLOOR_SLOT] - vWorldP.y) / max(fwidth(vWorldP.y), 1e-5);
  #if defined(GLOW) || defined(GLASS) || defined(MIRROR)
  if (below < 0.0) discard;
  #else
  if (below < -0.5) discard;
  #endif
  // Curtains sink twice as fast as the walls around them.
  bool hung = vFinish.x > 1.5;
  if (hung && vWorldP.y > uCut[FLOOR_SLOT] - 1.5 * max(0.0, STOREY_TOP - uCut[FLOOR_SLOT])) discard;
  vec3 eye = normalize(vWorldP - cameraPosition);
  vec3 n = normalize(vN);

  #if defined(GLOW)
  float on = mix(vFinish.x, 1.0, uNight);
  vec3 lit = vTint * (vFinish.y > 0.0 ? 1.5 : 5.0) * on;
  if (vFinish.y > 0.0) {
    // Cloth and opal glass: brightest where the bulb is, darker towards the rim.
    float weave = texture2D(uGrain, onPlane(vWorldP, n) * vec2(5.0, 9.0)).b - 0.5;
    // A narrow hem at both ends.
    float hem = min(vMapUv.y, 1.0 - vMapUv.y);
    float soft = max(fwidth(vMapUv.y), 1e-4);
    lit *= 1.0 - 0.3 * (1.0 - smoothstep(0.03 - soft, 0.03 + soft, hem));
    lit *= (0.62 + 0.62 * exp(-pow((vMapUv.y - 0.45) * 2.3, 2.0))) * (0.8 + 0.28 * max(-dot(eye, n), 0.0)) * (1.0 + weave * 0.1);
  }
  finish(vec3(0.62, 0.60, 0.56) * (1.0 - 0.6 * on) + lit, 1.0);

  #elif defined(GLASS)
  if (hung) {
    // Sheer cloth.
    finish(vTint * mix(0.45, 0.15, uNight), 0.5);
    return;
  }
  float into = dot(eye, n);
  float fresnel = 0.05 + 0.95 * pow(1.0 - abs(into), 5.0);
  vec3 r = reflect(eye, into < 0.0 ? n : -n);
  bool outside = into < 0.0 && uInside < 0.5;
  vec3 seen = outside ? mirrorSky(r) : roomView(r, 0.0);
  // Lamps shimmer in the pane. As bright as they are they would lie over the view like wires.
  seen /= 1.0 + max(0.0, max(seen.r, max(seen.g, seen.b)) - 0.5);
  finish(seen * fresnel, fresnel * 0.9 + 0.03);

  #elif defined(MIRROR)
  if (!gl_FrontFacing) discard;
  vec4 at = uMirrorMatrix * vec4(vWorldP, 1.0);
  vec3 seen = textureLod(uMirrorView, at.xy / at.w, 0.0).rgb;
  if (abs(vFinish.y - uMirrorId) > 0.5) {
    // Only the room around the visitor is known. A mirror elsewhere gets the tone of a light wall or floor.
    bool here = uInside > 0.5 && all(greaterThan(vWorldP, uBoxMinA - 0.1)) && all(lessThan(vWorldP, uBoxMaxA + 0.1));
    vec3 r = reflect(eye, n);
    vec3 tone = mix(vec3(0.60, 0.55, 0.48), vec3(0.16, 0.12, 0.09), uNight) * (0.8 + 0.5 * smoothstep(-0.3, 0.2, r.y));
    seen = here ? roomView(r, 0.0) : tone;
  }
  finish(seen * vTint, 1.0);

  #else
  // Pictures are read before anything returns early, because they need screen derivatives.
  vec3 albedo = vTint;
  float rough = hung ? vFinish.x - HUNG : vFinish.x;
  float metal = vFinish.y;
  vec3 m = n;
  vec2 smear = vec2(0.0);
  float matt = 0.0;
  vec2 spot = onPlane(vWorldP, n);

  #ifdef WEAVE
  // Cloth has no metal in it; the second value makes the threads finer instead.
  #ifdef CLOTH
  vec2 st = vMapUv * (1.0 + 2.4 * metal);
  float fine = 1.0 - 0.55 * metal;
  metal = 0.0;
  #else
  vec2 st = vMapUv;
  float fine = 1.0;
  #endif
  vec3 weave = texture2D(uTexture, st).rgb;
  if (uFine > 0.5) {
    vec2 dx = dFdx(st);
    vec2 dy = dFdy(st);
    vec2 dh = vec2(textureGrad(uTexture, st + dx, dx, dy).g, textureGrad(uTexture, st + dy, dx, dy).g) - weave.g;
    m = emboss(m, dh * RELIEF);
    vec3 crumple = (texture2D(uGrain, spot * PILE.x).rgb - 0.5) * fine;
    m = lean(m, crumple.rg * PILE.y);
    albedo *= 1.0 + crumple.b * 0.16;
  }
  albedo *= weave;
  #elif defined(USE_TEXTURE)
  albedo *= texture2D(uTexture, vMapUv).rgb;
  #endif

  #ifdef TILE
  if (uFine > 0.5) {
    // Metres along the texture, the tile this point belongs to and the way to its nearest edge.
    vec2 q = vMapUv * SPAN;
    vec2 qx = dFdx(q);
    vec2 qy = dFdy(q);
    float pixel = max(length(qx), length(qy));
    q.x += mod(floor(q.y / TILE.y) + 1.0, 2.0) * BOND * TILE.x;
    vec2 cell = floor(q / TILE);
    q -= cell * TILE;
    vec2 edge = min(q, TILE - q);
    float away = min(edge.x, edge.y);
    // Table tops are cut from one slab; their finish says so.
    float whole = step(0.5, metal);
    metal = 0.0;
    float near = smoothstep(4.0, 1.0, pixel / JOINT) * (1.0 - whole);
    matt = (1.0 - smoothstep(JOINT * 0.5 - pixel * 0.5, JOINT * 0.5 + pixel * 0.5, away)) * near;
    float turn = qx.x * qy.y - qy.x * qx.y;
    vec3 sx = dFdx(vWorldP);
    vec3 sy = dFdy(vWorldP);
    vec3 T = (sx * qy.y - sy * qx.y) / turn;
    vec3 B = (sy * qx.x - sx * qy.x) / turn;
    // Rounded arris, and no two tiles lie perfectly level.
    float arris = smoothstep(JOINT * 1.7, JOINT * 0.4, away) * near;
    vec2 to = edge.x < edge.y ? vec2(q.x < TILE.x * 0.5 ? -1.0 : 1.0, 0.0) : vec2(0.0, q.y < TILE.y * 0.5 ? -1.0 : 1.0);
    vec2 level = fract(sin(vec2(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.13)))) * 43758.55) - 0.5;
    vec3 speck = texture2D(uGrain, vMapUv * SPAN * 2.7).rgb - 0.5;
    vec3 cloud = texture2D(uGrain, vMapUv * SPAN * 0.31).rgb - 0.5;
    level *= 1.0 - whole;
    vec2 tip = to * arris * 0.35 + level * 0.007 + speck.rg * HONED;
    m = normalize(n + T * tip.x + B * tip.y);
    smear = level * 0.011 + (speck.rg + cloud.rg * 0.6) * HONED * 0.35;
    albedo *= (1.0 + (speck.b * 0.11 + cloud.b * 0.05)) * (1.0 - matt * 0.22);
    rough = mix(clamp(rough * (1.0 + cloud.b * 0.9), 0.02, 1.0), 0.85, matt);
  }
  #elif defined(PLASTER)
  if (uFine > 0.5) {
    // Rolled paint: a fine stipple, and a hand that was not perfectly even.
    vec3 stipple = texture2D(uGrain, spot * 6.1).rgb - 0.5;
    float broad = texture2D(uGrain, spot * 0.23).b - 0.5;
    m = lean(m, stipple.rg * 0.032);
    albedo *= 1.0 + stipple.b * 0.018 + broad * 0.012;
  }
  #elif defined(PLAIN)
  if (uFine > 0.5) {
    if (metal > 0.6 && rough > 0.2) {
      // Brushed along the longer way.
      float brush = texture2D(uGrain, spot * vec2(0.9, 23.0)).b - 0.5;
      albedo *= 1.0 + brush * 0.13;
      rough = clamp(rough + brush * 0.1, 0.05, 1.0);
      m = lean(m, vec2(0.0, brush * 0.03));
    } else {
      vec3 skin = texture2D(uGrain, spot * 3.1).rgb - 0.5;
      m = lean(m, skin.rg * (0.001 + 0.06 * rough * rough));
      rough = clamp(rough * (1.0 + skin.b * 0.4), 0.03, 1.0);
      albedo *= 1.0 + skin.b * 0.07 * (1.0 - metal);
    }
  }
  #elif defined(SLAB)
  // Polished black stone is a deep grey next to painted black.
  albedo = albedo * 0.62 + vec3(0.0265, 0.025, 0.0235);
  if (uFine > 0.5) {
    vec3 speck = texture2D(uGrain, spot * 3.7).rgb - 0.5;
    m = lean(m, speck.rg * 0.005);
    rough = clamp(rough * (1.0 + speck.b * 0.8), 0.03, 1.0);
    albedo *= 1.0 + speck.b * 0.16;
  }
  #endif

  if (!gl_FrontFacing) {
    finish(uPoche * mix(1.0, 0.35, uNight), 1.0);
    return;
  }

  #ifdef ATLAS
  vec3 day = uNight < 1.0 ? stored(uDayMap) : vec3(0.0);
  vec3 night = uNight > 0.0 ? stored(uNightMap) : vec3(0.0);
  day *= day;
  night *= night;
  #else
  vec3 day = vDay;
  vec3 night = vNight;
  #endif
  vec3 light = mix(day, night, uNight) * LIGHT_RANGE;
  if (uBaked < 0.5) light = mix(vec3(0.62, 0.62, 0.63), vec3(0.42, 0.33, 0.25), uNight) * (0.8 + 0.2 * n.y) * (0.92 + 0.08 * n.x);

  // Stored light has no direction. Relief is shaded as if it came from the windows by day and
  // from the ceiling by night, which is where most of it does come from.
  vec3 key = normalize(mix(vec3(0.45, 0.7, 0.62), vec3(0.12, 1.0, 0.16), uNight));
  light *= clamp(1.0 + 1.15 * dot(m - n, key), 0.45, 1.6);

  float daylight = pow(max(0.0, 1.0 - uNight * 1.25), 1.6);
  float glint = 0.0;
  if (daylight > 0.001 && dot(n, uSun) > 0.0) {
    float exposed = sunlight(vWorldP, n) * daylight;
    light += uSunLight * max(dot(m, uSun), 0.0) * exposed * 0.8;
    // Sunlight on lacquer, timber and stone.
    float tight = 2.0 / max(pow(rough, 3.0), 0.004);
    glint = pow(max(dot(m, normalize(uSun - eye)), 0.0), tight) * (tight + 2.0) * 0.011 * exposed * (1.0 - matt);
  }
  light *= 1.0 + 0.35 * uOpened * (1.0 - 0.4 * uNight);

  // Narrow tubes and rims turn away within a pixel or two. Their reflection is spread as far, so it does not break into dots.
  vec3 bendX = dFdx(n);
  vec3 bendY = dFdy(n);
  rough = sqrt(sqrt(min(1.0, pow(rough, 4.0) + min(0.5 * (dot(bendX, bendX) + dot(bendY, bendY)), 0.2))));

  float facing = clamp(-dot(eye, m), 0.0, 1.0);
  #ifdef CLOTH
  // Loose fibres catch the light along the outline.
  albedo = mix(albedo, albedo * 1.45 + 0.03, pow(1.0 - facing, 2.5));
  #endif
  vec2 g = gloss(rough, facing);
  vec3 share = (mix(vec3(0.04), albedo, metal) * g.x + g.y) * (1.0 - matt * 0.8);
  vec3 seen;
  #ifdef POLISHED
  if (uFloorOn > 0.5) {
    vec4 at = uFloorMatrix * vec4(vWorldP, 1.0);
    seen = textureLod(uFloorView, at.xy / at.w + smear, uFine > 0.5 ? 0.3 + rough * 9.0 : 1.0).rgb;
  } else seen = roomView(reflect(eye, m), rough);
  #else
  seen = roomView(reflect(eye, m), rough);
  #endif
  // Corners that receive little light do not mirror bright windows either.
  float open = clamp(dot(light, vec3(0.2126, 0.7152, 0.0722)) * 2.2, 0.0, 1.0);
  seen *= mix(1.0, open, smoothstep(0.05, 0.4, rough) * 0.8);

  vec3 result = albedo * (1.0 - metal) * light * (1.0 - share) + seen * share + uSunLight * glint * share;
  finish(mix(uPoche * mix(1.0, 0.35, uNight), result, clamp(below + 0.5, 0.0, 1.0)), 1.0);
  #endif
}
`;

export type InteriorTextures = Partial<Record<InteriorPart, Texture>>;

/** `top` is the height of the ceiling slab of the storey. */
export function createInteriorMaterials(textures: InteriorTextures, level: number, top: number): Partial<Record<InteriorPart, ShaderMaterial>> {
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
        STOREY_TOP: top.toFixed(2),
        HUNG: HUNG.toFixed(1),
        ...(map ? { USE_TEXTURE: '' } : {}),
        ...(light === 'atlas' ? { ATLAS: ATLAS_SIZE.toFixed(1) } : light === 'vertex' ? { VERTEX_LIGHT: '' } : {}),
        ...defines,
      },
      side: DoubleSide,
      ...options,
    });
  };
  /** Tiles as they are painted in the texture: size and joint in metres, shift of every other row. */
  const tiled = (part: InteriorPart, width: number, height: number, joint: number, honed: number, bond = 0) => {
    const spec = INTERIOR[part];
    return { TILE: `vec2(${width.toFixed(3)}, ${height.toFixed(3)})`, SPAN: ('tile' in spec ? spec.tile : 1).toFixed(3), JOINT: joint.toFixed(4), HONED: honed.toFixed(4), BOND: bond.toFixed(2) };
  };
  /** Height of the relief in metres, then size and depth of the creases or the pile. */
  const woven = (relief: number, crease: number, depth: number) => ({ WEAVE: '', RELIEF: relief.toFixed(5), PILE: `vec2(${crease.toFixed(2)}, ${depth.toFixed(3)})` });
  return {
    plaster: make('plaster', { PLASTER: '' }),
    marble: make('marble', { POLISHED: '', ...tiled('marble', 1.2, 0.6, 0.0034, 0.004) }, { side: FrontSide }),
    deck: make('deck', tiled('deck', 0.8, 0.4, 0.005, 0.11, 0.5), { side: FrontSide }),
    stoneDark: make('stoneDark', tiled('stoneDark', 1.2, 0.6, 0.004, 0.03), { side: FrontSide }),
    stoneWhite: make('stoneWhite', tiled('stoneWhite', 0.6, 1.2, 0.003, 0.008)),
    tileGrey: make('tileGrey', tiled('tileGrey', 0.6, 0.6, 0.005, 0.06), { side: FrontSide }),
    stoneBlack: make('stoneBlack', { SLAB: '' }),
    solid: make('solid', { PLAIN: '' }),
    fabric: make('fabric', { CLOTH: '', ...woven(0.0035, 1.7, 0.16) }),
    wood: make('wood', woven(0.0003, 2.1, 0.02)),
    print: make('print', woven(0.0009, 9.0, 0.24)),
    rug: make('rug', woven(0.004, 5.2, 0.42), { side: FrontSide }),
    mirror: make('mirror', { MIRROR: '' }),
    glass: make('glass', { GLASS: '' }, { transparent: true, premultipliedAlpha: true, depthWrite: false }),
    glow: make('glow', { GLOW: '' }),
  };
}
