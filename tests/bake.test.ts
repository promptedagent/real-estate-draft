import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import sharp from 'sharp';
import { exteriorPrint, interiorPrint } from '../scripts/lib/fingerprint.ts';
import { exteriorModel, SECTIONS } from '../src/three/exterior/model.ts';
import { buildApartment } from '../src/three/interior/apartment.ts';
import { ATLAS_SIZE, vertexLayout } from '../src/three/interior/lightmap.ts';

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url));
const known = JSON.parse(String(await read('scripts/bake.json'))) as Record<string, string>;

test('stored light belongs to the present rooms', async () => {
  const kit = buildApartment();
  assert.equal(known.interior, interiorPrint(kit), 'rooms or furniture have changed: npm run bake -- interior');
  assert.equal((await read('public/baked/interior.bin')).length, vertexLayout(kit).total * 6);
  for (const time of ['day', 'night']) {
    const { width, height } = await sharp(await read(`public/baked/interior-${time}.webp`)).metadata();
    assert.deepEqual([width, height], [ATLAS_SIZE, ATLAS_SIZE]);
  }
});

test('stored shade belongs to the present building and site', async () => {
  const model = exteriorModel();
  assert.equal(known.exterior, exteriorPrint(model), 'building or site have changed: npm run bake -- exterior');
  const file = await read('public/baked/exterior.bin');
  const counts = SECTIONS.map((name) => model.reduce((n, m) => n + (m.section === name ? m.builder.vertexCount : 0), 0));
  assert.deepEqual(SECTIONS.map((_, i) => file.readUInt32LE(i * 4)), counts);
  // Open sky and lamp light, one byte each for every vertex
  assert.equal(file.length, SECTIONS.length * 4 + 2 * counts.reduce((a, b) => a + b));
});
