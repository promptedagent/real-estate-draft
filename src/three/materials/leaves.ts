import { DoubleSide, MeshStandardMaterial, type Texture } from 'three';
import type { Patch } from './patch.ts';

export const leafMaterial = (map: Texture): MeshStandardMaterial =>
  new MeshStandardMaterial({ map, alphaTest: 0.42, side: DoubleSide, vertexColors: true, roughness: 0.78 });

export const LEAVES: Partial<Patch> = {
  // Cards are lit by the shape of the whole plant, not by which side faces the camera.
  normal: 'normal = normalize(vNormal);',
  // Colours fade in the dark, most of all in the open land across the street where no lamp stands.
  albedo: /* glsl */ `
    float wild = smoothstep(40.0, 47.0, vWorldP.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.78, 0.94, 1.06) * mix(1.0, 0.55, wild), uNight * mix(0.35, 0.78, wild));
  `,
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.68, 0.40) * uNight * 0.07 * smoothstep(5.0, 0.0, vWorldP.y) * (1.0 - wild);',
  light: /* glsl */ `
    // Low sunlight passes through the leaves and draws a bright rim.
    float through = pow(max(dot(normalize(vWorldP - cameraPosition), uSun), 0.0), 2.0) * (1.0 - uNight);
    outgoingLight += diffuseColor.rgb * vec3(1.05, 0.92, 0.30) * through * 0.42;
    // Leaves keep their colour in full sun instead of burning out.
    float bright = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
    if (bright > 0.42) outgoingLight *= (0.42 + 0.30 * (1.0 - exp((0.42 - bright) * 2.0))) / bright;
  `,
};
