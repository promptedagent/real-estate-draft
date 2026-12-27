import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3, type Material } from 'three';
import { mainBuilding, tour, unitById } from '../../config/index.ts';
import { useApp } from '../../state/store.ts';
import { approach } from '../camera/orbit.ts';
import { floorDepthMaterial, floorMaterial, SECTION } from '../materials/building.ts';
import { ORDER } from '../order.ts';
import { STATUS_COLOUR } from '../palette.ts';
import { apartment, levelOf, massing } from '../reveal.ts';
import { stage } from '../stage.ts';
import { buildFloorPlan, type FloorPlan as Plan } from './floorPlan.ts';

const SLOTS = 16;
const colours = Array.from({ length: SLOTS }, () => new Color('#cfc8bb'));
const glow = new Float32Array(SLOTS);
/** One lamp per home, at night the only light in it. The last slot stands for stairs and corridor. */
const lamps = Array.from({ length: SLOTS }, () => new Vector3());

function createMaterials() {
  const make = floorMaterial(stage.floors);
  const unit = {
    uniforms: { uUnitColour: { value: colours }, uUnitGlow: { value: glow }, uUnitLamp: { value: lamps } },
    vertexHead: 'attribute float aUnit;\nvarying float vUnit;\n',
    vertexBody: 'vUnit = aUnit;\n',
    fragmentHead: /* glsl */ `
      varying float vUnit;
      uniform vec3 uUnitColour[${SLOTS}];
      uniform float uUnitGlow[${SLOTS}];
      uniform vec3 uUnitLamp[${SLOTS}];
      vec3 lampLight(vec3 n, vec3 p) {
        int home = int(vUnit + 0.5);
        vec3 way = uUnitLamp[home] - p;
        float near = home == ${SLOTS - 1} ? 0.0 : 1.0 / (1.0 + 0.2 * dot(way, way));
        return vec3(1.0, 0.68, 0.37) * uNight * (0.17 + 2.7 * near * max(dot(n, normalize(way)), 0.0));
      }
    `,
    // The moon has little to say in a lit room.
    emissive: /* glsl */ `
      totalEmissiveRadiance += diffuseColor.rgb * lampLight(inverseTransformDirection(normal, viewMatrix), vWorldP);
      diffuseColor.rgb *= 1.0 - 0.65 * uNight;
    `,
  };
  return {
    walls: make(new MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.95, side: DoubleSide }), 'plan-wall', {
      ...unit,
      // The cut is real here: walls end at its height and carry it as their top, so its edges are smooth.
      vertexHead: `${unit.vertexHead}varying float vTop;\n`,
      vertexBody: `${unit.vertexBody}transformed.y = min(transformed.y, vCut - 0.002);\nvTop = normal.y;\n`,
      fragmentHead: `${unit.fragmentHead}varying float vTop;\n`,
      light: SECTION.replace('gl_FrontFacing', 'gl_FrontFacing && vTop < 0.5'),
    }),
    floors: make(new MeshStandardMaterial({ roughness: 0.9 }), 'plan-floor', {
      ...unit,
      albedo: /* glsl */ `
        int plot = int(vUnit + 0.5);
        float chosen = uUnitGlow[plot];
        diffuseColor.rgb = uUnitColour[plot] * (1.0 + 0.42 * max(chosen, 0.0) - 0.25 * max(-chosen, 0.0));
      `,
      emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.10 * max(chosen, 0.0);${unit.emissive}`,
    }),
    model: make(new MeshStandardMaterial({ color: '#f1eee7', roughness: 0.85 }), 'plan-model', unit),
    depth: floorDepthMaterial(stage.floors, DoubleSide),
  };
}

/** Current plan, read by the pointer code and the labels. */
export const planState: { level: number | null; plan: Plan | null } = { level: null, plan: null };

export function FloorPlan() {
  const level = useApp((s) => s.level);
  const apartmentReady = useApp((s) => s.apartmentReady);
  const materials = useMemo(createMaterials, []);
  // The last opened storey stays until its replacement is on screen. The one with the tour is
  // built in advance, together with its shaders.
  const shown = useRef(tour.level);
  if (level !== null) shown.current = level;
  const current = shown.current;

  const group = useMemo(() => {
    const root = new Group();
    const detailed = current === tour.level && apartmentReady && apartment.ready ? tour.unit : null;
    const plan = buildFloorPlan(mainBuilding, massing, levelOf(current), detailed);
    planState.level = current;
    planState.plan = plan;
    plan.units.forEach((u) => {
      colours[u.slot].set(STATUS_COLOUR[unitById(u.id)!.status]);
      lamps[u.slot].set(u.anchor[0], levelOf(current).y + 2, u.anchor[1]);
    });
    colours[15].set('#cfc8bb');
    for (const key of ['walls', 'floors', 'model'] as const) {
      const mesh = new Mesh(plan[key].toGeometry(), materials[key] as Material);
      mesh.castShadow = key !== 'floors';
      mesh.receiveShadow = true;
      mesh.customDepthMaterial = materials.depth;
      mesh.frustumCulled = false;
      mesh.renderOrder = ORDER.plan;
      root.add(mesh);
    }
    return root;
  }, [current, apartmentReady, materials]);

  useEffect(() => {
    stage.shadowsDirty = true;
    stage.invalidate();
    return () =>
      group.traverse((object) => {
        if (object instanceof Mesh) object.geometry.dispose();
      });
  }, [group]);

  useFrame((_, dt) => {
    const { unit, hoverUnit, view } = useApp.getState();
    group.visible = view === 'floor' || stage.floors.cut.value[current] < 1e3;
    if (!planState.plan || !group.visible) return;
    const focus = hoverUnit ?? unit;
    let busy = false;
    for (const u of planState.plan.units) {
      const goal = focus === null ? 0 : u.id === focus ? 1 : u.id === unit ? 0.6 : -0.55;
      const next = approach(glow[u.slot], goal, 9, Math.min(dt, 0.05));
      if (Math.abs(next - goal) > 0.004) busy = true;
      glow[u.slot] = next;
    }
    if (busy) stage.invalidate();
  });

  return <primitive object={group} />;
}
