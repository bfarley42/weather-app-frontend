import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withTotalSky, inDaytimeWindow, windowIndexRange, windowCloudBreakdown, windowPhrase } from '../src/utils/skyWindow.ts';
import { historicalSunshine } from '../src/utils/historicalSunshine.ts';

const date = '2026-12-07';
const ts = hour => `${date}T${String(hour).padStart(2, '0')}:00:00`;

test('total cover replaces the lowest layer and keeps it', () => {
  const [row, old] = withTotalSky([{ ts_local: ts(9), skyc1: 'FEW', sky_total: 'OVC' }, { ts_local: ts(10), skyc1: 'SCT' }]);
  assert.equal(row.skyc1, 'OVC');
  assert.equal(row.skyc1_lowest, 'FEW');
  assert.equal(old.skyc1, 'SCT');
});

test('the window is 8 AM up to the end hour on the given date', () => {
  assert.equal(inDaytimeWindow(ts(7), date), false);
  assert.equal(inDaytimeWindow(ts(8), date), true);
  assert.equal(inDaytimeWindow(ts(17), date), true);
  assert.equal(inDaytimeWindow(ts(18), date), false);
  assert.equal(inDaytimeWindow(ts(12), date, 12), false);
  assert.equal(inDaytimeWindow('2026-12-06T12:00:00', date), false);
  assert.deepEqual(windowIndexRange([ts(6), ts(7), ts(8), ts(9), ts(20)], date), [2, 3]);
  assert.equal(windowIndexRange([ts(6)], date), null);
});

test('breakdown counts window hours by NWS sky range of total cover', () => {
  const rows = [[6, 'OVC'], [8, 'CLR'], [9, 'FEW'], [10, 'SCT'], [11, 'BKN'], [12, 'OVC'], [12, 'OVC'], [13, null]]
    .map(([hour, skyc1]) => ({ ts_local: ts(hour), skyc1 }));
  assert.deepEqual(windowCloudBreakdown(rows, date),
    { hours: 5, average: 47, sunnyHours: 2, partlyHours: 1, cloudyHours: 2 });
});

test('window phrases', () => {
  assert.equal(windowPhrase(), '8 AM to 6 PM');
  assert.equal(windowPhrase(12, true), '8 AM to 12 PM so far');
  assert.equal(windowPhrase(18, false, true), 'yesterday, 8 AM to 6 PM');
});

test('sunshine totals can be limited to the 8-6 window', () => {
  const day = { station_id: 'KARB', local_date: date, timezone: 'America/Detroit',
    sunrise: `${date}T07:50:00-05:00`, sunset: `${date}T17:02:00-05:00` };
  const rows = [7, 8, 9, 16].map(hour => ({ ts_local: ts(hour), skyc1: 'CLR', wxcodes: null }));
  const whole = historicalSunshine(rows, day);
  const window = historicalSunshine(rows, day, { windowEnd: 18 });
  assert.ok(whole.estimatedHours > window.estimatedHours);
  assert.equal(window.estimatedHours, 3);
  assert.equal(window.buckets.find(b => b.timestamp === ts(7)).inWindow, false);
});
