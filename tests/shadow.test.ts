import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installEvenShadows } from '../src/three/materials/shadow.ts';

test('the shadow filter still finds its place in this version of three.js', () => {
  assert.ok(installEvenShadows());
});
