import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useEffect } from 'react';
import { CustomToneMapping, PCFShadowMap } from 'three';
import { useApp } from '../state/store.ts';
import './materials/tone.ts';
import { presetOrbit, insetsFor } from './camera/framing.ts';
import { rig } from './camera/rig.ts';
import { Director } from './Director.tsx';
import { Atmosphere } from './exterior/Atmosphere.tsx';
import { Exterior } from './exterior/Exterior.tsx';
import { FloorPlan } from './exterior/FloorPlan.tsx';
import { attachPointer } from './pointer.ts';
import { stage } from './stage.ts';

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
    Object.assign(window, { __app: useApp, __rig: rig, __stage: stage, __gl: gl, __framing: { presetOrbit, insetsFor } });
  }, [gl]);
  return null;
}

export default function Experience() {
  useEffect(attachPointer, []);
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.75]}
      shadows={{ type: PCFShadowMap, autoUpdate: false }}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false, toneMapping: CustomToneMapping, toneMappingExposure: 0.78 }}
      camera={{ fov: 30, near: 1, far: 5000 }}
    >
      <Director />
      <Atmosphere />
      <Suspense fallback={null}>
        <Exterior />
        <FloorPlan />
        <Ready />
      </Suspense>
      {import.meta.env.DEV || new URLSearchParams(location.search).has('debug') ? <Debug /> : null}
    </Canvas>
  );
}
