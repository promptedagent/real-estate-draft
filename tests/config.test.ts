import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { allUnits, mainBuilding, project, tour, tourUnit } from '../src/config/index.ts';

const cameras = new Set(project.cameras.map((c) => c.id));

test('floors are numbered without gaps and stay inside the facade', () => {
  assert.deepEqual(mainBuilding.floors.map((f) => f.level), mainBuilding.floors.map((_, i) => i + 1));
  for (const f of mainBuilding.floors) {
    const [first, last] = f.bays;
    assert.ok(first >= 0 && last < mainBuilding.bays.length, `floor ${f.level}`);
    assert.equal(f.front.length, last - first + 1, `front of floor ${f.level}`);
    assert.equal(f.rear.length, last - first + 1, `rear of floor ${f.level}`);
    for (const u of f.units) assert.ok(u.bays[0] >= first && u.bays[1] <= last, u.id);
  }
});

test('apartment ids are unique and their data is complete', () => {
  assert.equal(new Set(allUnits.map((u) => u.id)).size, allUnits.length);
  for (const u of allUnits) {
    assert.ok(['available', 'reserved', 'sold'].includes(u.status), `${u.id} has status ${u.status}`);
    assert.ok(u.area > 0 && u.bedrooms > 0 && u.bathrooms > 0 && u.features.length > 0, u.id);
  }
});

test('the tour leads to an available apartment on its own floor', () => {
  assert.equal(tourUnit.id, tour.unit);
  assert.equal(tourUnit.status, 'available');
  assert.equal(tourUnit.tour, tour.id);
  assert.ok(mainBuilding.floors.find((f) => f.level === tour.level)?.units.includes(tourUnit));
  assert.deepEqual(allUnits.filter((u) => u.tour).map((u) => u.id), [tour.unit]);
});

test('every room shown on the page has its pictures', () => {
  for (const id of tour.pictures) {
    assert.ok(tour.rooms.some((r) => r.id === id), id);
    for (const time of ['day', 'night']) assert.ok(existsSync(new URL(`../public/rooms/${id}-${time}.webp`, import.meta.url)), `${id}-${time}: npm run poster`);
  }
});

test('every camera named by the page exists', () => {
  for (const id of Object.values(project.scenes)) assert.ok(cameras.has(id), id);
  for (const a of project.amenities) if (a.camera) assert.ok(cameras.has(a.camera), a.camera);
});

test('texts in the configuration exist in every language', () => {
  const visit = (value: unknown, path: string): void => {
    if (typeof value !== 'object' || value === null) return;
    if ('en' in value || 'tr' in value) {
      for (const lang of project.languages) assert.ok((value as Record<string, string>)[lang]?.trim(), `${path}.${lang}`);
      return;
    }
    for (const [key, child] of Object.entries(value)) visit(child, `${path}.${key}`);
  };
  visit(project, project.id);
});

test('the demonstration cannot send anything', () => {
  assert.deepEqual(project.contact, { whatsapp: null, endpoint: null });
});
