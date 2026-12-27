import {
  Color,
  DoubleSide,
  FrontSide,
  MeshDepthMaterial,
  MeshStandardMaterial,
  type Material,
  type Side,
  type Texture,
} from 'three';
import { FLOOR_SLOTS, type BuildingPart } from '../exterior/buildingGeometry.ts';
import type { FloorState } from '../stage.ts';
import { REFLECTION_GLSL } from './atmosphere.ts';
import { leafMaterial, LEAVES } from './leaves.ts';
import { patchMaterial, type Patch } from './patch.ts';

const accent = { value: new Color('#c9a26b') };
const poche = { value: new Color('#3a3835') };

const floorUniforms = (floors: FloorState) => ({
  uLift: floors.lift,
  uFade: floors.fade,
  uGlow: floors.glow,
  uCut: floors.cut,
  uAccent: accent,
  uPoche: poche,
});

const FLOOR_VERTEX_HEAD = /* glsl */ `
attribute float aFloor;
uniform float uLift[${FLOOR_SLOTS}];
uniform float uFade[${FLOOR_SLOTS}];
uniform float uGlow[${FLOOR_SLOTS}];
uniform float uCut[${FLOOR_SLOTS}];
varying float vFade;
varying float vGlow;
varying float vCut;
`;

const FLOOR_VERTEX_BODY = /* glsl */ `
int storey = int(aFloor + 0.5);
transformed.y += uLift[storey];
// A storey that is gone collapses to a point and costs no pixels.
if (uFade[storey] < 0.004) transformed = vec3(0.0, -60.0, 0.0);
vFade = uFade[storey];
vGlow = uGlow[storey];
vCut = uCut[storey];
`;

const FLOOR_FRAGMENT_HEAD = /* glsl */ `
varying float vFade;
varying float vGlow;
varying float vCut;
uniform vec3 uAccent;
uniform vec3 uPoche;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

const FLOOR_DISCARD = /* glsl */ `
// Distance to the cut in pixels, so that its edge can be smoothed.
float below = (vCut - vWorldP.y) / max(fwidth(vWorldP.y), 1e-5);
if (below < -0.5) discard;
if (vFade < 0.995 && grain(gl_FragCoord.xy) >= vFade) discard;
`;

/** Holds the other storeys back while one is highlighted: darker and with less colour. */
const FLOOR_DIM = /* glsl */ `
{
  float back = clamp(-vGlow, 0.0, 1.0);
  outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), 0.35 * back) * (1.0 - 0.36 * back);
}
`;

/** Shows the inside of closed walls as a solid section when a storey is cut open. */
export const SECTION = /* glsl */ `
outgoingLight = mix(uPoche * mix(1.0, 0.35, uNight), outgoingLight, gl_FrontFacing ? clamp(below + 0.5, 0.0, 1.0) : 0.0);
`;

export const floorMaterial = (floors: FloorState) => (material: MeshStandardMaterial, key: string, extra: Partial<Patch> = {}): MeshStandardMaterial =>
  patchMaterial(material, {
    key: `floor-${key}`,
    ...extra,
    uniforms: { ...floorUniforms(floors), ...extra.uniforms },
    vertexHead: `${FLOOR_VERTEX_HEAD}${extra.vertexHead ?? ''}`,
    vertexBody: `${FLOOR_VERTEX_BODY}${extra.vertexBody ?? ''}`,
    fragmentHead: `${FLOOR_FRAGMENT_HEAD}${extra.fragmentHead ?? ''}`,
    fragmentStart: `${FLOOR_DISCARD}${extra.fragmentStart ?? ''}`,
    light: `${extra.light ?? ''}${FLOOR_DIM}`,
  });

/** Leaves of balcony plants: the instances are scaled, the height of their storey is not. The section of an opened storey leaves them whole. */
export const createPotMaterial = (map: Texture, floors: FloorState): MeshStandardMaterial =>
  floorMaterial(floors)(leafMaterial(map), 'pot', {
    ...LEAVES,
    vertexBody: 'transformed.y += uLift[storey] * (1.0 / length(instanceMatrix[1].xyz) - 1.0);\nvCut = 1e5;\n',
  });

/** Depth material that follows the same storey animation, so shadows stay in step. */
export function floorDepthMaterial(floors: FloorState, side: Side = FrontSide): MeshDepthMaterial {
  const material = new MeshDepthMaterial({ side });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, floorUniforms(floors));
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldP;\n${FLOOR_VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${FLOOR_VERTEX_BODY}\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldP;\nvarying float vFade;\nvarying float vCut;`)
      .replace('#include <clipping_planes_fragment>', `if (vWorldP.y > vCut || vFade < 0.5) discard;`);
  };
  material.customProgramCacheKey = () => 'floor-depth';
  return material;
}

