import { Canvas, useThree } from '@react-three/fiber';
import { lazy, Suspense, useEffect } from 'react';
import { CustomToneMapping, PCFShadowMap, type Camera, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { useApp } from '../state/store.ts';
import './materials/tone.ts';
import { floorOrbit, insetsFor, presetOrbit } from './camera/framing.ts';
import { interiorAssets } from './assets.ts';
import { rig } from './camera/rig.ts';
import { Director } from './Director.tsx';
import { Atmosphere } from './exterior/Atmosphere.tsx';
import { Exterior } from './exterior/Exterior.tsx';
import { FloorPlan } from './exterior/FloorPlan.tsx';
import { attachWalk, goToRoom } from './interior/controls.ts';
import { APARTMENT } from './interior/place.ts';
import { Pace } from './Pace.tsx';
import { attachPointer } from './pointer.ts';
import { apartment } from './reveal.ts';
import { stage } from './stage.ts';

const loadInterior = () => import('./interior/Interior.tsx');
const Interior = lazy(loadInterior);

/** Fetches the furnished apartment during the opening flight and sets it up once that is over. */
function LateInterior() {
  const ready = useApp((s) => s.ready);
  const due = useApp((s) => s.introDone || s.view === 'tour' || s.view === 'floor');
  useEffect(() => {
    if (!ready) return;
    void loadInterior();
    void interiorAssets();
  }, [ready]);
  if (!ready || !due) return null;
  return (
    <Suspense fallback={null}>
      <Interior />
    </Suspense>
  );
}

/** Behind the curtain once everything is drawn, also what lies outside the picture: its first time takes long. */
function drawAll(gl: WebGLRenderer, scene: Scene, camera: Camera): void {
  const culled: Object3D[] = [];
  scene.traverse((o) => {
    if (o.frustumCulled) culled.push(o);
    o.frustumCulled = false;
  });
  gl.render(scene, camera);
  for (const o of culled) o.frustumCulled = true;
}

/** Compiles all shaders side by side before the scene is shown. Until then the scene is hidden. */
function Ready() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let alive = true;
    // Only the lights of a visible scene count.
    scene.visible = true;
    const compiled = gl.compileAsync(scene, camera);
    scene.visible = false;
    void compiled
      .catch(() => undefined)
      .then(() => {
        scene.visible = true;
        if (!alive) return;
        drawAll(gl, scene, camera);
        useApp.getState().set({ ready: true, progress: 1 });
        stage.invalidate();
      });
    return () => {
      alive = false;
    };
  }, [gl, scene, camera]);
  return null;
}

function Debug() {
  const { gl } = useThree();
  useEffect(() => {
    Object.assign(window, { __app: useApp, __rig: rig, __stage: stage, __gl: gl, __framing: { presetOrbit, floorOrbit, insetsFor }, __place: APARTMENT, __goToRoom: goToRoom, __apartment: apartment });
  }, [gl]);
  return null;
}

export default function Experience() {
  useEffect(attachPointer, []);
  useEffect(attachWalk, []);
  return (
    <Canvas
      frameloop="demand"
      // Only a start: Pace takes over with the first frame.
      dpr={[1, 1.75]}
      shadows={{ type: PCFShadowMap, autoUpdate: false }}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false, toneMapping: CustomToneMapping, toneMappingExposure: 0.78 }}
      camera={{ fov: 30, near: 1, far: 5000 }}
      onCreated={({ gl, scene }) => {
        // A frame drawn too early would wait for one shader after the other and freeze the page for seconds.
        scene.visible = false;
        // Reading shader logs blocks the page while programs compile.
        gl.debug.checkShaderErrors = import.meta.env.DEV;
        gl.domElement.addEventListener('webglcontextlost', () => useApp.getState().set({ lost: true }));
      }}
    >
      <Pace />
      <Director />
      <Atmosphere />
      <Suspense fallback={null}>
        <Exterior />
        <FloorPlan />
        <Ready />
      </Suspense>
      <LateInterior />
      {import.meta.env.DEV || new URLSearchParams(location.search).has('debug') ? <Debug /> : null}
    </Canvas>
  );
}
