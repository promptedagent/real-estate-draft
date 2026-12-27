import { stage } from '../stage.ts';

// One sky for everything: the dome, the environment map and the haze over distant
// objects all call skyColor, so the horizon always matches.

export const atmosphereUniforms = {
  uNight: stage.night,
  uSun: stage.sun,
};

export const SKY_GLSL = /* glsl */ `
uniform float uNight;
uniform vec3 uSun;

vec3 skyColor(vec3 d) {
  float up = clamp(d.y, 0.0, 1.0);
  float toSun = max(dot(d, uSun), 0.0);
  float toWest = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(-0.86, 0.0, -0.51))), 0.0);

  vec3 day = mix(vec3(0.80, 0.86, 0.92), vec3(0.42, 0.62, 0.90), smoothstep(0.0, 0.26, up));
  day = mix(day, vec3(0.13, 0.33, 0.72), smoothstep(0.12, 0.85, up));
  day += vec3(1.0, 0.72, 0.46) * (pow(toSun, 5.0) * 0.20 + pow(toSun, 90.0) * 0.5) * (1.0 - uNight);

  vec3 dusk = mix(vec3(0.115, 0.115, 0.165), vec3(0.030, 0.046, 0.105), smoothstep(0.0, 0.32, up));
  dusk = mix(dusk, vec3(0.008, 0.014, 0.038), smoothstep(0.2, 1.0, up));
  dusk += vec3(0.42, 0.19, 0.10) * pow(toWest, 3.0) * exp(-up * 9.0) * 0.55;

  return mix(day, dusk, uNight);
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
  vec3 town = mix(vec3(0.30, 0.31, 0.30), vec3(0.016, 0.017, 0.026), uNight);
  return mix(town, sky, smoothstep(-0.015, 0.02, r.y - skyline(atan(r.x, r.z))));
}
`;
