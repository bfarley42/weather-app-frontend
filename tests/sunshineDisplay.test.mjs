import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSunshineHours } from '../src/utils/sunshineDisplay.ts';

test('sunshine totals keep hundredths, trailing zeros and missing values', () => {
  assert.deepEqual([2.45, 1.1, 0, 2.456, null, undefined].map(formatSunshineHours),
    ['2.45', '1.10', '0.00', '2.46', '--', '--']);
});
