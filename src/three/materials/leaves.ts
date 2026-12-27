import { DoubleSide, MeshStandardMaterial, type Texture } from 'three';
import type { Patch } from './patch.ts';

export const leafMaterial = (map: Texture): MeshStandardMaterial =>
  new MeshStandardMaterial({ map, alphaTest: 0.42, side: DoubleSide, vertexColors: true, roughness: 0.78 });

export const LEAVES: Partial<Patch> = {
  // Cards are lit by the shape of the whole plant, not by which side faces the camera.
  normal: 'normal = normalize(vNormal);',
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.68, 0.40) * uNight * 0.07 * smoothstep(5.0, 0.0, vWorldP.y);',
  light: /* glsl */ `
    // Low sunlight passes through the leaves and draws a bright rim.
    float through = pow(max(dot(normalize(vWorldP - cameraPosition), uSun), 0.0), 2.0) * (1.0 - uNight);
    outgoingLight += diffuseColor.rgb * vec3(1.15, 0.90, 0.32) * through * 0.55;
  `,
};
