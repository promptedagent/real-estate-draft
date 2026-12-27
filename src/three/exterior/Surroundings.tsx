import { useEffect, useMemo } from 'react';
import {
  BoxGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Material,
} from 'three';
import { random } from '../geometry/MeshBuilder.ts';
import { REFLECTION_GLSL } from '../materials/atmosphere.ts';
import { patchMaterial } from '../materials/patch.ts';
import { CLEARING_GLSL, WATER_GLSL } from '../materials/site.ts';
import { ORDER } from '../order.ts';
import { stage, sunDirection } from '../stage.ts';
import { plantGeometry } from './plants.ts';
import { buildLand, countryTrees, SEA_LEVEL, townHouses } from './world.ts';

const UP = new Vector3(0, 1, 0);

const NOISE_GLSL = /* glsl */ `
float cellHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float softNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cellHash(i), cellHash(i + vec2(1, 0)), f.x), mix(cellHash(i + vec2(0, 1)), cellHash(i + vec2(1, 1)), f.x), f.y);
}
`;

const landMaterial = () =>
  patchMaterial(new MeshStandardMaterial({ roughness: 1 }), {
    key: 'land',
    vertexHead: 'varying vec3 vSlope;\n',
    vertexBody: 'vSlope = normal;\n',
    fragmentHead: `varying vec3 vSlope;\n${NOISE_GLSL}`,
    albedo: /* glsl */ `
      vec2 q = vWorldP.xz;
      float fields = softNoise(q * 0.016) * 0.6 + softNoise(q * 0.055) * 0.4;
      float scrub = softNoise(q * 0.21) * 0.6 + softNoise(q * 0.6) * 0.4;
      // Tufts and blades, which even out where they get smaller than a pixel.
      vec2 step2 = fwidth(q);
      float size = max(step2.x, step2.y);
      float tufts = mix(smoothstep(0.30, 0.74, softNoise(q * 3.3 + 7.0)), 0.5, smoothstep(0.10, 0.30, size));
      float blades = mix(softNoise(vec2(q.x * 13.0, q.y * 9.0)), 0.5, smoothstep(0.03, 0.09, size));
      float grain = softNoise(q * 1.9) * 0.45 + tufts * 0.35 + blades * 0.20;
      vec3 dry = vec3(0.36, 0.318, 0.185) * (0.58 + 0.84 * grain);
      vec3 green = vec3(0.165, 0.20, 0.08) * (0.48 + 1.04 * grain);
      vec3 rock = vec3(0.44, 0.41, 0.36);
      vec3 ground = mix(dry, green, smoothstep(0.22, 0.78, fields * 0.5 + scrub * 0.5));
      // Low scrub, denser where the ground is green. Its edge is ragged, or it would read as camouflage from above.
      vec2 spot = q * 0.62 + softNoise(q * 0.31) * 1.7;
      float bush = smoothstep(0.52, 0.98, softNoise(spot) + (scrub - 0.5) * 0.35 + (grain - 0.5) * 0.7) * (1.0 - smoothstep(0.5, 1.2, size));
      ground = mix(ground, vec3(0.115, 0.135, 0.055) * (0.75 + 0.7 * softNoise(spot + uSun.xz * 0.22)) * (0.7 + 0.6 * grain), bush * 0.55);
      // Fields and orchards: plots of different crops with rows and darker edges.
      vec2 turned = vec2(q.x * 0.94 + q.y * 0.34, q.y * 0.94 - q.x * 0.34) + (softNoise(q * 0.012) - 0.5) * 26.0;
      vec2 plot = turned / vec2(74.0, 48.0);
      vec2 lot = floor(plot);
      vec2 inside = min(fract(plot), 1.0 - fract(plot)) * vec2(74.0, 48.0);
      float crop = cellHash(lot + 3.7);
      vec3 tone = crop < 0.28 ? vec3(0.47, 0.38, 0.20) : crop < 0.52 ? vec3(0.20, 0.235, 0.095) : crop < 0.72 ? vec3(0.33, 0.235, 0.155) : vec3(0.29, 0.29, 0.13);
      float along = (cellHash(lot + 9.1) < 0.5 ? turned.x : turned.y) * 2.1;
      float rows = mix(0.5 + 0.5 * sin(along), 0.5, smoothstep(0.7, 2.4, fwidth(along)));
      tone *= (0.80 + 0.34 * rows) * (0.86 + 0.28 * grain);
      tone = mix(vec3(0.11, 0.13, 0.055), tone, smoothstep(0.6, 2.2, min(inside.x, inside.y)));
      float tilled = smoothstep(96.0, 150.0, length(q)) * (1.0 - smoothstep(30.0, 80.0, vWorldP.y)) * smoothstep(-300.0, -240.0, q.y) * step(0.16, cellHash(lot + 5.3));
      ground = mix(ground, tone, tilled * 0.82);
      float steep = 1.0 - normalize(vSlope).y;
      ground = mix(ground, rock, smoothstep(0.10, 0.34, steep + (scrub - 0.5) * 0.16) * smoothstep(60.0, 190.0, vWorldP.y));
      ground = mix(vec3(0.62, 0.55, 0.42), ground, smoothstep(-1.6, 1.2, vWorldP.y + (scrub - 0.5) * 1.2 + step(-200.0, vWorldP.z) * 6.0));
      diffuseColor.rgb = ground;
    `,
  });

