import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BackSide,
  Color,
  DirectionalLight,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type WebGLRenderTarget,
} from 'three';
import { atmosphereUniforms, SKY_GLSL } from '../materials/atmosphere.ts';
import { installEvenShadows } from '../materials/shadow.ts';
import { ORDER } from '../order.ts';
import { heading, stage, SUN_COLOUR, SUN_POWER, sunDirection } from '../stage.ts';
import { useApp } from '../../state/store.ts';

installEvenShadows();

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}
`;

const DOME = /* glsl */ `
${SKY_GLSL}
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < CLOUD_OCTAVES; i++) { s += a * noise(p); p = p * 2.13 + 17.7; a *= 0.5; }
  return s;
}
/** A little larger than the real one, as the eye remembers it. */
const float MOON = 0.0165;
void main() {
  vec3 d = normalize(vDir);
  vec3 color = skyColor(vec3(d.x, max(d.y, 0.0), d.z));
  #if CLOUD_OCTAVES > 0
  if (d.y > 0.01) {
    vec2 q = d.xz / (d.y + 0.16);
    float streak = fbm(vec2(q.x * 0.55 + q.y * 0.25, q.y * 1.7) + 3.0);
    float veil = smoothstep(0.46, 0.86, streak) * smoothstep(0.02, 0.24, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y));
    float low = 1.0 - smoothstep(0.05, 0.5, d.y);
    float side = 0.5 + 0.5 * dot(normalize(d.xz), normalize(uSun.xz));
    // Sunlight from below the clouds: rose and gold at the rim, mauve where they are dense.
    vec3 warm = mix(vec3(1.06, 0.80, 0.70), vec3(1.34, 0.92, 0.58), side) * mix(1.0, 0.92, low);
    vec3 lit = mix(mix(warm, vec3(0.70, 0.62, 0.68), smoothstep(0.62, 0.92, streak) * 0.65), vec3(0.055, 0.075, 0.125) + 0.5 * color, uNight);
    color = mix(color, lit, veil * mix(0.62, 0.42, uNight));
  }
  #endif
  if (uNight > 0.3 && d.y > 0.05) {
    vec2 g = vec2(atan(d.z, d.x) * 90.0, asin(d.y) * 90.0);
    vec2 cell = floor(g);
    float r = hash(cell);
    vec2 offset = fract(g) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.7;
    float star = step(0.985, r) * smoothstep(0.09, 0.0, length(offset));
    color += vec3(0.72, 0.82, 1.0) * star * smoothstep(0.3, 1.0, uNight) * smoothstep(0.08, 0.5, d.y) * 0.6;
  }
  if (uNight > 0.02 && dot(d, uMoon) > 0.99) {
    vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon));
    vec2 at = vec2(dot(d, across), dot(d, cross(uMoon, across))) / MOON;
    float r = length(at);
    float soft = max(fwidth(r), 0.004);
    float disc = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, r);
    vec3 face = vec3(at, sqrt(max(0.0, 1.0 - r * r)));
    float seas = smoothstep(0.42, 0.66, noise(at * 1.7 + 4.3) * 0.65 + noise(at * 4.1 + 9.1) * 0.35);
    float grain = noise(at * 13.0) * 0.6 + noise(at * 29.0) * 0.4;
    vec3 stone = mix(vec3(1.02, 1.0, 0.95), vec3(0.60, 0.65, 0.73), seas * 0.72) * (0.86 + 0.24 * grain);
    float shine = smoothstep(-0.12, 0.42, dot(face, normalize(vec3(0.52, 0.22, 0.60))));
    // The dark part keeps the colour of the sky; anything darker would look like a drop shadow.
    color += stone * shine * 1.55 * disc * smoothstep(0.1, 0.8, uNight);
  }
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Sky plus a plain ground half, used only to light the scene. */
const SURROUND = /* glsl */ `
${SKY_GLSL}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 ground = mix(vec3(0.42, 0.33, 0.25), vec3(0.012, 0.017, 0.028), uNight);
  vec3 color = mix(ground, skyColor(vec3(d.x, max(d.y, 0.0), d.z)), smoothstep(-0.04, 0.03, d.y));
  // Light in the shade is mixed from many bounces and never as blue as the sky itself.
  color = mix(color, vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.02, 1.0, 0.98), mix(0.35, 0.10, uNight));
  gl_FragColor = vec4(color, 1.0);
}
`;

