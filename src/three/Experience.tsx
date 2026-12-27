import { Canvas, useThree } from '@react-three/fiber';
import { lazy, Suspense, useEffect, useState } from 'react';
import { CustomToneMapping, PCFShadowMap } from 'three';
import { useApp } from '../state/store.ts';
import './materials/tone.ts';
import { presetOrbit, insetsFor } from './camera/framing.ts';
import { rig } from './camera/rig.ts';
import { Director } from './Director.tsx';
import { Atmosphere } from './exterior/Atmosphere.tsx';
import { Exterior } from './exterior/Exterior.tsx';
import { FloorPlan } from './exterior/FloorPlan.tsx';
import { attachWalk, goToRoom } from './interior/controls.ts';
import { APARTMENT } from './interior/place.ts';
import { density, Pace } from './Pace.tsx';
import { attachPointer } from './pointer.ts';
import { stage } from './stage.ts';

const Interior = lazy(() => import('./interior/Interior.tsx'));

/** Loads the furnished apartment once the building is on screen and the browser is idle. */
function LateInterior() {
  const ready = useApp((s) => s.ready);
  const wanted = useApp((s) => s.view === 'tour' || s.view === 'floor');
  const [due, setDue] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => setDue(true), 1800);
    return () => window.clearTimeout(timer);
  }, [ready]);
  if (!ready || !(due || wanted)) return null;
  return (
    <Suspense fallback={null}>
      <Interior />
    </Suspense>
  );
}

/** Compiles all shaders before the scene is shown, so the first frames do not stutter. */
function Ready() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let alive = true;
    void gl
      .compileAsync(scene, camera)
      .catch(() => undefined)
      .then(() => {
        if (!alive) return;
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
    Object.assign(window, { __app: useApp, __rig: rig, __stage: stage, __gl: gl, __framing: { presetOrbit, insetsFor }, __place: APARTMENT, __goToRoom: goToRoom });
  }, [gl]);
  return null;
}

export default function Experience() {
  useEffect(attachPointer, []);
  useEffect(attachWalk, []);
  const sharpness = useApp((s) => s.sharpness);
  return (
    <Canvas
      frameloop="demand"
      dpr={density(sharpness)}
      shadows={{ type: PCFShadowMap, autoUpdate: false }}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false, toneMapping: CustomToneMapping, toneMappingExposure: 0.78 }}
      camera={{ fov: 30, near: 1, far: 5000 }}
      onCreated={({ gl }) => {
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
