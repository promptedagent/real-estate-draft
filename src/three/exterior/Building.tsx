import { useEffect, useMemo } from 'react';
import {
  DoubleSide,
  FrontSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { mainBuilding, type BuildingConfig } from '../../config/index.ts';
import type { ExteriorAssets } from '../assets.ts';
import { createBuildingMaterials, createPotMaterial, floorDepthMaterial } from '../materials/building.ts';
import { createGymMaterial, createGymView } from '../materials/gym.ts';
import { ORDER } from '../order.ts';
import { stage, type FloorState } from '../stage.ts';
import type { Pot } from './balconies.ts';
import { buildBuilding, BUILDING_PARTS, type BuildingOptions } from './buildingGeometry.ts';
import { buildGym, gymSpace } from './gym.ts';
import { computeMassing } from './massing.ts';
import { MAIN_OPTIONS, neighbour, NEIGHBOUR_OPTIONS, NEIGHBOUR_PLACE, shadeParts, type Baked, type Shade } from './model.ts';
import { PLANT_KINDS, plantGeometry } from './plants.ts';
import { createStoreyShell } from './storeyShell.ts';

const UP = new Vector3(0, 1, 0);

function block(building: BuildingConfig, floors: FloorState, assets: ExteriorAssets, options: BuildingOptions, shade: Baked | undefined, order: number): Group {
  const root = new Group();
  const materials = createBuildingMaterials({ deck: assets.stone }, floors);
  const depth = { single: floorDepthMaterial(floors, FrontSide), double: floorDepthMaterial(floors, DoubleSide) };
  const { parts, pots } = buildBuilding(building, options);
  const shaded = BUILDING_PARTS.map((part) => ({ builder: parts[part], geometry: parts[part].toGeometry() }));
  shadeParts(shaded, shade);
  for (const [i, part] of BUILDING_PARTS.entries()) {
    if (!parts[part].vertexCount) continue;
    const mesh = new Mesh(shaded[i].geometry, materials[part]);
    mesh.name = `${building.id}-${part}`;
    const seeThrough = part === 'glass' || part === 'clear' || part === 'screen';
    mesh.castShadow = !seeThrough && part !== 'soffit';
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = part === 'wall' || part === 'band' ? depth.double : depth.single;
    mesh.renderOrder = seeThrough ? ORDER.glass : order;
    // Storeys move in the vertex shader, so the stored bounds do not apply.
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  if (pots.length) root.add(...greenery(pots, floors, assets, order));
  return root;
}

/** Plants on balconies, which rise and dissolve with their storey. */
function greenery(pots: readonly Pot[], floors: FloorState, assets: ExteriorAssets, order: number): InstancedMesh[] {
  const material = createPotMaterial(assets.foliage, floors);
  const matrix = new Matrix4();
  const turn = new Quaternion();
  return PLANT_KINDS.flatMap((kind) => {
    const items = pots.filter((p) => p.kind === kind);
    if (!items.length) return [];
    const geometry = plantGeometry(kind).toGeometry();
    geometry.setAttribute('aFloor', new InstancedBufferAttribute(Float32Array.from(items, (p) => p.storey), 1));
    const mesh = new InstancedMesh(geometry, material, items.length);
    items.forEach((p, i) => mesh.setMatrixAt(i, matrix.compose(new Vector3(p.x, p.y, p.z), turn.setFromAxisAngle(UP, p.turn), new Vector3(p.scale, p.scale, p.scale))));
    mesh.name = `pot-${kind}`;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return [mesh];
  });
}

/** The fitness room, and once more behind its mirrors. */
function gym(shade: Baked | undefined): Group {
  const root = new Group();
  const massing = computeMassing(mainBuilding);
  const space = gymSpace(mainBuilding, massing);
  if (!space) return root;
  const builder = buildGym(mainBuilding, massing);
  const geometry = builder.toGeometry();
  shadeParts([{ builder, geometry }], shade);
  const room = new Mesh(geometry, createGymMaterial(space));
  room.name = 'gym';
  room.castShadow = room.receiveShadow = true;
  const reflection = new Mesh(geometry, room.material);
  reflection.name = 'gym-mirrored';
  reflection.scale.z = -1;
  reflection.position.z = space.back * 2;
  const view = new Mesh(new PlaneGeometry(space.x1 - space.x0, space.ceiling), createGymView());
  view.name = 'gym-view';
  view.position.set((space.x0 + space.x1) / 2, space.ceiling / 2, space.back * 2 - space.front + 0.05);
  for (const mesh of [room, reflection, view]) mesh.renderOrder = ORDER.main;
  root.add(room, reflection, view);
  return root;
}

export function Building({ assets, shade }: { assets: ExteriorAssets; shade: Shade }) {
  const group = useMemo(() => {
    const root = new Group();
    root.add(
      block(mainBuilding, stage.floors, assets, MAIN_OPTIONS, shade.main, ORDER.main),
      gym(shade.gym),
      createStoreyShell(computeMassing(mainBuilding), stage.floors),
    );
    if (neighbour) {
      const other = block(neighbour, stage.neighbour, assets, NEIGHBOUR_OPTIONS, shade.neighbour, ORDER.neighbour);
      other.applyMatrix4(NEIGHBOUR_PLACE);
      other.name = 'neighbour';
      root.add(other);
    }
    return root;
  }, [assets, shade]);

  useEffect(() => {
    stage.shadowsDirty = true;
    stage.invalidate();
    return () =>
      group.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        (object.material as Material).dispose();
      });
  }, [group]);

  return <primitive object={group} />;
}
