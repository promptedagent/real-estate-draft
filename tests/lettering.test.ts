import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lettering, outline } from '../src/brand/lettering.ts';

test('metal letters are equally tall and have no spikes', () => {
  const half = 0.08;
  // The tail of the Q hangs lower.
  for (const char of 'ABCDEFGHIJKLMNOPRSTUVWXYZ') {
    const { strokes } = lettering(char);
    const points = strokes.flatMap((stroke) => outline(stroke, half * 2));
    const heights = points.map(([, y]) => y);
    assert.ok(Math.abs(Math.min(...heights) + half) < 0.011, `${char} starts at ${Math.min(...heights)}`);
    assert.ok(Math.abs(Math.max(...heights) - 1 - half) < 0.011, `${char} ends at ${Math.max(...heights)}`);
  }
});