const SUNLIGHT = new Color(...SUN_COLOUR);
const MOONLIGHT = new Color('#8fb0f2');
/** Moonlight fills the front softly and leaves the pool side darker. */
const MOON_FROM = heading(-38, 40);

export function Atmosphere() {
  const { gl, scene } = useThree();
  const quality = useApp((s) => s.quality);
  const sun = useRef<DirectionalLight>(null);
  const moon = useRef<DirectionalLight>(null);
  const environment = useRef<{ target: WebGLRenderTarget | null; night: number }>({ target: null, night: -1 });

  const dome = useMemo(() => {
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: DOME,
      uniforms: atmosphereUniforms,
      defines: { CLOUD_OCTAVES: quality === 'low' ? 0 : quality === 'medium' ? 3 : 4 },
      side: BackSide,
      depthWrite: false,
    });
    const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = ORDER.sky;
    mesh.layers.enableAll();
    return mesh;
  }, [quality]);

  const lighting = useMemo(() => {
    const surround = new Scene();
    const mesh = new Mesh(
      new SphereGeometry(10, 32, 16),
      new ShaderMaterial({ vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SURROUND, uniforms: atmosphereUniforms, side: BackSide }),
    );
    surround.add(mesh);
    return { surround, generator: new PMREMGenerator(gl) };
  }, [gl]);

  useEffect(() => () => {
    dome.geometry.dispose();
    dome.material.dispose();
  }, [dome]);

  useEffect(() => {
    const state = environment.current;
    return () => {
      state.target?.dispose();
      lighting.generator.dispose();
      scene.environment = null;
    };
  }, [lighting, scene]);

  useEffect(() => {
    if (!sun.current) return;
    const size = quality === 'high' ? 3072 : quality === 'medium' ? 2048 : 1024;
    const { shadow } = sun.current;
    shadow.mapSize.set(size, size);
    // Coarse shadow pixels need more distance from the walls that cast them.
    shadow.normalBias = size > 1024 ? 0.045 : 0.13;
    shadow.map?.dispose();
    shadow.map = null;
    stage.shadowsDirty = true;
    stage.invalidate();
  }, [quality]);

  useFrame(() => {
    const night = stage.night.value;
    const state = environment.current;
    // The surroundings only need relighting while the time of day changes.
    if (Math.abs(night - state.night) > 0.06 || (night !== state.night && (night === 0 || night === 1))) {
      const next = lighting.generator.fromScene(lighting.surround, 0, 0.1, 50);
      scene.environment = next.texture;
      state.target?.dispose();
      state.target = next;
      state.night = night;
    }
    scene.environmentIntensity = 0.8 + night * 0.9;
    if (sun.current && moon.current) {
      sun.current.intensity = SUN_POWER * Math.pow(Math.max(0, 1 - night * 1.25), 1.6);
      moon.current.intensity = 0.85 * Math.max(0, night * 1.6 - 0.6);
    }
    if (stage.shadowsDirty) {
      gl.shadowMap.needsUpdate = true;
      stage.shadowsDirty = false;
    }
  }, -1);

  // The mirrored views of the apartment use the same lights.
  useEffect(() => {
    sun.current?.layers.enableAll();
    moon.current?.layers.enableAll();
  }, []);

  const target = useMemo(() => new Vector3(0, 10, -4), []);
  const place = (direction: Vector3, distance: number): [number, number, number] => [
    target.x + direction.x * distance,
    target.y + direction.y * distance,
    target.z + direction.z * distance,
  ];

  return (
    <>
      <primitive object={dome} />
      <directionalLight
        ref={sun}
        color={SUNLIGHT}
        position={place(sunDirection, 130)}
        target-position={target}
        castShadow
        shadow-bias={-0.0006}
        shadow-normalBias={0.045}
        shadow-camera-left={-62}
        shadow-camera-right={62}
        shadow-camera-top={46}
        shadow-camera-bottom={-46}
        shadow-camera-near={20}
        shadow-camera-far={260}
      />
      <directionalLight ref={moon} color={MOONLIGHT} position={place(MOON_FROM, 100)} target-position={target} intensity={0} />
    </>
  );
}