/** 1 inside a rectangle, with an edge as wide as a pixel. */
export const SHAPES_GLSL = /* glsl */ `
float shape(vec2 p, vec2 lo, vec2 hi, vec2 soft) {
  vec2 s = smoothstep(lo - soft, lo + soft, p) * (1.0 - smoothstep(hi - soft, hi + soft, p));
  return s.x * s.y;
}
`;

/**
 * Windows. Each pane hides a small room worked out by ray against its own box, with
 * sheer curtains or blinds in front. Rooms light up one by one when night falls.
 */
const PANE_VERTEX_HEAD = /* glsl */ `
attribute vec4 aPane;
flat varying vec4 vPane;
varying vec2 vAt;
varying vec3 vIn;
varying vec3 vPaneN;
`;
const PANE_VERTEX_BODY = /* glsl */ `
vPane = aPane;
vAt = uv;
vec3 paneN = normalize(mat3(modelMatrix) * normal);
vPaneN = paneN;
vec3 paneT = normalize(cross(vec3(0.0, 1.0, 0.0), paneN));
vec3 toPane = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;
vIn = vec3(dot(toPane, paneT), toPane.y, dot(toPane, paneN));
`;
const PANE_FRAGMENT_HEAD = /* glsl */ `
flat varying vec4 vPane;
varying vec2 vAt;
varying vec3 vIn;
varying vec3 vPaneN;
vec3 paneGlow;
float hash1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
`;
const PANE_ALBEDO = /* glsl */ `
{
  float seed = vPane.z;
  // The whole part is the kind of window, the half stands for a lamp that is on at night.
  float kind = floor(vPane.w + 0.01);
  float chosen = clamp(vGlow, 0.0, 1.0);
  vec2 size = vPane.xy;
  float r1 = hash1(seed + 1.7);
  float r2 = hash1(seed + 4.1);
  float r3 = hash1(seed + 9.3);

  // Room behind the glass, a little wider than the window.
  vec3 dir = normalize(vIn);
  dir.z = min(dir.z, -0.05);
  float side = 0.55;
  vec3 lo = vec3(-side, -0.02, -3.8);
  vec3 hi = vec3(size.x + side, 2.62, 0.0);
  vec3 origin = vec3(vAt, 0.0);
  vec3 t = (mix(lo, hi, step(0.0, dir)) - origin) / dir;
  float hit = min(t.x, min(t.y, t.z));
  vec3 p = origin + dir * hit;
  float deep = clamp(-p.z / 3.8, 0.0, 1.0);

  vec3 surface = vec3(0.62, 0.59, 0.54);
  if (hit == t.y) surface = dir.y < 0.0 ? vec3(0.50, 0.48, 0.45) : vec3(0.74, 0.73, 0.70);
  // Furniture as flat shapes: a picture or shelves on the back wall, a sofa or a bed and a lamp in front.
  vec2 soft = fwidth(vAt) * 1.3 + 0.004;
  float spot = size.x * (0.34 + 0.32 * r3);
  float warm = 0.0;
  vec3 cover3 = r1 < 0.33 ? vec3(0.30, 0.27, 0.24) : r1 < 0.66 ? vec3(0.46, 0.42, 0.37) : vec3(0.24, 0.29, 0.28);
  if (hit == t.z) {
    if (r2 < 0.66) {
      vec2 half2 = vec2(0.36 + 0.28 * r1, 0.28 + 0.12 * r3);
      surface = mix(surface, vec3(0.12, 0.11, 0.10), shape(p.xy, vec2(spot, 1.66) - half2, vec2(spot, 1.66) + half2, soft));
      vec3 art = mix(vec3(0.70, 0.62, 0.50), r3 < 0.5 ? vec3(0.50, 0.27, 0.16) : vec3(0.24, 0.34, 0.36), step(p.y, 1.58 + 0.12 * sin(p.x * 5.0 + r1 * 9.0)));
      surface = mix(surface, art, shape(p.xy, vec2(spot, 1.66) - half2 + 0.035, vec2(spot, 1.66) + half2 - 0.035, soft));
    } else {
      float unit = shape(p.xy, vec2(spot - 1.0, 0.0), vec2(spot + 1.0, 2.15), soft);
      vec2 bay = fract(vec2((p.x - spot) * 1.5, p.y * 2.35));
      float board = max(step(0.94, bay.x), step(0.92, bay.y));
      float book = step(bay.y, 0.30 + 0.5 * hash1(floor(p.x * 11.0) + floor(p.y * 2.35) * 7.0 + seed));
      vec3 spine = mix(vec3(0.55, 0.42, 0.30), vec3(0.22, 0.26, 0.28), hash1(floor(p.x * 11.0) * 3.1 + seed));
      surface = mix(surface, mix(mix(vec3(0.20, 0.15, 0.11), spine, book), vec3(0.40, 0.28, 0.18), board), unit);
    }
  }
  float front = -2.75 / dir.z;
  if (front < hit) {
    vec2 f = origin.xy + dir.xy * front;
    float bed = step(0.5, fract(r2 * 7.0));
    float wide = mix(1.05, 0.88, bed);
    float seat = shape(f, vec2(spot - wide, 0.07), vec2(spot + wide, mix(0.44, 0.56, bed)), soft);
    float back = shape(f, vec2(spot - wide, 0.30), vec2(spot + wide, mix(0.86, 1.16, bed)), soft);
    float pillows = shape(vec2(abs(f.x - spot), f.y), vec2(0.10, mix(0.42, 0.52, bed)), vec2(mix(0.52, 0.78, bed), mix(0.70, 0.82, bed)), soft);
    surface = mix(surface, cover3 * 0.72, back);
    surface = mix(surface, mix(cover3, vec3(0.72, 0.69, 0.64), bed), seat);
    surface = mix(surface, mix(vec3(0.62, 0.36, 0.18), vec3(0.80, 0.77, 0.71), bed), pillows);
    float at = spot + (r3 < 0.5 ? -1.0 : 1.0) * (wide + 0.34);
    float top = mix(1.70, 1.02, bed);
    surface = mix(surface, vec3(0.10, 0.09, 0.08), shape(f, vec2(at - 0.02, 0.0), vec2(at + 0.02, top - 0.26), soft));
    warm = shape(f, vec2(at - 0.19, top - 0.30), vec2(at + 0.19, top), soft);
    surface = mix(surface, vec3(0.86, 0.78, 0.64), warm);
    if (max(back, seat) > 0.5) p = vec3(f, -2.75);
  }
  float daylight = mix(0.42, 0.10, sqrt(deep));
  vec3 room = surface * daylight;

  float lampX = size.x * 0.5;
  float pool = exp(-distance(p, vec3(lampX, 2.5, -1.7)) * 0.62);
  vec3 lamp = mix(vec3(1.0, 0.54, 0.21), vec3(1.0, 0.68, 0.36), r2);
  vec3 lit = surface * lamp * (0.24 + 2.1 * pool) + lamp * warm * 1.1;

  // Curtains hang from both sides; most rooms have them drawn, some stand open.
  float drawn = r1 < 0.46 ? 0.5 : (r1 < 0.74 ? 0.24 + 0.2 * r2 : 0.03 + 0.1 * r3);
  float edge = min(vAt.x, size.x - vAt.x) / size.x;
  float curtain = 1.0 - smoothstep(drawn - 0.012, drawn + 0.002, edge);
  float phase = vAt.x * (52.0 + 14.0 * r3) + sin(vAt.x * 7.0 + seed * 40.0) * 2.4;
  // Folds fade to their average before they get thinner than a pixel.
  float crisp = 1.0 - smoothstep(0.5, 2.2, fwidth(phase));
  float folds = 0.5 + 0.5 * sin(phase) * crisp;
  float drape = 0.5 + 0.5 * sin(vAt.x * 11.0 + seed * 23.0);
  vec3 cloth = vec3(0.72, 0.73, 0.73) * (0.74 + 0.18 * folds + 0.08 * drape);
  float density = 0.74 + 0.16 * folds;
  if (r3 > 0.91 && kind < 0.5) {
    // Zebra blind instead of curtains.
    curtain = step(size.y * (0.1 + 0.4 * r1), vAt.y);
    float bands = vAt.y * 6.6;
    float slat = mix(step(0.5, fract(bands)), 0.5, smoothstep(0.3, 1.0, fwidth(bands)));
    cloth = mix(vec3(0.46, 0.44, 0.42), vec3(0.66, 0.65, 0.63), slat);
    density = mix(0.92, 0.7, slat);
  }
  float cover = curtain * density;
  if (kind > 1.5) { cover = 0.0; room *= 0.75; }

  vec3 base = mix(room, cloth, cover);
  float occupied = step(0.25, vPane.w - kind);
  float switched = occupied * smoothstep(0.35 + 0.5 * r3, 0.45 + 0.5 * r3, uNight);
  // Every room of the storey under the pointer has its lights on, by day as well.
  float power = mix(mix(0.9, 1.75, uNight), mix(1.5, 1.9, uNight), chosen);
  switched = max(switched, chosen * (0.78 + 0.22 * r2));
  vec3 through = mix(lit, cloth * lamp * (0.34 + 0.75 * exp(-abs(vAt.y - 1.75) * 0.8)), cover);
  if (kind > 0.5 && kind < 1.5) {
    base = vec3(0.46, 0.52, 0.52);
    through = vec3(0.55, 0.40, 0.25);
  }
  diffuseColor.rgb = base * mix(1.0, 0.55, uNight);
  paneGlow = through * switched * power;
}
`;

