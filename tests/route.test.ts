import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allUnits, levelOfUnit, mainBuilding, tour } from '../src/config/index.ts';
import { fromHash, toHash } from '../src/state/route.ts';
import { useApp } from '../src/state/store.ts';

test('every view survives the way into the address and back', () => {
  const places = [
    { view: 'explore', level: null, unit: null },
    ...mainBuilding.floors.map((f) => ({ view: 'floor', level: f.level, unit: null })),
    ...allUnits.map((u) => ({ view: 'floor', level: levelOfUnit(u.id)!, unit: u.id })),
  ] as const;
  for (const place of places) assert.deepEqual(fromHash(toHash(place as never)), place);
  assert.equal(fromHash('#tour')?.view, 'tour');
});

test('unknown addresses are ignored', () => {
  for (const hash of ['', '#', '#viewing', '#floor-0', '#floor-99', '#a-999', '#floor-3x']) assert.equal(fromHash(hash), null, hash);
});

test('leaving the tour shows the building, without 3D it shows the page', () => {
  const s = () => useApp.getState();
  const room = tour.rooms[0].id;
  s().enterTour(room);
  assert.deepEqual([s().view, s().unit, s().startRoom], ['tour', tour.unit, room]);
  s().leaveTour();
  assert.deepEqual([s().view, s().level, s().unit], ['explore', null, null]);
  s().set({ webgl: false });
  s().explore();
  assert.equal(s().view, 'home');
  s().enterTour();
  assert.deepEqual([s().view, s().unit], ['floor', tour.unit]);
  s().closeFloor();
  assert.equal(s().view, 'home');
  s().set({ webgl: true });
});
