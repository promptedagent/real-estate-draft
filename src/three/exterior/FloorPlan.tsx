import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, DoubleSide, Group, Mesh, MeshStandardMaterial, type Material } from 'three';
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

function createMaterials() {
  const make = floorMaterial(stage.floors);
  const uniforms = { uUnitColour: { value: colours }, uUnitGlow: { value: glow } };
  const unit = {
    uniforms,
    vertexHead: 'attribute float aUnit;\nvarying float vUnit;\n',
    vertexBody: 'vUnit = aUnit;\n',
    fragmentHead: `varying float vUnit;\nuniform vec3 uUnitColour[${SLOTS}];\nuniform float uUnitGlow[${SLOTS}];\n`,
  };
  return {
    walls: make(new MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.95, side: DoubleSide }), 'plan-wall', {
      // The cut is real here: walls end at its height and carry it as their top, so its edges are smooth.
      vertexHead: 'varying float vTop;\n',
      vertexBody: 'transformed.y = min(transformed.y, vCut - 0.002);\nvTop = normal.y;\n',
      fragmentHead: 'varying float vTop;\n',
      emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.7) * uNight * 0.3;',
      light: SECTION.replace('gl_FrontFacing', 'gl_FrontFacing && vTop < 0.5'),
    }),
    floors: make(new MeshStandardMaterial({ roughness: 0.9 }), 'plan-floor', {
      ...unit,
      albedo: /* glsl */ `
        int plot = int(vUnit + 0.5);
        float chosen = uUnitGlow[plot];
        diffuseColor.rgb = uUnitColour[plot] * (1.0 + 0.42 * max(chosen, 0.0) - 0.25 * max(-chosen, 0.0));
      `,
      emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (uNight * 0.3 + 0.10 * max(chosen, 0.0));',
    }),
    model: make(new MeshStandardMaterial({ color: '#f1eee7', roughness: 0.85 }), 'plan-model', {
      emissive: /* glsl */ `
        // At night the furniture is lit from above, so that it still stands out from the floor.
        float upward = max(inverseTransformDirection(normal, viewMatrix).y, 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.7) * uNight * (0.14 + 0.3 * upward);
      `,
    }),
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
    plan.units.forEach((u) => colours[u.slot].set(STATUS_COLOUR[unitById(u.id)!.status]));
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
