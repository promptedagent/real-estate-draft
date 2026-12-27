import { stage } from '../stage.ts';

// One sky for everything: the dome, the environment map and the haze over distant
// objects all call skyColor, so the horizon always matches. By day the sun is in its last
// hour, by night a cold sky is lit by the moon. `scripts/lib/lightWorker.ts` holds the same
// colours for the light inside the apartment.

export const atmosphereUniforms = {
  uNight: stage.night,
  uSun: stage.sun,
  uMoon: stage.moon,
};

export const SKY_GLSL = /* glsl */ `
uniform float uNight;
uniform vec3 uSun;
uniform vec3 uMoon;

vec3 skyColor(vec3 d) {
  float up = clamp(d.y, 0.0, 1.0);
  float toSun = max(dot(d, uSun), 0.0);
  // 1 below the sun, 0 on the far side of the horizon.
  float side = 0.5 + 0.5 * dot(d.xz / max(length(d.xz), 1e-4), normalize(uSun.xz));
  side *= side;

  vec3 day = mix(mix(vec3(1.10, 0.80, 0.60), vec3(1.34, 0.86, 0.46), side), mix(vec3(0.98, 0.82, 0.72), vec3(1.12, 0.88, 0.64), side), smoothstep(0.0, 0.16, up));
  day = mix(day, vec3(0.56, 0.68, 0.86), smoothstep(0.08, 0.40, up));
  day = mix(day, vec3(0.20, 0.38, 0.70), smoothstep(0.28, 0.92, up));
  day += vec3(1.0, 0.62, 0.30) * (pow(toSun, 6.0) * 0.26 + pow(toSun, 160.0) * 0.9);

  vec3 dark = mix(vec3(0.052, 0.088, 0.158), vec3(0.018, 0.040, 0.104), smoothstep(0.0, 0.30, up));
  dark = mix(dark, vec3(0.005, 0.013, 0.044), smoothstep(0.18, 1.0, up));
  float toMoon = max(dot(d, uMoon), 0.0);
  dark += vec3(0.44, 0.58, 0.88) * (pow(toMoon, 22.0) * 0.085 + pow(toMoon, 380.0) * 0.26);

  return mix(day, dark, uNight);
}
`;

/** Blends a linear colour into the sky with distance. */
export const HAZE_GLSL = /* glsl */ `
vec3 applyHaze(vec3 color, vec3 worldPosition, vec3 eye) {
  vec3 ray = worldPosition - eye;
  float distance = length(ray);
  if (distance < 125.0) return color;
  float amount = 1.0 - exp(-pow(max(distance - 120.0, 0.0) * 0.00075, 1.2));
  vec3 direction = ray / max(distance, 0.001);
  direction.y = max(direction.y, 0.0) * 0.35 + 0.015;
  return mix(color, skyColor(normalize(direction)), amount);
}
`;

/** Mirror image of the sky with a soft dark skyline, for glass and water. */
export const REFLECTION_GLSL = /* glsl */ `
float skyline(float a) {
  return 0.035 + 0.02 * sin(a * 9.0) + 0.016 * sin(a * 23.0 + 1.3) + 0.012 * sin(a * 51.0 + 0.4);
}
vec3 mirrorSky(vec3 r) {
  vec3 sky = skyColor(normalize(vec3(r.x, max(r.y, 0.01), r.z)));
  vec3 town = mix(vec3(0.33, 0.29, 0.25), vec3(0.010, 0.015, 0.028), uNight);
  return mix(town, sky, smoothstep(-0.015, 0.02, r.y - skyline(atan(r.x, r.z))));
}
`;
