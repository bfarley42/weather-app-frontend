import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skyFlag } from '../src/sky/flag.ts';

test('the sky is on by default; ?sky=0 / ?sky=off turn it off; styles still selectable', () => {
  assert.deepEqual(skyFlag(''), { on: true, style: null });
  assert.deepEqual(skyFlag('?sky=1'), { on: true, style: null });
  assert.deepEqual(skyFlag('?station=KARB'), { on: true, style: null });
  assert.equal(skyFlag('?sky=0').on, false);
  assert.equal(skyFlag('?sky=off').on, false);
  assert.deepEqual(skyFlag('?sky=papercut'), { on: true, style: 'papercut' });
});
