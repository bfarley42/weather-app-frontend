import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowsForStationDate } from '../src/utils/stationDayRows.ts';

test('only the station-local date is shown, even across UTC midnight', () => {
  const rows = [
    { ts_local: '2026-12-19T23:00:00', ts_utc: '2026-12-20T04:00:00Z' },
    { ts_local: '2026-12-20T00:00:00' },
    { ts_local: '2026-12-20T23:00:00', ts_utc: '2026-12-21T04:00:00Z' },
    { ts_local: '2026-12-21T00:00:00' },
  ];
  assert.deepEqual(rowsForStationDate(rows, '2026-12-20'), rows.slice(1, 3));
  assert.deepEqual(rowsForStationDate(rows, null), []);
});

test('both repeated station hours survive the fall clock change in source order', () => {
  const rows = ['05', '06'].map(hour => ({
    ts_local: '2026-11-01T01:00:00', ts_utc: '2026-11-01T' + hour + ':00:00Z',
  }));
  assert.deepEqual(rowsForStationDate(rows, '2026-11-01'), rows);
  assert.deepEqual(rowsForStationDate(rows, '2026-11-02'), []);
});
