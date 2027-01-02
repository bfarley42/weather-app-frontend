import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  anchorForecast, anchorOffset, anchorWeight, anchoredTemp, stationHour, todayHighLow, windText, ANCHOR_HOURS,
} from '../src/utils/todayRange.ts';
import { todayTimeline, hourSummaries } from '../src/sky/scene.ts';

// KARB, Dec 19 2026: NWS grid (DTX 43,27, issued 14:35Z; the same 17F block covered 11Z-14Z),
// local hours EST. Observed: 29 at midnight ... 24 at 3-5 AM, 26 at 6 AM, 25 at 7 AM.
const KARB_GRID = [[3, 25], [4, 24], [5, 20], [6, 17], [7, 17], [8, 17], [9, 19], [10, 22], [11, 25],
  [12, 26], [13, 28], [14, 30], [15, 30], [16, 30], [17, 32], [18, 30], [19, 31], [20, 30], [21, 30], [22, 27], [23, 30]];
const points = KARB_GRID.map(([hour, temp]) => ({ hour, temp }));

test('station-local hour', () => {
  assert.equal(stationHour(Date.parse('2026-12-19T12:01:00Z'), 'America/Detroit'), 7);
  assert.equal(stationHour(Date.parse('2026-12-19T05:30:00Z'), 'America/Chicago'), 23);
});

test('offset: live minus the forecast for the current hour; weight fades to 0', () => {
  assert.equal(anchorOffset(points, 7, 25), 8);
  assert.equal(anchorOffset(points, 7, null), 0);
  assert.equal(anchorOffset([{ hour: 9, temp: 19 }], 7, 25), 0, 'no forecast at or before now: no shift');
  assert.equal(anchorWeight(0), 1);
  assert.equal(anchorWeight(3), 0.5);
  assert.equal(anchorWeight(ANCHOR_HOURS), 0);
  assert.equal(anchorWeight(20), 0);
  assert.equal(anchoredTemp(null, 8, 1), null);
});

test('Ann Arbor 7:01 AM: 8 AM is no longer a 17F drop, and H/L cover every hour shown', () => {
  const ahead = anchorForecast(points, 7, 25);
  assert.equal(ahead[0].hour, 8);
  assert.equal(Math.round(ahead[0].temp), 24, '17 + 8 * 5/6');
  assert.equal(Math.round(ahead[1].temp), 24, '9 AM: 19 + 8 * 4/6');
  assert.equal(ahead.find(p => p.hour === 17).temp, 32, 'beyond 6 h: the forecast as issued');
  const range = todayHighLow(29, 24, 25, ahead);
  assert.equal(range.high, 32);
  assert.equal(Math.round(range.low), 24);
  assert.ok(range.highFromForecast);
  assert.ok(!range.lowFromForecast);
  // Unanchored, the card would have needed L 17 to agree with its own 8 AM hour.
  assert.equal(todayHighLow(29, 24, 25, anchorForecast(points, 7, null)).low, 17);
});

test('H/L: observed only, forecast only, nothing', () => {
  assert.deepEqual(todayHighLow(30, 20, 25, []), { high: 30, low: 20, highFromForecast: false, lowFromForecast: false });
  const r = todayHighLow(null, null, null, [{ hour: 9, temp: 12 }, { hour: 15, temp: 31 }]);
  assert.equal(r.high, 31); assert.equal(r.low, 12); assert.ok(r.highFromForecast && r.lowFromForecast);
  assert.equal(todayHighLow(null, null, null, []).high, null);
  assert.ok(!todayHighLow(30, 20, 25, [{ hour: 15, temp: 30.2 }]).highFromForecast, 'a tie as shown is not a forecast high');
  assert.equal(todayHighLow(30, 20, 41, []).high, 41, 'the live now counts');
});

test('the scrubber shows the same anchored hours the H/L use', () => {
  const fc = KARB_GRID.map(([h, t]) => ({ local_hour: h, temp_f: t, wind_mph: 0, wind_dir_deg: 200, condition: null }));
  const live = { label: 'Cloudy', skyCode: 'OVC', wxCode: null, tempF: 25, feelsLikeF: 18, windMph: 5, windDirDeg: 200, row: {} };
  const { summaries } = todayTimeline([], fc, 7 * 60 + 1, { minutes: 0 }, live);
  const eight = summaries.find(h => h.hour === 8);
  assert.equal(eight.kind, 'forecast');
  assert.equal(Math.round(eight.tempF), 24);
  const ahead = anchorForecast(points, 7, 25);
  for (const h of summaries.filter(s => s.kind === 'forecast'))
    assert.equal(h.tempF, ahead.find(p => p.hour === h.hour).temp, `hour ${h.hour}`);
  assert.equal(hourSummaries(fc, 'forecast').find(h => h.hour === 8).tempF, 17, 'raw rows are not changed');
});

test('wind text: Calm at 0 mph, -- when missing', () => {
  assert.equal(windText(0, 'SSW'), 'Calm');
  assert.equal(windText(0.4, 'SSW'), 'Calm');
  assert.equal(windText(null, 'SSW'), 'No wind report');
  assert.equal(windText(undefined), 'No wind report');
  assert.equal(windText(Number.NaN), 'No wind report');
  assert.equal(windText(12.4, 'SSW'), '12 mph SSW');
  assert.equal(windText(7), '7 mph');
});
