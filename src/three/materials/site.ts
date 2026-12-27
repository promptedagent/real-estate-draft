import { AdditiveBlending, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial, Vector4, type Material, type Texture } from 'three';
import { POOL, type SitePart } from '../exterior/siteGeometry.ts';
import { stage } from '../stage.ts';
import { REFLECTION_GLSL } from './atmosphere.ts';
import { LAMP_SPILL, SHADE_FRAGMENT_HEAD, SHADE_VERTEX_BODY, SHADE_VERTEX_HEAD, SHAPES_GLSL } from './building.ts';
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

/** Glow around the head of a lamp; it always faces the visitor. */
export const createHaloMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uNight: stage.night },
    vertexShader: /* glsl */ `
      varying vec2 vAcross;
      void main() {
        vAcross = position.xy;
        vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        // A little in front of the lamp, so that its head does not cut the glow in half.
        centre.xyz += normalize(-centre.xyz) * 0.5;
        centre.xy += position.xy * (0.7 - centre.z * 0.006);
        gl_Position = projectionMatrix * centre;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying vec2 vAcross;
      void main() {
        float near = max(0.0, 1.0 - length(vAcross));
        gl_FragColor = vec4(vec3(1.0, 0.64, 0.32) * (near * near * 0.20 + pow(near, 6.0) * 0.55) * uNight, 1.0);
      }`,
  });

/** The pool, for the light it throws on its edge. */
const POOL_GLSL = /* glsl */ `
float offPool(vec2 p) {
  return length(max(max(vec2(${POOL.x0.toFixed(1)}, ${POOL.z0.toFixed(1)}) - p, p - vec2(${POOL.x1.toFixed(1)}, ${POOL.z1.toFixed(1)})), 0.0));
}
`;

