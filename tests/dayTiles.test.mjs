import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDayAverages, forecastPrecipTile, formatDayLabel } from '../src/utils/dayTiles.ts';
import { seasonStart, seasonTotal, snowBars } from '../src/utils/snowfall.ts';

const hour = (ts, wind, rh, dp) => ({ ts_local: ts, wind_speed_mph: wind, humidity_pct: rh, dewpoint_f: dp });

test('Today tiles average only the hours since local midnight', () => {
  const rows = [
    hour('2026-12-15T22:00:00', 20, 90, 30),   // yesterday: excluded
    hour('2026-12-15T23:00:00', 20, 90, 30),
    hour('2026-12-16T00:00:00', 4, 70, 20),
    hour('2026-12-16T01:00:00', 8, null, 22),
    hour('2026-12-16T02:00:00', null, 80, null),
  ];
  assert.deepEqual(calendarDayAverages(rows, '2026-12-16'), { windMph: 6, humidityPct: 75, dewpointF: 21 });
});

test('no rows for the day, or no date, gives nulls rather than zeros', () => {
  const empty = { windMph: null, humidityPct: null, dewpointF: null };
  assert.deepEqual(calendarDayAverages([hour('2026-12-15T23:00:00', 5, 50, 20)], '2026-12-16'), empty);
  assert.deepEqual(calendarDayAverages([hour('2026-12-16T01:00:00', 5, 50, 20)], null), empty);
  assert.deepEqual(calendarDayAverages(null, '2026-12-16'), empty);
});

test('forecast precip tile shows the amount when NWS gives one, else the chance', () => {
  assert.deepEqual(forecastPrecipTile(0.123, 80.4), { value: '0.12"', label: 'PRECIP · 80%' });
  assert.deepEqual(forecastPrecipTile(0, null), { value: '0.00"', label: 'PRECIP' });
  assert.deepEqual(forecastPrecipTile(null, 30), { value: '30%', label: 'PRECIP CHANCE' });
  assert.deepEqual(forecastPrecipTile(null, null), { value: '--', label: 'PRECIP CHANCE' });
});

test('modal subtitles use a readable date, not an ISO date and time zone', () => {
  assert.equal(formatDayLabel('2026-12-14'), 'Mon, Dec 14, 2026');
  assert.equal(formatDayLabel('nonsense'), 'nonsense');
});

const snowDay = (date, inches, trace = false) => ({ date, snowfall_in: inches, trace });

test('snow season starts July 1', () => {
  assert.equal(seasonStart('2026-12-14'), '2026-07-01');
  assert.equal(seasonStart('2026-02-10'), '2025-07-01');
  assert.equal(seasonStart('2026-07-01'), '2026-07-01');
});

test('14 daily bars end on the shown day, oldest first, with traces and unknowns', () => {
  const bars = snowBars([snowDay('2026-12-14', 3.4), snowDay('2026-12-13', 0, true), snowDay('2026-12-02', 1.2)], '2026-12-14');
  assert.equal(bars.length, 14);
  assert.equal(bars[0].date, '2026-12-01');
  assert.deepEqual(bars[1], { date: '2026-12-02', inches: 1.2, trace: false });
  assert.deepEqual(bars[12], { date: '2026-12-13', inches: 0, trace: true });
  assert.deepEqual(bars[13], { date: '2026-12-14', inches: 3.4, trace: false });
  assert.equal(bars[5].inches, 0, 'no stored row: no snowfall recorded');
  assert.equal(snowBars([snowDay('2026-12-14', null)], '2026-12-14')[13].inches, null, 'a stored day without a value stays unknown');
});

test('season total sums the season through the shown day only', () => {
  const days = [snowDay('2026-06-30', 9), snowDay('2026-11-28', 6.0), snowDay('2026-12-14', 3.4), snowDay('2026-12-15', 2), snowDay('2026-12-01', null)];
  assert.equal(seasonTotal(days, '2026-07-01', '2026-12-14'), 9.4);
  assert.equal(seasonTotal([snowDay('2026-12-01', null)], '2026-07-01', '2026-12-14'), null);
});
