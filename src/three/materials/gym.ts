import { MeshStandardMaterial, ShaderMaterial, Vector2, Vector4 } from 'three';
import { gymLines, type GymSpace } from '../exterior/gym.ts';
import { atmosphereUniforms, SKY_GLSL } from './atmosphere.ts';
import { patchMaterial } from './patch.ts';

/** The fitness room is lit by three long lines on its ceiling, worked out instead of real lights. */
export function createGymMaterial(space: GymSpace): MeshStandardMaterial {
  const [a, b, c, height, x0, x1] = gymLines(space);
  return patchMaterial(new MeshStandardMaterial({ envMapIntensity: 0.6 }), {
    key: 'gym',
    uniforms: { uLines: { value: new Vector4(a, b, c, height) }, uEnds: { value: new Vector2(x0, x1) } },
    vertexHead: /* glsl */ `
      attribute vec3 aTint;
      attribute vec2 aSurface;
      attribute float aGlow;
      attribute float aOpen;
      varying vec3 vTint;
      varying vec2 vSurface;
      varying float vShine;
      varying float vOpen;
      varying vec3 vAt;
      varying vec3 vFace;
    `,
    vertexBody: 'vTint = aTint;\nvSurface = aSurface;\nvShine = aGlow;\nvOpen = aOpen;\nvAt = position;\nvFace = normal;\n',
    fragmentHead: /* glsl */ `
      varying vec3 vTint;
      varying vec2 vSurface;
      varying float vShine;
      varying float vOpen;
      varying vec3 vAt;
      varying vec3 vFace;
      uniform vec4 uLines;
      uniform vec2 uEnds;
      float fromLine(float z, vec3 n) {
        vec3 d = vec3(0.0, uLines.w - vAt.y, z - vAt.z);
        float far = sqrt(dot(d, d) + 0.04);
        float share = (atan((uEnds.y - vAt.x) / far) - atan((uEnds.x - vAt.x) / far)) / 3.14159;
        return max(dot(n, d) / far * 0.86 + 0.14, 0.0) * share / far;
      }
    `,
    albedo: 'diffuseColor.rgb = vTint;',
    surface: 'roughnessFactor = vSurface.x;\nmetalnessFactor = vSurface.y;',
    occlusion: 'vOpen * 0.4',
    emissive: /* glsl */ `
      vec3 inward = normalize(vFace);
      float lines = fromLine(uLines.x, inward) + fromLine(uLines.y, inward) + fromLine(uLines.z, inward);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.77, 0.52) * (lines * 1.05 + 0.13) * vOpen * mix(0.95, 2.1, uNight);
      totalEmissiveRadiance += vec3(1.0, 0.80, 0.56) * vShine * mix(1.5, 2.2, uNight);
    `,
  });
}

/**
 * What the mirrors show behind the windows: terrace, planting and forecourt up to the trees
 * along the street, worked out on the ground plane, and the sky above them.
 */
export const createGymView = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: atmosphereUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vP = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      varying vec3 vP;
      float speck(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
        return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vP - cameraPosition);
        float bearing = d.x / max(-d.z, 0.05);
        float trees = 0.085 + 0.030 * sin(bearing * 17.0) + 0.022 * sin(bearing * 41.0 + 1.3) + 0.012 * sin(bearing * 97.0);
        vec2 at = vec2(bearing, d.y);
        float dapple = speck(at * 34.0) * 0.45 + speck(at * 90.0) * 0.35 + speck(at * 210.0) * 0.2;
        vec3 leaves = mix(mix(vec3(0.13, 0.15, 0.06), vec3(0.40, 0.36, 0.14), dapple), mix(vec3(0.010, 0.016, 0.022), vec3(0.05, 0.045, 0.035), dapple), uNight);
        // Low sun outside is far brighter than the room, at night the lamps of the forecourt remain.
        vec3 color = mix(leaves, skyColor(normalize(vec3(d.x, max(d.y, 0.02), -d.z))), smoothstep(-0.008, 0.012, d.y - trees));
        if (d.y < -0.004) {
          float far = vP.y * -d.z / -d.y;
          vec3 paving = mix(vec3(0.46, 0.38, 0.31), vec3(0.075, 0.060, 0.050), uNight);
          vec3 deck = mix(vec3(0.50, 0.31, 0.17), vec3(0.14, 0.080, 0.042), uNight);
          vec3 ground = mix(deck, leaves * 1.1, smoothstep(4.7, 5.1, far));
          ground = mix(ground, paving, smoothstep(6.3, 6.7, far));
          color = mix(ground, leaves, smoothstep(15.0, 24.0, far));
        }
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
