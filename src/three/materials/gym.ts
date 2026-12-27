import { MeshStandardMaterial, ShaderMaterial, Vector2, Vector4 } from 'three';
import { gymLines, type GymSpace } from '../exterior/gym.ts';
import { atmosphereUniforms, REFLECTION_GLSL, SKY_GLSL } from './atmosphere.ts';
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

/** What the mirrors show behind the windows: the street side of the sky, turned around. */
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
      ${REFLECTION_GLSL}
      varying vec3 vP;
      void main() {
        vec3 d = normalize(vP - cameraPosition);
        gl_FragColor = vec4(mirrorSky(vec3(d.x, d.y, -d.z)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
