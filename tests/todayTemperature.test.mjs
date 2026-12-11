import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stationDate, stationInstant, todayObservations, observationInstant, withStoredFeelsLike } from '../src/utils/todayTemperature.ts';

test('calendar date follows the station across browser/UTC midnight', () => {
  const now = new Date('2026-10-26T02:30:00Z');
  assert.equal(stationDate(now, 'America/Anchorage'), '2026-10-25');
  assert.equal(stationDate(now, 'Asia/Tokyo'), '2026-10-26');
});

test('spring and fall calendar days span 23 and 25 real hours', () => {
  const zone = 'America/New_York';
  assert.equal(stationInstant('2026-03-09T00:00:00', zone) - stationInstant('2026-03-08T00:00:00', zone), 23 * 3600000);
  assert.equal(stationInstant('2026-11-02T00:00:00', zone) - stationInstant('2026-11-01T00:00:00', zone), 25 * 3600000);
});

test('both fall-back observations retain distinct chronological instants', () => {
  const first = stationInstant('2026-11-01T01:00:00', 'America/New_York');
  const second = stationInstant('2026-11-01T01:00:00', 'America/New_York', first);
  assert.equal(new Date(first).toISOString(), '2026-11-01T05:00:00.000Z');
  assert.equal(second - first, 3600000);
});

test('a lone second fall-back hour uses UTC evidence, not a guessed local offset', () => {
  assert.equal(observationInstant({ ts_local: '2026-11-01T01:00:00', ts_utc: '2026-11-01T06:00:00' }, 'America/New_York'), Date.parse('2026-11-01T06:00:00Z'));
});

test('feels-like supplementation preserves day evidence and matches repeated clocks by measurements', () => {
  const row = (temp, utc) => ({ ts_local: '2026-11-01T01:00:00', ts_utc: utc, tmpf: temp, relh_pct: 60, avg_wspd_mph: 10 });
  const day = [row(40, '2026-11-01T05:00:00Z'), row(30, '2026-11-01T06:00:00Z')];
  const stored = [{ ...day[1], feelslike_f: 20 }, { ...day[0], feelslike_f: 32 }];
  assert.deepEqual(withStoredFeelsLike(day, stored).map(r => r.feelslike_f), [32, 20]);
  assert.deepEqual(withStoredFeelsLike(day, []).map(r => r.feelslike_f), [null, null]);
  assert.deepEqual(withStoredFeelsLike(day, stored).map(r => r.ts_utc), day.map(r => r.ts_utc));
});

test('current day retains gaps, nulls, zero and duplicate hours without padding', () => {
  const rows = [
    { ts_local: '2026-10-25T23:00:00', tmpf: 99 },
    { ts_local: '2026-10-26T02:00:00', tmpf: 0 },
    { ts_local: '2026-10-26T04:00:00', tmpf: null },
    { ts_local: '2026-10-26T06:00:00', tmpf: 10 },
  ];
  assert.deepEqual(todayObservations(rows, '2026-10-26'), rows.slice(1));
  assert.deepEqual(todayObservations(rows, '2026-10-27'), []);
});
