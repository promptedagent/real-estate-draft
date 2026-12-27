import { AdditiveBlending, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial, Vector4, type Material, type Texture } from 'three';
import type { SitePart } from '../exterior/siteGeometry.ts';
import { stage } from '../stage.ts';
import { REFLECTION_GLSL } from './atmosphere.ts';
import { LAMP_SPILL, SHADE_FRAGMENT_HEAD, SHADE_VERTEX_BODY, SHADE_VERTEX_HEAD } from './building.ts';
import { leafMaterial, LEAVES } from './leaves.ts';
import { patchMaterial, type Patch } from './patch.ts';

export interface SiteTextures {
  pavers: Texture;
  stone: Texture;
  asphalt: Texture;
  lawn: Texture;
  foliage: Texture;
}

/** Soft pools of light under the outdoor lamps, without real lights or shadows. */
const lampGlsl = (count: number) => /* glsl */ `
uniform vec4 uLamps[${count}];
vec3 lampLight(vec3 p, vec3 n) {
  float sum = 0.0;
  for (int i = 0; i < ${count}; i++) {
    vec3 d = uLamps[i].xyz - p;
    float q = dot(d, d);
    float reach = uLamps[i].w;
    float fall = max(0.0, 1.0 - q / (reach * reach));
    sum += max(dot(n, d) / sqrt(q + 0.01), 0.0) * fall * fall * 34.0 / (q + 5.0);
  }
  return vec3(1.0, 0.70, 0.42) * sum;
}
`;

export const WATER_GLSL = /* glsl */ `
vec3 waterNormal(vec2 p, float scale, float strength) {
  vec2 q = p * scale;
  float t = uTime * 0.6;
  float a = cos(q.x * 1.9 + q.y * 0.7 + t) + 0.7 * cos(q.x * -1.1 + q.y * 2.3 - t * 1.3) + 0.45 * cos(q.x * 4.3 + q.y * 3.1 + t * 1.7);
  float b = cos(q.y * 2.1 - q.x * 0.6 - t * 0.9) + 0.7 * cos(q.y * 1.3 + q.x * 2.7 + t) + 0.45 * cos(q.y * 5.1 - q.x * 3.7 + t * 1.5);
  return normalize(vec3(a * strength, 1.0, b * strength));
}
`;

/** Share by which a tree has dissolved because it stands between a low camera and the building. */
export const CLEARING_GLSL = /* glsl */ `
uniform float uClearing;
float inTheWay(vec3 root) {
  vec2 axis = vec2(0.0, -8.0) - cameraPosition.xz;
  float reach = max(length(axis), 1.0);
  float along = dot(root.xz - cameraPosition.xz, axis / reach);
  return uClearing * smoothstep(-8.0, 8.0, reach - 32.0 - along) * (1.0 - smoothstep(16.0, 34.0, cameraPosition.y));
}
`;

const time = { uTime: stage.time };

/** Soft pools of light around knee-high lamps. */
export const createGlimMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    uniforms: { uNight: stage.night },
    vertexShader: /* glsl */ `
      varying vec2 vAcross;
      void main() {
        vAcross = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying vec2 vAcross;
      void main() {
        float near = max(0.0, 1.0 - length(vAcross));
        gl_FragColor = vec4(vec3(1.0, 0.63, 0.30) * near * near * (0.10 + 0.55 * near * near) * uNight, 1.0);
      }`,
  });

