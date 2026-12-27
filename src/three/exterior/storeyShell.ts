import { Color, Mesh, ShaderMaterial } from 'three';
import { MeshBuilder } from '../geometry/MeshBuilder.ts';
import { SKY_GLSL } from '../materials/atmosphere.ts';
import { ORDER } from '../order.ts';
import { stage, type FloorState } from '../stage.ts';
import { FLOOR_SLOTS } from './buildingGeometry.ts';
import { BALUSTRADE, SLAB_BELOW, type Massing } from './massing.ts';

// A case of tinted light around each storey, balconies and terraces included. It has the
// same outline as the volumes that pick a storey, so what lights up is what opens.

/** Keeps the case clear of slab edges and balcony glass. */
const GAP = 0.05;

export function storeyShell(m: Massing): MeshBuilder {
  // Distances in metres to the left, right, lower and upper edge of each face.
  const b = new MeshBuilder({ attributes: { aFloor: 1, aEdge: 4 } });
  const face = (p: readonly [number, number, number], along: readonly [number, number], y1: number, bottom: number, top: number) => {
    const length = Math.hypot(...along);
    const [nx, nz] = [-along[1] / length, along[0] / length];
    const ids = [[0, p[1]], [1, p[1]], [1, y1], [0, y1]].map(([s, y]) => {
      b.set('aEdge', s * length, (1 - s) * length, y - bottom, top - y);
      return b.vertex(p[0] + along[0] * s, y, p[2] + along[1] * s, nx, 0, nz, 0, 0);
    });
    b.triangle(ids[0], ids[1], ids[2]);
    b.triangle(ids[0], ids[2], ids[3]);
  };

  const z0 = -m.depth - m.balcony - GAP;
  const z1 = m.balcony + GAP;
  for (const l of m.levels) {
    b.set('aFloor', l.level);
    const bottom = l.y - SLAB_BELOW - GAP;
    const top = l.top - SLAB_BELOW - GAP;
    const step = l.y + BALUSTRADE;
    const [a, c] = [l.x0 - m.balcony - GAP, l.x1 + m.balcony + GAP];
    const [left, right] = [l.slabX0 - GAP, l.slabX1 + GAP];
    face([a, bottom, z1], [c - a, 0], top, bottom, top);
    face([c, bottom, z0], [a - c, 0], top, bottom, top);
    for (const [wall, end, sign] of [[c, right, 1], [a, left, -1]] as const) {
      const terrace = Math.abs(end - wall) > 0.2;
      const [from, to] = sign > 0 ? [z1, z0] : [z0, z1];
      face([wall, terrace ? step : bottom, from], [0, to - from], top, bottom, top);
      if (!terrace) continue;
      // The open terrace is as high as its balustrade.
      face([end, bottom, from], [0, to - from], step, bottom, step);
      const [x0, x1] = sign > 0 ? [wall, end] : [end, wall];
      face([x0, bottom, z1], [x1 - x0, 0], step, bottom, step);
      face([x1, bottom, z0], [x0 - x1, 0], step, bottom, step);
    }
  }
  return b;
}

const VERTEX = /* glsl */ `
attribute float aFloor;
attribute vec4 aEdge;
uniform float uLift[${FLOOR_SLOTS}];
uniform float uFade[${FLOOR_SLOTS}];
uniform float uGlow[${FLOOR_SLOTS}];
varying vec4 vEdge;
varying vec3 vP;
varying vec3 vN;
varying float vGlow;
void main() {
  int storey = int(aFloor + 0.5);
  vGlow = uGlow[storey] * uFade[storey];
  vEdge = aEdge;
  vec4 world = modelMatrix * vec4(position.x, position.y + uLift[storey], position.z, 1.0);
  vP = world.xyz;
  vN = normal;
  // Storeys that are not chosen shrink to a point.
  gl_Position = vGlow > 0.004 ? projectionMatrix * viewMatrix * world : vec4(0.0, 0.0, 2.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
${SKY_GLSL}
uniform vec3 uAccent;
varying vec4 vEdge;
varying vec3 vP;
varying vec3 vN;
varying float vGlow;
float rim(float d, float width) { return 1.0 - smoothstep(width, width + fwidth(d) * 1.4, d); }
void main() {
  // Light runs from the middle of the storey to both ends.
  float reach = smoothstep(0.0, 1.0, vGlow * 1.7 - 0.7 * min(1.0, abs(vP.x) / 27.0));
  float lines = max(max(rim(vEdge.z, 0.07), rim(vEdge.w, 0.045)), max(rim(vEdge.x, 0.045), rim(vEdge.y, 0.045)));
  vec3 eye = normalize(vP - cameraPosition);
  float body = 0.10 + 0.16 * exp(-vEdge.z * 1.1) + 0.12 * pow(1.0 - abs(dot(eye, vN)), 3.0);
  float amount = mix(body, 0.95, lines) * reach;
  gl_FragColor = vec4(uAccent * mix(1.75, 1.0, uNight), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // By day the case tints what is behind it, at night it adds light.
  gl_FragColor = vec4(gl_FragColor.rgb * amount, amount * mix(0.9, 0.35, uNight));
}
`;

export function createStoreyShell(m: Massing, floors: FloorState): Mesh {
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uLift: floors.lift,
      uFade: floors.fade,
      uGlow: floors.glow,
      uNight: stage.night,
      uSun: stage.sun,
      uMoon: stage.moon,
      uAccent: { value: new Color('#d9a65f') },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  });
  const mesh = new Mesh(storeyShell(m).toGeometry(), material);
  mesh.name = 'storey-shell';
  mesh.frustumCulled = false;
  mesh.renderOrder = ORDER.glass + 1;
  return mesh;
}