const seaMaterial = () =>
  patchMaterial(new MeshStandardMaterial({ roughness: 0.3 }), {
    key: 'sea',
    uniforms: { uTime: stage.time },
    fragmentHead: `uniform float uTime;\n${REFLECTION_GLSL}\n${WATER_GLSL}`,
    light: /* glsl */ `
      vec3 eye = normalize(vWorldP - cameraPosition);
      float reach = length(vWorldP - cameraPosition);
      vec3 wave = waterNormal(vWorldP.xz, 0.16, 0.05 * exp(-reach * 0.0012));
      float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(-eye, wave), 0.0), 5.0);
      vec3 shallow = vec3(0.09, 0.34, 0.38);
      vec3 deep = vec3(0.022, 0.115, 0.20);
      vec3 body = mix(shallow, deep, smoothstep(-350.0, -620.0, vWorldP.z)) * mix(1.0, 0.05, uNight);
      vec3 r = reflect(eye, wave);
      r.y = abs(r.y);
      outgoingLight = mix(body, skyColor(r), fresnel * 0.72);
    `,
  });

const houseMaterial = () =>
  patchMaterial(new MeshStandardMaterial({ roughness: 0.92 }), {
    key: 'house',
    vertexHead: 'attribute vec4 aHouse;\nvarying vec3 vLocal;\nvarying vec3 vFace;\nvarying float vSeed;\n',
    vertexBody: 'vLocal = position * aHouse.xyz;\nvFace = normal;\nvSeed = aHouse.w;\n',
    fragmentHead: `varying vec3 vLocal;\nvarying vec3 vFace;\nvarying float vSeed;\nvec3 houseGlow;\n${NOISE_GLSL}`,
    albedo: /* glsl */ `
      vec3 wall = mix(vec3(0.80, 0.78, 0.74), vec3(0.72, 0.65, 0.55), step(0.55, vSeed) * fract(vSeed * 7.0));
      houseGlow = vec3(0.0);
      if (abs(vFace.y) < 0.5) {
        vec2 at = vec2(abs(vFace.x) > 0.5 ? vLocal.z : vLocal.x, vLocal.y) / vec2(3.3, 3.1);
        vec2 f = fract(at);
        vec2 soft = fwidth(at) * 0.7 + 0.01;
        float pane = smoothstep(0.22 - soft.x, 0.22 + soft.x, f.x) * (1.0 - smoothstep(0.76 - soft.x, 0.76 + soft.x, f.x))
          * smoothstep(0.2 - soft.y, 0.2 + soft.y, f.y) * (1.0 - smoothstep(0.78 - soft.y, 0.78 + soft.y, f.y));
        float slab = smoothstep(0.9 - soft.y, 0.9 + soft.y, f.y);
        float lamp = step(0.62, cellHash(floor(at) + floor(vSeed * 400.0)));
        diffuseColor.rgb = mix(wall, vec3(0.13, 0.15, 0.17), pane * 0.86);
        diffuseColor.rgb = mix(diffuseColor.rgb, wall * 0.68, slab * 0.6);
        houseGlow = vec3(1.0, 0.68, 0.36) * pane * lamp * 0.62;
      } else {
        diffuseColor.rgb = wall * 0.74;
      }
    `,
    emissive: 'totalEmissiveRadiance += houseGlow * uNight;',
  });

