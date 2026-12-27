import { ShaderChunk } from 'three';

// Film-like response used for the whole scene. Half of the curve works on brightness
// instead of on each channel, so a blue sky stays blue and white walls stay white.
const CURVE = /* glsl */ `
vec3 filmCurve(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 CustomToneMapping(vec3 color) {
  color = max(color * toneMappingExposure, vec3(0.0));
  float light = max(dot(color, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
  vec3 kept = color * (filmCurve(vec3(light)).x / light);
  return clamp(mix(filmCurve(color), min(kept, vec3(1.0)), 0.45), 0.0, 1.0);
}
`;

ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  CURVE,
);
