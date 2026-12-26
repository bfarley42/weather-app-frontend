import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSunshineHours, sunshineBarStyle } from '../src/utils/sunshineDisplay.ts';

test('sunshine totals keep hundredths, trailing zeros and missing values', () => {
  assert.deepEqual([2.45, 1.1, 0, 2.456, null, undefined].map(formatSunshineHours),
    ['2.45', '1.10', '0.00', '2.46', '--', '--']);
});

test('positive low sun gets a visible pale bar without changing its percentage', () => {
  assert.equal(sunshineBarStyle(0), null);
  for (const percent of [1, 5]) {
    assert.deepEqual(sunshineBarStyle(percent / 100),
      { height: percent + '%', minHeight: 6, background: '#ffeb99' });
  }
  assert.equal(parseFloat(sunshineBarStyle(.55).height).toFixed(1), '55.0');
  assert.equal(sunshineBarStyle(.55).background, '#fbbf24');
});
