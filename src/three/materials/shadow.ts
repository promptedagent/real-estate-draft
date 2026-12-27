import { ShaderChunk } from 'three';

// The built-in soft shadows turn five samples by a noise pattern. Still pictures show that
// pattern as a fine comb along every shadow edge. A tent filter (after Ignacio Castaño) reads
// its samples between the pixels of the shadow map and gives an even edge.

const NOISY = /shadow = \(\s*(?:texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample[^\n]*\n\s*){5}\) \* 0\.2;/;

const TENT = /* glsl */ `
shadow = 0.0;
vec2 at = shadowCoord.xy * shadowMapSize;
vec2 cell = floor( at + 0.5 );
vec2 part = at + 0.5 - cell;
cell = ( cell - 0.5 ) * texelSize;
if ( shadowMapSize.x > 1500.0 ) {
  vec2 w0 = 4.0 - 3.0 * part;
  vec2 w2 = 1.0 + 3.0 * part;
  vec2 o0 = cell + ( ( 3.0 - 2.0 * part ) / w0 - 2.0 ) * texelSize;
  vec2 o1 = cell + ( ( 3.0 + part ) / 7.0 ) * texelSize;
  vec2 o2 = cell + ( part / w2 + 2.0 ) * texelSize;
  shadow += w0.x * w0.y * texture( shadowMap, vec3( o0.x, o0.y, shadowCoord.z ) );
  shadow += 7.0 * w0.y * texture( shadowMap, vec3( o1.x, o0.y, shadowCoord.z ) );
  shadow += w2.x * w0.y * texture( shadowMap, vec3( o2.x, o0.y, shadowCoord.z ) );
  shadow += w0.x * 7.0 * texture( shadowMap, vec3( o0.x, o1.y, shadowCoord.z ) );
  shadow += 49.0 * texture( shadowMap, vec3( o1.x, o1.y, shadowCoord.z ) );
  shadow += w2.x * 7.0 * texture( shadowMap, vec3( o2.x, o1.y, shadowCoord.z ) );
  shadow += w0.x * w2.y * texture( shadowMap, vec3( o0.x, o2.y, shadowCoord.z ) );
  shadow += 7.0 * w2.y * texture( shadowMap, vec3( o1.x, o2.y, shadowCoord.z ) );
  shadow += w2.x * w2.y * texture( shadowMap, vec3( o2.x, o2.y, shadowCoord.z ) );
  shadow /= 144.0;
} else {
  vec2 w0 = 3.0 - 2.0 * part;
  vec2 w1 = 1.0 + 2.0 * part;
  vec2 o0 = cell + ( ( 2.0 - part ) / w0 - 1.0 ) * texelSize;
  vec2 o1 = cell + ( part / w1 + 1.0 ) * texelSize;
  shadow += w0.x * w0.y * texture( shadowMap, vec3( o0.x, o0.y, shadowCoord.z ) );
  shadow += w1.x * w0.y * texture( shadowMap, vec3( o1.x, o0.y, shadowCoord.z ) );
  shadow += w0.x * w1.y * texture( shadowMap, vec3( o0.x, o1.y, shadowCoord.z ) );
  shadow += w1.x * w1.y * texture( shadowMap, vec3( o1.x, o1.y, shadowCoord.z ) );
  shadow /= 16.0;
}
`;

/** Runs before the first material is compiled. Returns whether the filter is in place. */
export function installEvenShadows(): boolean {
  ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(NOISY, TENT);
  return ShaderChunk.shadowmap_pars_fragment.includes(TENT);
}
