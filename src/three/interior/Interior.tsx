import { useFrame, useThree } from '@react-three/fiber';
import { use, useEffect, useMemo, useRef } from 'react';
import { Box3, BufferAttribute, Frustum, Group, Matrix4, Mesh, Texture, Vector3, type BufferGeometry, type Scene, type ShaderMaterial, type Camera, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { tour } from '../../config/index.ts';
import { useApp } from '../../state/store.ts';
import { interiorAssets, type InteriorAssets } from '../assets.ts';
import { rig } from '../camera/rig.ts';
import { rayBox } from '../exterior/massing.ts';
import { geometryFrom } from '../geometry/MeshBuilder.ts';
import { blank, blankCube, createInteriorMaterials, interiorUniforms as shared, type InteriorTextures } from '../materials/interior.ts';
import { ORDER } from '../order.ts';
import { apartment, levelOf } from '../reveal.ts';
import { stage } from '../stage.ts';
import { INTERIOR_PARTS, type MirrorPlane } from './kit.ts';
import { atlasParts, vertexParts } from './lightmap.ts';
import { APARTMENT } from './place.ts';
import { roomAt, ROOMS, solids, WALLS, type Rect } from './plan.ts';
import { LAYER, MirrorView, renderSunMap, RoomView } from './reflections.ts';

/** Edge of the pictures that blurred reflections read from, in pixels. */
const ROOM_PICTURE = 256;
const PLACE = new Vector3(APARTMENT.x, APARTMENT.y, APARTMENT.z);
const UP = new Vector3(0, 1, 0);
const sight = new Frustum();
const toClip = new Matrix4();
const bounds = new Box3();
const SOLID = WALLS.flatMap(solids);

interface Model {
  group: Group;
  shade: BufferGeometry[];
  mirrors: readonly MirrorPlane[];
}

/** Whether some part of a mirror can be seen from a place in the apartment without looking through a wall. */
function inSight(x: number, z: number, m: MirrorPlane): boolean {
  for (let i = 0; i <= 8; i++) {
    const way = { x: m.min[0] + ((m.max[0] - m.min[0]) * i) / 8 - x, y: 0, z: m.min[2] + ((m.max[2] - m.min[2]) * i) / 8 - z };
    if (!SOLID.some(([x0, z0, x1, z1]) => rayBox({ x, y: 0, z }, way, [x0, -1, z0], [x1, 1, z1]) < 0.995)) return true;
  }
  return false;
}

function createModel(assets: InteriorAssets): Model {
  const { parts, mirrors, total, offsets } = assets.rooms;
  const baked = assets.vertices?.length === total * 6 ? assets.vertices : null;
  const textures: InteriorTextures = {
    marble: assets.marble,
    deck: assets.stone,
    stoneDark: assets.stoneDark,
    stoneWhite: assets.stoneWhite,
    stoneBlack: assets.stoneBlack,
    tileGrey: assets.tile,
    fabric: assets.linen,
    wood: assets.wood,
    print: assets.prints,
    rug: assets.rug,
  };
  const materials = createInteriorMaterials(textures, tour.level, levelOf(tour.level).top);
  shared.uGrain.value = assets.grain;
  if (assets.day && assets.night && baked) {
    shared.uDayMap.value = assets.day;
    shared.uNightMap.value = assets.night;
    shared.uBaked.value = 1;
  }

  const group = new Group();
  group.name = 'apartment';
  group.position.copy(PLACE);
  const shade: BufferGeometry[] = [];
  for (const part of INTERIOR_PARTS) {
    const geometry = geometryFrom(parts[part]);
    if (part === 'shade') {
      shade.push(geometry);
      continue;
    }
    if (vertexParts.includes(part)) {
      const { count } = geometry.attributes.position;
      const start = offsets[part]! * 3;
      const read = (offset: number) => (baked ? baked.slice(offset + start, offset + start + count * 3) : new Uint8Array(count * 3).fill(128));
      geometry.setAttribute('aDay', new BufferAttribute(read(0), 3, true));
      geometry.setAttribute('aNight', new BufferAttribute(read(total * 3), 3, true));
    }
    const mesh = new Mesh(geometry, materials[part]);
    mesh.name = `apartment-${part}`;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    // The floor is left out of its own mirrored view.
    if (part !== 'marble') mesh.layers.enable(LAYER.floorView);
    mesh.layers.enable(LAYER.roomView);
    mesh.renderOrder = part === 'glass' ? ORDER.roomGlass : atlasParts.includes(part) ? ORDER.roomShell : ORDER.room;
    if (part !== 'glass' && part !== 'glow' && part !== 'mirror') shade.push(geometry);
    group.add(mesh);
  }
  return { group, shade, mirrors };
}

/** Bounds and capture point of a room; living room and kitchen share one space. */
function roomBox(id: string): { min: Vector3; max: Vector3; at: Vector3 } {
  // Outdoors everything is far away, so reflections need no correction.
  if (id === 'loggia') return { min: new Vector3(-1e4, -1e4, -1e4), max: new Vector3(1e4, 1e4, 1e4), at: new Vector3(3.2, 1.35, 1.1).add(PLACE) };
  const rect: Rect = id === 'living' ? [0, -6, 5.6, -0.25] : (ROOMS.find((r) => r.id === id)?.rect ?? [0, -6, 5.6, 0]);
  const at = id === 'living' ? new Vector3(2.3, 1.35, -2.7) : new Vector3((rect[0] + rect[2]) / 2 + (id === 'hall' ? 0.25 : 0), 1.35, (rect[1] + rect[3]) / 2);
  return { min: new Vector3(rect[0], 0, rect[1]).add(PLACE), max: new Vector3(rect[2], 2.42, rect[3]).add(PLACE), at: at.add(PLACE) };
}

const roomOf = (x: number, z: number): string => {
  const id = roomAt(x - PLACE.x, z - PLACE.z);
  return id === null ? 'loggia' : id === 'kitchen' ? 'living' : id;
};

const nextFrame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));

