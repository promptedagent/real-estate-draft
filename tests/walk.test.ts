import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tour } from '../src/config/index.ts';
import { random } from '../src/three/geometry/MeshBuilder.ts';
import { BLOCKERS, isFree, RADIUS, route, walk } from '../src/three/interior/collide.ts';
import { BALCONY, roomAt, ROOMS } from '../src/three/interior/plan.ts';

const start = tour.spawn.position;

test('the visitor starts on free floor with a free first step', () => {
  assert.ok(isFree(...start));
  const a = (tour.spawn.heading * Math.PI) / 180;
  const [x, z] = walk(start[0], start[1], -Math.sin(a) * 1.8, -Math.cos(a) * 1.8);
  assert.ok(Math.hypot(x - start[0], z - start[1]) > 1.75);
});

test('every room in the list exists, is free to stand in and can be reached on foot', () => {
  for (const room of tour.rooms) {
    assert.equal(roomAt(...room.position), room.id);
    assert.ok(isFree(...room.position), room.id);
    let [x, z] = start;
    for (const [px, pz] of route(start, room.position) ?? []) [x, z] = walk(x, z, px - x, pz - z);
    assert.ok(Math.hypot(x - room.position[0], z - room.position[1]) < 0.05, `${room.id} ends at ${x.toFixed(2)}, ${z.toFixed(2)}`);
  }
  assert.deepEqual(new Set(tour.rooms.map((r) => r.id)), new Set(ROOMS.map((r) => r.id)));
});

test('nobody walks through a wall, a piece of furniture or the balustrade', () => {
  const rand = random(3);
  let [x, z] = start;
  let turn = 0;
  for (let i = 0; i < 40000; i++) {
    if (i % 40 === 0) turn = rand() * Math.PI * 2;
    [x, z] = walk(x, z, Math.cos(turn) * 0.09, Math.sin(turn) * 0.09);
    assert.ok(isFree(x, z, RADIUS - 0.02), `inside something at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    assert.ok(x > 0 && x < BALCONY.east && z > -13.9 && z < BALCONY.south, `outside at ${x.toFixed(2)}, ${z.toFixed(2)}`);
  }
});

test('one long frame cannot jump across a wall', () => {
  for (const [dx, dz] of [[30, 0], [-30, 0], [0, 30], [0, -30]]) {
    const [x, z] = walk(start[0], start[1], dx, dz);
    assert.ok(isFree(x, z, RADIUS - 0.02));
    assert.ok(roomAt(x, z) !== null, `ended at ${x}, ${z}`);
  }
  assert.ok(BLOCKERS.length > 40);
});