export function createSiteMaterials(textures: SiteTextures, lamps: readonly (readonly [number, number, number, number])[]) {
  const uniforms = { uLamps: { value: lamps.map((l) => new Vector4(...l)) } };
  const lampHead = lampGlsl(lamps.length);
  const lit = /* glsl */ `
    if (uNight > 0.01) totalEmissiveRadiance += diffuseColor.rgb * lampLight(vWorldP, inverseTransformDirection(normal, viewMatrix)) * uNight;
    ${LAMP_SPILL}
  `;
  const open: Partial<Patch> = {
    vertexHead: SHADE_VERTEX_HEAD,
    vertexBody: SHADE_VERTEX_BODY,
    occlusion: 'vOpen',
  };
  const surface = (key: string, map: Texture, options: { color?: string; roughness?: number } = {}) =>
    patchMaterial(new MeshStandardMaterial({ map, color: options.color ?? '#ffffff', roughness: options.roughness ?? 0.88 }), {
      key: `site-${key}`,
      ...open,
      uniforms,
      fragmentHead: `${SHADE_FRAGMENT_HEAD}${lampHead}`,
      emissive: lit,
    });

  const parts: Record<SitePart, Material> = {
    solid: patchMaterial(new MeshStandardMaterial({ side: DoubleSide }), {
      key: 'site-solid',
      uniforms,
      vertexHead: `${open.vertexHead}attribute vec3 aTint;\nattribute vec2 aSurface;\nvarying vec3 vTint;\nvarying vec2 vSurface;\n`,
      vertexBody: `${open.vertexBody}vTint = aTint;\nvSurface = aSurface;\n`,
      fragmentHead: `${SHADE_FRAGMENT_HEAD}varying vec3 vTint;\nvarying vec2 vSurface;\n${lampHead}`,
      albedo: 'diffuseColor.rgb = vTint;',
      surface: 'roughnessFactor = vSurface.x;\nmetalnessFactor = vSurface.y;',
      emissive: `${lit}\ntotalEmissiveRadiance += vec3(1.0, 0.86, 0.66) * step(0.9, vSurface.y) * uNight * 0.55;`,
      occlusion: open.occlusion,
    }),
    pavers: surface('pavers', textures.pavers),
    stone: surface('stone', textures.stone, { color: '#f4efe6', roughness: 0.8 }),
    asphalt: surface('asphalt', textures.asphalt, { color: '#b9b8b6', roughness: 0.95 }),
    lawn: surface('lawn', textures.lawn, { color: '#dfe0cf', roughness: 1 }),
    water: patchMaterial(new MeshStandardMaterial({ color: '#58b7c0', roughness: 0.2 }), {
      key: 'site-water',
      uniforms: { ...time },
      fragmentHead: `uniform float uTime;\n${REFLECTION_GLSL}\n${WATER_GLSL}`,
      light: /* glsl */ `
        vec3 eye = normalize(vWorldP - cameraPosition);
        vec3 wave = waterNormal(vWorldP.xz, 1.5, 0.035);
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(-eye, wave), 0.0), 5.0);
        // Light bending through the surface draws a bright net on the floor.
        vec2 q = vWorldP.xz * 1.35 + wave.xz * 5.0;
        float net = pow(abs(sin(q.x * 1.7 + sin(q.y * 1.9 + uTime * 0.4)) * sin(q.y * 1.6 + sin(q.x * 2.1 - uTime * 0.3))), 0.35);
        vec3 body = mix(vec3(0.10, 0.42, 0.47), vec3(0.30, 0.66, 0.68), 1.0 - net * 0.75);
        body = mix(body, vec3(0.05, 0.42, 0.50) * (0.75 + 0.5 * (1.0 - net)), uNight);
        outgoingLight = mix(body, mirrorSky(reflect(eye, wave)), fresnel);
      `,
    }),
    lamp: new MeshBasicMaterial({ color: '#ffffff' }),
    glazing: patchMaterial(new MeshStandardMaterial({ color: '#15181a', roughness: 0.1 }), {
      key: 'site-glazing',
      fragmentHead: REFLECTION_GLSL,
      emissive: 'totalEmissiveRadiance += vec3(1.0, 0.72, 0.44) * uNight * 0.42;',
      light: /* glsl */ `
        vec3 eye = normalize(vWorldP - cameraPosition);
        vec3 out3 = inverseTransformDirection(normal, viewMatrix);
        float fresnel = 0.10 + 0.90 * pow(1.0 - abs(dot(eye, out3)), 5.0);
        outgoingLight = mix(outgoingLight, mirrorSky(reflect(eye, out3)), fresnel);
      `,
    }),
  };
  const lampMaterial = parts.lamp as MeshBasicMaterial;

  const leaves = (extra: Partial<Patch> & { key: string }) => patchMaterial(leafMaterial(textures.foliage), { ...LEAVES, ...extra });
  const foliage = leaves({ key: 'foliage' });
  const countryFoliage = leaves({
    key: 'country-foliage',
    uniforms: { uClearing: stage.clearing },
    vertexHead: `varying float vGone;\n${CLEARING_GLSL}`,
    vertexBody: 'vGone = inTheWay((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);\nif (vGone > 0.995) transformed *= 0.0;\n',
    fragmentHead: 'varying float vGone;\n',
    fragmentStart: 'if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vGone) discard;',
  });
  return { parts, foliage, countryFoliage, lampMaterial };
}

export type SiteMaterials = ReturnType<typeof createSiteMaterials>;