export function createSiteMaterials(textures: SiteTextures, lamps: readonly (readonly [number, number, number, number])[]) {
  const uniforms = { uLamps: { value: lamps.map((l) => new Vector4(...l)) } };
  const lampHead = `${lampGlsl(lamps.length)}${POOL_GLSL}`;
  const lit = /* glsl */ `
    if (uNight > 0.01) {
      totalEmissiveRadiance += diffuseColor.rgb * lampLight(vWorldP, inverseTransformDirection(normal, viewMatrix)) * uNight;
      totalEmissiveRadiance += diffuseColor.rgb * vec3(0.05, 0.62, 0.70) * exp(-offPool(vWorldP.xz) * 1.15 - max(vWorldP.y, 0.0) * 0.9) * uNight * 0.55;
    }
    ${LAMP_SPILL}
  `;
  const open: Partial<Patch> = {
    vertexHead: SHADE_VERTEX_HEAD,
    vertexBody: SHADE_VERTEX_BODY,
    occlusion: 'vOpen',
  };
  const surface = (key: string, map: Texture, options: { color?: string; roughness?: number; albedo?: string } = {}) =>
    patchMaterial(new MeshStandardMaterial({ map, color: options.color ?? '#ffffff', roughness: options.roughness ?? 0.88 }), {
      key: `site-${key}`,
      ...open,
      uniforms,
      fragmentHead: `${SHADE_FRAGMENT_HEAD}${lampHead}`,
      albedo: options.albedo,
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
    asphalt: surface('asphalt', textures.asphalt, {
      color: '#b9b8b6',
      roughness: 0.95,
      // Even grey: the clouds of the texture would look like stains from further away.
      albedo: 'diffuseColor.rgb = mix(vec3(0.079, 0.079, 0.080), diffuseColor.rgb, 0.42);',
    }),
    lawn: surface('lawn', textures.lawn, { color: '#dfe0cf', roughness: 1 }),
    water: patchMaterial(new MeshStandardMaterial({ color: '#58b7c0', roughness: 0.2 }), {
      key: 'site-water',
      uniforms: { ...time },
      fragmentHead: `uniform float uTime;\n${REFLECTION_GLSL}\n${WATER_GLSL}`,
      light: /* glsl */ `
        vec3 eye = normalize(vWorldP - cameraPosition);
        vec3 wave = waterNormal(vWorldP.xz, 2.4, 0.03);
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(-eye, wave), 0.0), 5.0);
        // Light bending through the surface draws a bright net on the floor.
        vec2 q = vWorldP.xz * 4.1 + wave.xz * 14.0 + 0.8 * sin(vWorldP.zx * 0.9);
        float net = pow(abs(sin(q.x * 1.7 + sin(q.y * 1.9 + uTime * 0.4)) * sin(q.y * 1.6 + sin(q.x * 2.1 - uTime * 0.3))), 0.35);
        net = mix(net, 0.74, smoothstep(0.35, 1.5, max(fwidth(q.x), fwidth(q.y))));
        // Shallow at the steps, deeper towards the lounge, lamps below the water along both sides.
        float depth = smoothstep(${POOL.z1.toFixed(1)}, ${(POOL.z0 + 5).toFixed(1)}, vWorldP.z);
        float side = min(vWorldP.x - ${POOL.x0.toFixed(1)}, ${POOL.x1.toFixed(1)} - vWorldP.x);
        vec3 body = mix(vec3(0.25, 0.60, 0.63), vec3(0.09, 0.43, 0.50), depth) * (0.88 + 0.62 * (1.0 - net));
        float lamps = 0.40 + 0.75 * exp(-side * 0.8) * (0.6 + 0.4 * cos(vWorldP.z * 1.366));
        body = mix(body, vec3(0.03, 0.36, 0.43) * lamps * (0.86 + 0.4 * (1.0 - net)), uNight);
        outgoingLight = mix(body, mirrorSky(reflect(eye, wave)), fresnel);
      `,
    }),
    lamp: new MeshBasicMaterial({ color: '#ffffff' }),
    glazing: patchMaterial(new MeshStandardMaterial({ color: '#15181a', roughness: 0.1 }), {
      key: 'site-glazing',
      fragmentHead: `${REFLECTION_GLSL}${SHAPES_GLSL}`,
      // The room of the guard, worked out by ray: timber wall, desk, two screens and a lamp.
      emissive: /* glsl */ `
        vec3 into = normalize(vWorldP - cameraPosition);
        vec3 lo = vec3(9.8, 0.0, 15.4);
        vec3 hi = vec3(19.2, 3.1, 21.5);
        vec3 t = (mix(lo, hi, step(0.0, into)) - vWorldP) / into;
        float hit = min(t.x, min(t.y, t.z));
        vec3 p = vWorldP + into * hit;
        vec2 soft = fwidth(vWorldP.xy) * 1.4 + 0.004;
        vec3 inner = hit == t.y ? (into.y < 0.0 ? vec3(0.30, 0.26, 0.22) : vec3(0.72, 0.70, 0.66)) : vec3(0.60, 0.55, 0.47);
        if (hit == t.z && into.z < 0.0) {
          inner = mix(inner, vec3(0.34, 0.21, 0.12) * (0.82 + 0.18 * step(0.12, fract(p.x * 5.0))), shape(p.xy, vec2(9.8, 0.0), vec2(14.6, 2.5), soft));
          inner = mix(inner, vec3(0.10), shape(p.xy, vec2(15.6, 0.0), vec2(16.6, 2.15), soft));
          inner = mix(inner, vec3(0.80, 0.78, 0.72), shape(p.xy, vec2(17.3, 1.35), vec2(18.3, 2.0), soft));
        }
        float glow = 0.0;
        float reach = (vWorldP.z - 20.3) / max(-into.z, 0.02);
        if (into.z < 0.0 && reach < hit) {
          vec2 f = (vWorldP + into * reach).xy;
          float desk = shape(f, vec2(10.9, 0.0), vec2(17.6, 1.02), soft);
          float screens = shape(f, vec2(12.1, 1.1), vec2(12.75, 1.48), soft) + shape(f, vec2(12.85, 1.1), vec2(13.5, 1.48), soft);
          float shade = shape(f, vec2(16.3, 1.36), vec2(16.7, 1.58), soft);
          inner = mix(inner, vec3(0.13, 0.10, 0.08), max(desk, shape(f, vec2(16.47, 1.0), vec2(16.53, 1.4), soft)));
          inner = mix(inner, vec3(0.05), screens);
          if (desk > 0.5) p.z = 20.3;
          glow = shade;
        }
        float near = exp(-distance(p, vec3(14.5, 2.7, 18.6)) * 0.42);
        vec3 warm = vec3(1.0, 0.72, 0.44);
        totalEmissiveRadiance += inner * mix(vec3(0.16, 0.15, 0.14), warm * (0.16 + 1.5 * near), uNight) + warm * glow * mix(0.25, 1.5, uNight);
      `,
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