export interface BuildingTextures {
  deck: Texture | null;
}

/** Baked per vertex: how open a place is, and how much light it gets from lit windows and lamps. */
export const SHADE_VERTEX_HEAD = 'attribute float aOpen;\nattribute float aWarm;\nvarying float vOpen;\nvarying float vWarm;\n';
export const SHADE_VERTEX_BODY = 'vOpen = aOpen;\nvWarm = aWarm;\n';
export const SHADE_FRAGMENT_HEAD = 'varying float vOpen;\nvarying float vWarm;\n';
/** Light from the rooms falls on balconies, ceilings and reveals at night. */
export const LAMP_SPILL = 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.62, 0.30) * vWarm * vWarm * uNight * 8.0;\n';

/** Reflection of the sky and the town; every pane is set a hair off true. */
const PANE_MIRROR = /* glsl */ `
{
  vec3 eye = normalize(vWorldP - cameraPosition);
  float warp = sin(vAt.x * 2.1 + vPane.z * 50.0) * 0.006 + sin(vAt.y * 2.7 + vPane.z * 90.0) * 0.006;
  vec3 tilt = vec3(hash1(vPane.z + 2.2) - 0.5, hash1(vPane.z + 5.5) - 0.5, hash1(vPane.z + 7.1) - 0.5) * 0.028;
  vec3 n = normalize(vPaneN + tilt + warp);
  float fresnel = 0.085 + 0.915 * pow(1.0 - max(dot(-eye, n), 0.0), 5.0);
  outgoingLight = mix(outgoingLight, mirrorSky(reflect(eye, n)), fresnel * mix(1.0, 0.8, uNight));
}
`;

