import type { IUniform, Material } from 'three';
import { atmosphereUniforms, HAZE_GLSL, SKY_GLSL } from './atmosphere.ts';

export interface Patch {
  /** Materials with the same key share one compiled program. */
  key: string;
  uniforms?: Record<string, IUniform>;
  vertexHead?: string;
  /** Runs after `transformed` holds the local position. */
  vertexBody?: string;
  fragmentHead?: string;
  /** Runs first; the place for `discard`. */
  fragmentStart?: string;
  /** May change `diffuseColor`. */
  albedo?: string;
  /** May change `roughnessFactor` and `metalnessFactor`. */
  surface?: string;
  /** May change the view-space `normal`. */
  normal?: string;
  /** May change `totalEmissiveRadiance`. */
  emissive?: string;
  /** GLSL expression for ambient occlusion. */
  occlusion?: string;
  /** May change `outgoingLight` before tone mapping. */
  light?: string;
  haze?: boolean;
}

/** Extends a built-in material and keeps its lighting, shadows and tone mapping. */
export function patchMaterial<T extends Material>(material: T, patch: Patch): T {
  const haze = patch.haze ?? true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, atmosphereUniforms, patch.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldP;\n${patch.vertexHead ?? ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n${patch.vertexBody ?? ''}\n#ifdef USE_INSTANCING\nvWorldP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif`,
      );
    let fragment = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldP;\n${SKY_GLSL}\n${HAZE_GLSL}\n${patch.fragmentHead ?? ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${patch.fragmentStart ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${patch.albedo ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${patch.surface ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${patch.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${patch.emissive ?? ''}`);
    if (patch.occlusion) {
      fragment = fragment.replace(
        '#include <aomap_fragment>',
        `float openness = ${patch.occlusion};
         reflectedLight.indirectDiffuse *= openness;
         reflectedLight.indirectSpecular *= mix(openness, 1.0, 0.25);`,
      );
    }
    fragment = fragment.replace(
      '#include <opaque_fragment>',
      `${patch.light ?? ''}\n${haze ? 'outgoingLight = applyHaze(outgoingLight, vWorldP, cameraPosition);' : ''}\n#include <opaque_fragment>`,
    );
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `${patch.key}:${haze}`;
  return material;
}