/** Soft ground shadow for things outside the reach of the shadow map. */
const shadeMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    uniforms: { uNight: stage.night, uClearing: stage.clearing },
    vertexShader: /* glsl */ `
      ${CLEARING_GLSL}
      varying vec2 vUv2;
      varying float vFar;
      varying float vStay;
      void main() {
        vUv2 = uv * 2.0 - 1.0;
        vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vFar = -p.z;
        vStay = 1.0 - inTheWay((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying vec2 vUv2;
      varying float vFar;
      varying float vStay;
      void main() {
        vec2 q = abs(vUv2);
        float shape = (1.0 - smoothstep(0.55, 1.0, q.x)) * (1.0 - smoothstep(0.55, 1.0, q.y));
        gl_FragColor = vec4(0.035, 0.045, 0.06, shape * 0.5 * (1.0 - 0.75 * uNight) * exp(-vFar * 0.0011) * vStay);
      }`,
  });

/** Land, sea, town and mountains. Drawn once, never interactive. */
export function Surroundings({ foliage }: { foliage: Material }) {
  const group = useMemo(() => {
    const root = new Group();
    const land = new Mesh(buildLand().toGeometry(), landMaterial());
    land.receiveShadow = true;
    land.renderOrder = ORDER.land;
    root.add(land);

    const sea = new Mesh(new PlaneGeometry(9000, 5200), seaMaterial());
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, SEA_LEVEL, -2820);
    sea.renderOrder = ORDER.land;
    root.add(sea);

    const houses = townHouses();
    const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    box.setAttribute('aHouse', new InstancedBufferAttribute(new Float32Array(houses.flatMap((h) => [h.w, h.h, h.d, h.seed])), 4));
    const town = new InstancedMesh(box, houseMaterial(), houses.length);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    houses.forEach((h, i) => town.setMatrixAt(i, matrix.compose(new Vector3(h.x, h.y, h.z), turn.setFromAxisAngle(UP, h.turn), new Vector3(h.w, h.h, h.d))));
    town.computeBoundingSphere();
    town.renderOrder = ORDER.country;
    root.add(town);

    const trees = countryTrees(1150);
    const colour = new Color();
    const rand = random(12);
    const near = (t: { x: number; z: number }) => Math.hypot(t.x, t.z) < 165;
    for (const [kind, far] of [['olive', false], ['olive', true], ['cypress', false], ['cypress', true]] as const) {
      const items = trees.filter((t) => t.seed > 0.82 === (kind === 'cypress') && near(t) !== far);
      const mesh = new InstancedMesh(plantGeometry(kind, far).toGeometry(), foliage, items.length);
      items.forEach((t, i) => {
        const size = kind === 'olive' ? t.scale * 1.5 : t.scale * 1.05;
        mesh.setMatrixAt(i, matrix.compose(new Vector3(t.x, t.y - 0.2, t.z), turn.setFromAxisAngle(UP, t.seed * 40), new Vector3(size, size, size)));
        mesh.setColorAt(i, colour.setRGB(0.8 + rand() * 0.4, 0.85 + rand() * 0.35, 0.75 + rand() * 0.25));
      });
      mesh.computeBoundingSphere();
      mesh.renderOrder = ORDER.country;
      root.add(mesh);
    }

    const shades = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadeMaterial(), houses.length + trees.length);
    const heading = Math.atan2(-sunDirection.x, -sunDirection.z);
    const reach = Math.hypot(sunDirection.x, sunDirection.z) / sunDirection.y;
    turn.setFromAxisAngle(UP, heading);
    [
      ...houses.map((h) => ({ x: h.x, y: h.y + 0.6, z: h.z, wide: (h.w + h.d) * 0.62, long: h.h * reach + h.d * 0.7 })),
      ...trees.map((t) => ({ x: t.x, y: t.y, z: t.z, wide: t.seed > 0.82 ? t.scale * 2.2 : t.scale * 5.4, long: t.scale * (t.seed > 0.82 ? 12 : 9) })),
    ].forEach((item, i) => {
      const at = new Vector3(item.x + Math.sin(heading) * item.long * 0.42, item.y + 0.12, item.z + Math.cos(heading) * item.long * 0.42);
      shades.setMatrixAt(i, matrix.compose(at, turn, new Vector3(item.wide, 1, item.long)));
    });
    shades.computeBoundingSphere();
    shades.renderOrder = ORDER.shades;
    root.add(shades);
    // Also visible through the windows in mirrors and on the polished floor.
    root.traverse((object) => object.layers.enableAll());
    return root;
  }, [foliage]);

  useEffect(
    () => () =>
      group.traverse((object) => {
        if (object instanceof Mesh) object.geometry.dispose();
      }),
    [group],
  );
  return <primitive object={group} />;
}