/** All facade materials of one block, keyed like the geometry parts. */
export function createBuildingMaterials(textures: BuildingTextures, floors: FloorState): Record<BuildingPart, Material> {
  const make = floorMaterial(floors);
  const occlusion = 'vOpen';
  const open: Partial<Patch> = {
    vertexHead: SHADE_VERTEX_HEAD,
    vertexBody: SHADE_VERTEX_BODY,
    fragmentHead: SHADE_FRAGMENT_HEAD,
    occlusion,
  };
  /** The storey under the pointer turns bronze: slab edge and frames strongly, walls as a warm wash. */
  const bronze = (share: number) => `diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, clamp(vGlow, 0.0, 1.0) * ${share.toFixed(2)});`;
  const bronzeGlow = (day: number, night: number) =>
    `totalEmissiveRadiance += diffuseColor.rgb * uAccent * clamp(vGlow, 0.0, 1.0) * mix(${day.toFixed(2)}, ${night.toFixed(2)}, uNight);`;

  return {
    wall: make(new MeshStandardMaterial({ color: '#f1efeb', roughness: 0.92, side: DoubleSide }), 'wall', {
      ...open,
      albedo: bronze(0.42),
      emissive: `${LAMP_SPILL}${bronzeGlow(0.42, 0.62)}`,
      light: SECTION,
    }),
    band: make(new MeshStandardMaterial({ color: '#373a42', roughness: 0.58, metalness: 0.08, side: DoubleSide }), 'band', {
      ...open,
      albedo: bronze(0.9),
      emissive: `${LAMP_SPILL}${bronzeGlow(0.7, 0.95)}`,
      light: SECTION,
    }),
    soffit: make(new MeshStandardMaterial({ color: '#6c6d71', roughness: 0.85 }), 'soffit', {
      ...open,
      // This side of a slab is the ceiling of the balconies below, so it lights up with them.
      vertexBody: `${SHADE_VERTEX_BODY}vGlow = uGlow[max(storey - 1, 0)];\n`,
      // Paving below throws light up, which the sky alone does not account for.
      occlusion: 'mix(vOpen, 1.0, 0.4)',
      emissive: /* glsl */ `
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.80, 0.62) * (1.0 - uNight) * 0.45;
        ${LAMP_SPILL}
        totalEmissiveRadiance += uAccent * clamp(vGlow, 0.0, 1.0) * mix(0.30, 0.34, uNight);
      `,
    }),
    frame: make(new MeshStandardMaterial({ color: '#25272a', roughness: 0.42, metalness: 0.45 }), 'frame', {
      ...open,
      albedo: bronze(0.7),
      emissive: bronzeGlow(0.4, 0.5),
    }),
    pane: make(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0, envMapIntensity: 0.9 }), 'pane', {
      ...open,
      vertexHead: `${open.vertexHead}${PANE_VERTEX_HEAD}`,
      vertexBody: `${open.vertexBody}${PANE_VERTEX_BODY}`,
      fragmentHead: `${open.fragmentHead}${REFLECTION_GLSL}${SHAPES_GLSL}${PANE_FRAGMENT_HEAD}`,
      occlusion: 'mix(vOpen, 1.0, 0.35)',
      albedo: PANE_ALBEDO,
      emissive: 'totalEmissiveRadiance += paneGlow;',
      light: PANE_MIRROR,
    }),
    glass: make(
      new MeshStandardMaterial({ color: '#8fc6c4', roughness: 0.2, transparent: true, opacity: 0.24, depthWrite: false, side: DoubleSide, envMapIntensity: 0.6 }),
      'glass',
      {
        fragmentHead: REFLECTION_GLSL,
        light: /* glsl */ `
          vec3 eye = normalize(vWorldP - cameraPosition);
          vec3 n = inverseTransformDirection(normal, viewMatrix);
          float fresnel = 0.07 + 0.93 * pow(1.0 - abs(dot(eye, n)), 5.0);
          outgoingLight = mix(outgoingLight, mirrorSky(reflect(eye, n)), fresnel * 0.8);
          diffuseColor.a = mix(diffuseColor.a, 0.72, fresnel);
          float on = clamp(vGlow, 0.0, 1.0);
          outgoingLight = mix(outgoingLight, uAccent * mix(1.15, 0.8, uNight), on * 0.6);
          diffuseColor.a = mix(diffuseColor.a, 0.42, on);
        `,
      },
    ),
    clear: make(
      new MeshStandardMaterial({ color: '#dfe6e4', roughness: 0.1, transparent: true, opacity: 0.05, depthWrite: false, side: DoubleSide, envMapIntensity: 0.4 }),
      'clear',
      {
        fragmentHead: REFLECTION_GLSL,
        light: /* glsl */ `
          vec3 eye = normalize(vWorldP - cameraPosition);
          vec3 n = inverseTransformDirection(normal, viewMatrix);
          float fresnel = 0.05 + 0.95 * pow(1.0 - abs(dot(eye, n)), 5.0);
          outgoingLight = mix(outgoingLight, mirrorSky(reflect(eye, n)), fresnel);
          diffuseColor.a = mix(diffuseColor.a, 0.85, fresnel);
        `,
      },
    ),
    deck: make(new MeshStandardMaterial({ color: textures.deck ? '#ffffff' : '#a9a49b', map: textures.deck, roughness: 0.82 }), 'deck', {
      ...open,
      emissive: `${LAMP_SPILL}${bronzeGlow(0.3, 0.6)}`,
    }),
    screen: make(
      new MeshStandardMaterial({ color: '#cfe6e4', roughness: 0.45, transparent: true, opacity: 0.6, depthWrite: false }),
      'screen',
      { light: 'outgoingLight = mix(outgoingLight, uAccent * mix(1.5, 1.1, uNight), clamp(vGlow, 0.0, 1.0) * 0.85);' },
    ),
    decor: make(new MeshStandardMaterial({ roughness: 0.85 }), 'decor', {
      ...open,
      vertexHead: `${SHADE_VERTEX_HEAD}attribute vec3 aTint;\nvarying vec3 vTint;\n`,
      vertexBody: `${SHADE_VERTEX_BODY}vTint = aTint;\n`,
      fragmentHead: `${SHADE_FRAGMENT_HEAD}varying vec3 vTint;\n`,
      albedo: 'diffuseColor.rgb = vTint;',
      emissive: LAMP_SPILL,
    }),
    metal: make(new MeshStandardMaterial({ color: '#1e2023', roughness: 0.5, metalness: 0.5 }), 'metal'),
  };
}
