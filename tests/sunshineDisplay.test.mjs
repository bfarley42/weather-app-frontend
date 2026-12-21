import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSunshineHours, sunshineRowsForDate } from '../src/utils/sunshineDisplay.ts';

test('sunshine totals keep hundredths, trailing zeros and missing values', () => {
  assert.deepEqual([2.45, 1.1, 0, 2.456, null, undefined].map(formatSunshineHours),
    ['2.45', '1.10', '0.00', '2.46', '--', '--']);
});

test('only the station-local date is shown, even across UTC midnight', () => {
  const rows = [
    { ts_local: '2026-12-19T23:00:00', ts_utc: '2026-12-20T04:00:00Z' },
    { ts_local: '2026-12-20T00:00:00' },
    { ts_local: '2026-12-20T23:00:00', ts_utc: '2026-12-21T04:00:00Z' },
    { ts_local: '2026-12-21T00:00:00' },
  ];
  assert.deepEqual(sunshineRowsForDate(rows, '2026-12-20'), rows.slice(1, 3));
  assert.deepEqual(sunshineRowsForDate(rows, null), []);
});