/**
 * Prepares everything the rooms need while they are still hidden, so that nothing stops when
 * they appear. Pictures drawn into textures use shaders of their own.
 */
async function prepare(gl: WebGLRenderer, scene: Scene, camera: Camera, group: Group, into: WebGLRenderTarget, textures: readonly Texture[], alive: () => boolean): Promise<void> {
  gl.compile(group, camera, scene);
  const reflected: Mesh[] = [];
  scene.traverse((object) => {
    if (object instanceof Mesh && object.layers.isEnabled(LAYER.roomView)) reflected.push(object);
  });
  gl.setRenderTarget(into);
  for (const mesh of reflected) gl.compile(mesh, camera, scene);
  gl.setRenderTarget(null);
  while (alive() && gl.info.programs?.some((program) => !(program as unknown as { isReady: () => boolean }).isReady())) await nextFrame();
  for (const map of textures) {
    if (!alive()) return;
    gl.initTexture(map);
    await nextFrame();
  }
}

export default function Interior() {
  const { gl, scene, camera } = useThree();
  const quality = useApp((s) => s.quality);
  const assets = use(interiorAssets());
  const model = useMemo(() => createModel(assets), [assets]);
  const views = useMemo(() => ({ floor: new MirrorView(LAYER.floorView, true), glass: new MirrorView(LAYER.roomView, false, 4), rooms: [new RoomView(ROOM_PICTURE), new RoomView(ROOM_PICTURE)] as const }), []);
  const state = useRef({ room: '', night: -1, turn: 0, fade: 1 });

  useEffect(() => {
    let alive = true;
    const { group, shade } = model;
    const sun = renderSunMap(gl, shade, PLACE, quality === 'low' ? 1024 : 2048);
    shared.uSunMap.value = sun.target.depthTexture;
    shared.uSunMatrix.value.copy(sun.matrix);
    group.visible = false;
    for (const child of group.children) child.updateMatrix();
    scene.add(group);
    group.updateMatrixWorld(true);
    const ready = () => {
      if (!alive) return;
      apartment.ready = true;
      useApp.getState().set({ apartmentReady: true });
      stage.invalidate();
    };
    const textures = Object.values(assets).filter((value): value is Texture => value instanceof Texture);
    prepare(gl, scene, camera, group, views.rooms[0].target, textures, () => alive).then(ready, ready);
    return () => {
      alive = false;
      apartment.ready = false;
      scene.remove(group);
      sun.target.dispose();
      shared.uSunMap.value = null;
      group.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        (object.material as ShaderMaterial).dispose();
      });
      shade.forEach((geometry) => geometry.dispose());
    };
    // Changing the quality later keeps the existing sun map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, model, assets, views]);

  useEffect(
    () => () => {
      views.floor.dispose();
      views.glass.dispose();
      views.rooms.forEach((room) => room.dispose());
    },
    [views],
  );

  useFrame((root, dt) => {
    const { group, mirrors } = model;
    group.visible = apartment.shown;
    shared.uFloorOn.value = 0;
    shared.uMirrorId.value = -1;
    if (!group.visible) return;
    const s = state.current;
    const night = stage.night.value;
    const inside = rig.mode !== 'orbit';
    shared.uInside.value = inside ? 1 : 0;
    shared.uFine.value = quality === 'low' ? 0 : 1;
    shared.uOpened.value = stage.floors.cut.value[tour.level] < 1e3 ? 1 : 0;

    // Reflections of the room: captured when the visitor changes rooms or the light changes.
    const eye = root.camera.position;
    const room = inside ? roomOf(eye.x, eye.z) : 'living';
    if (room !== s.room || Math.abs(night - s.night) > 0.12 || (night !== s.night && (night === 0 || night === 1))) {
      const moved = room !== s.room && s.room !== '';
      const next = views.rooms[(s.turn + 1) % 2];
      const box = roomBox(room);
      const old = [shared.uRoomA, shared.uRoomB, shared.uRoomMix].map((u) => u.value);
      // The picture being drawn must not be read at the same time.
      shared.uRoomA.value = shared.uRoomB.value = blankCube as never;
      shared.uRoomMix.value = 0;
      next.capture(gl, scene, box.at);
      shared.uRoomA.value = old[0] as never;
      shared.uRoomB.value = next.target.texture as never;
      shared.uBoxMinB.value.copy(box.min);
      shared.uBoxMaxB.value.copy(box.max);
      shared.uBoxAtB.value.copy(box.at);
      s.fade = moved ? 0 : 1;
      s.turn++;
      s.room = room;
      s.night = night;
      if (s.fade === 1) settleRoom();
    }
    if (s.fade < 1) {
      s.fade = Math.min(1, s.fade + Math.min(dt, 0.05) * 3);
      shared.uRoomMix.value = s.fade;
      if (s.fade === 1) settleRoom();
      stage.invalidate();
    }

    if (!inside || quality === 'low') return;
    const ratio = gl.getPixelRatio() * (quality === 'high' ? 0.6 : 0.42);
    const [width, height] = [root.size.width * ratio, root.size.height * ratio];

    // Looking glass in the picture that is nearest to the visitor and faces them.
    let best: MirrorPlane | null = null;
    let near = 9;
    sight.setFromProjectionMatrix(toClip.multiplyMatrices(root.camera.projectionMatrix, root.camera.matrixWorldInverse));
    for (const m of mirrors) {
      bounds.min.set(...m.min).add(PLACE);
      bounds.max.set(...m.max).add(PLACE);
      if (!sight.intersectsBox(bounds)) continue;
      const p = [0, 1, 2].map((k) => eye.getComponent(k) - PLACE.getComponent(k));
      const front = p[0] * m.normal[0] + p[1] * m.normal[1] + p[2] * m.normal[2] - (m.point[0] * m.normal[0] + m.point[1] * m.normal[1] + m.point[2] * m.normal[2]);
      if (front < 0.02) continue;
      const gap = Math.hypot(...[0, 1, 2].map((k) => Math.max(m.min[k] - p[k], 0, p[k] - m.max[k])));
      if (gap < near && inSight(p[0], p[2], m)) {
        near = gap;
        best = m;
      }
    }
    if (best) {
      // Other mirrors in the picture must not read the texture that is being drawn.
      shared.uMirrorView.value = blank;
      bounds.min.set(...best.min).add(PLACE);
      bounds.max.set(...best.max).add(PLACE);
      views.glass.render(gl, scene, root.camera, new Vector3(...best.point).add(PLACE), new Vector3(...best.normal), width, height, bounds);
      shared.uMirrorView.value = views.glass.texture;
      shared.uMirrorMatrix.value.copy(views.glass.matrix);
    }
    if (eye.y > PLACE.y + 0.05) {
      views.floor.render(gl, scene, root.camera, PLACE, UP, width, height);
      shared.uFloorView.value = views.floor.texture;
      shared.uFloorMatrix.value.copy(views.floor.matrix);
      shared.uFloorOn.value = 1;
    }
    if (best) shared.uMirrorId.value = best.id;
  }, -1);

  return null;
}

/** Makes the most recent capture the only one in use. */
function settleRoom(): void {
  shared.uRoomA.value = shared.uRoomB.value;
  shared.uBoxMinA.value.copy(shared.uBoxMinB.value);
  shared.uBoxMaxA.value.copy(shared.uBoxMaxB.value);
  shared.uBoxAtA.value.copy(shared.uBoxAtB.value);
  shared.uRoomMix.value = 0;
}
