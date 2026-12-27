import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copy } from '../src/i18n/copy.ts';
import { textsFor } from '../src/i18n/index.ts';
import { isReachable } from '../src/ui/validate.ts';

const shape = (value: unknown): unknown =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)])) : typeof value;

test('English and Turkish have the same texts, none of them empty', () => {
  assert.deepEqual(shape(copy.tr), shape(copy.en));
  const visit = (value: unknown, path: string): void => {
    if (typeof value === 'string') assert.ok(value.trim(), path);
    else if (typeof value === 'object' && value !== null) for (const [k, v] of Object.entries(value)) visit(v, `${path}.${k}`);
  };
  visit(copy, 'copy');
});

test('numbers follow the language', () => {
  assert.equal(textsFor('en').money({ amount: 220000, currency: 'GBP' }), '£220,000');
  assert.equal(textsFor('tr').money({ amount: 220000, currency: 'GBP' }), '£220.000');
  assert.equal(textsFor('tr').area(100), '100 m²');
});

test('an email address or a phone number is accepted as contact', () => {
  for (const good of ['a@b.co', ' name@example.com ', '+90 555 000 00 00', '(0392) 000-0000']) assert.ok(isReachable(good), good);
  for (const bad of ['', 'name', 'name@', 'name@host', '12345', '+90 abc 000 00 00', 'a b@c.de']) assert.ok(!isReachable(bad), bad);
});
