import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mainBuilding } from '../src/config/index.ts';
import { angleBetween, fitDistance, limitOrbit, NO_INSETS, type Orbit } from '../src/three/camera/orbit.ts';
import { buildBuilding, BUILDING_PARTS, facadeWalls, FLOOR_SLOTS } from '../src/three/exterior/buildingGeometry.ts';
import { buildFloorPlan, unitAt } from '../src/three/exterior/floorPlan.ts';
import { computeMassing, pickingVolumes, pickLevel } from '../src/three/exterior/massing.ts';

const massing = computeMassing(mainBuilding);

test('pointing at the front of a storey finds that storey', () => {
  const volumes = pickingVolumes(massing);
  for (const l of massing.levels) {
    const origin = { x: (l.x0 + l.x1) / 2, y: (l.y + l.top) / 2, z: 80 };
    assert.equal(pickLevel(volumes, origin, { x: 0, y: 0, z: -1 }), l.level);
    assert.equal(pickLevel(volumes, { ...origin, z: -80 }, { x: 0, y: 0, z: 1 }), l.level);
  }
  assert.equal(pickLevel(volumes, { x: 0, y: 90, z: 80 }, { x: 0, y: 0, z: -1 }), null);
});

test('the opened storey shows every apartment once', () => {
  for (const f of mainBuilding.floors) {
    const level = massing.levels.find((l) => l.level === f.level)!;
    const plan = buildFloorPlan(mainBuilding, massing, level, null);
    assert.deepEqual(plan.units.map((u) => u.id).sort(), f.units.map((u) => u.id).sort());
    for (const u of plan.units) {
      const [x0, z0, x1, z1] = u.rects[0];
      assert.equal(unitAt(plan.units, (x0 + x1) / 2, (z0 + z1) / 2)?.id, u.id);
    }
  }
});

test('facade geometry is sound and tagged with a storey', () => {
  const { parts } = buildBuilding(mainBuilding);
  for (const part of BUILDING_PARTS) {
    const g = parts[part].toGeometry();
    const count = g.attributes.position.count;
    assert.ok(count > 0, part);
    assert.ok((g.index!.array as Uint32Array).every((i) => i < count), part);
    assert.ok((g.attributes.position.array as Float32Array).every(Number.isFinite), part);
    assert.ok((g.attributes.aFloor.array as Float32Array).every((f) => f >= 0 && f < FLOOR_SLOTS), part);
  }
});

test('the camera stays above ground and in its zoom range', () => {
  const limits = { elevation: [-0.3, 1.2], distance: [30, 160], floor: 1.6 } as const;
  const o: Orbit = { azimuth: 0, elevation: -1.4, distance: 900, x: 0, y: 14, z: 0, fov: 30 };
  const kept = limitOrbit(o, limits);
  assert.equal(kept.distance, 160);
  assert.ok(kept.y + Math.sin(kept.elevation) * kept.distance >= 1.6 - 1e-9);
  assert.equal(limitOrbit({ ...o, elevation: 3 }, limits).elevation, 1.2);
});

test('turns take the shorter way round', () => {
  assert.ok(Math.abs(angleBetween(0.1, Math.PI * 2 - 0.1) + 0.2) < 1e-9);
  assert.ok(Math.abs(angleBetween(-7, -7 + 0.3) - 0.3) < 1e-9);
});

test('a covered window needs more distance', () => {
  const o: Orbit = { azimuth: 0.4, elevation: 0.2, distance: 90, x: 0, y: 14, z: -8, fov: 30 };
  const box = { min: [-20, 0, -16], max: [20, 36, 0] } as const;
  assert.ok(fitDistance(o, box, 1440, 900, { ...NO_INSETS, right: 860 }) > fitDistance(o, box, 1440, 900, NO_INSETS));
});

test('the plan of an opened storey respects windows and loggias', () => {
  for (const l of massing.levels) {
    // Windows in both end walls stay open.
    const walls = facadeWalls(mainBuilding, massing, l);
    for (const isEnd of [([x0]: (typeof walls)[number]) => x0 < l.x0 + 0.1, ([, , x1]: (typeof walls)[number]) => x1 > l.x1 - 0.1]) {
      const end = walls.filter((wall) => isEnd(wall) && wall[2] - wall[0] < 0.3);
      assert.ok(end.length > 0, `floor ${l.level}: no end wall`);
      for (const { from, to } of mainBuilding.sideOpenings) {
        const middle = -(from + to) / 2;
        assert.ok(!end.some(([, z0, , z1]) => z0 < middle && z1 > middle), `floor ${l.level}: end window is walled up`);
      }
    }
    // Furniture ends at the glazing behind every loggia.
    const { position } = buildFloorPlan(mainBuilding, massing, l, null).model.toGeometry().attributes;
    l.config.front.forEach((spec, at) => {
      if ((typeof spec === 'string' ? spec : spec.kind) !== 'loggia') return;
      const bay = l.config.bays[0] + at;
      for (let i = 0; i < position.count; i++) {
        const inBay = position.getX(i) > massing.edges[bay] + 0.06 && position.getX(i) < massing.edges[bay + 1] - 0.06;
        assert.ok(!inBay || position.getZ(i) < -mainBuilding.loggiaDepth, `floor ${l.level}: furniture on the loggia`);
      }
    });
  }
});
