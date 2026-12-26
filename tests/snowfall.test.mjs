import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, confidenceLabel, depthLabel, hasSnowfall, hasSnowToShow, localDate, obsHourLabel, parseSnowfall,
  reportLine, snowAmount, snowRange, sourceLabel, windowPointLabel,
} from '../src/utils/snowfall.ts';

const observer = (status, assigned = 3.4) => ({
  id: `X${Math.random()}`, network: 'cocorahs', name: 'ANN ARBOR 1.9 W', distance_mi: 3.5, bearing: 'NW',
  elev_diff_ft: 78, status, assigned_in: assigned, reports: [],
});
const day = (over = {}) => ({
  date: '2026-12-14', snowfall_in: 3.6, trace: false, low_in: 3.1, high_in: 4.0, snow_depth_in: 0, depth_source: 'observers',
  source: 'observers', method: 'hourly_precip', confidence: 'high', nohrsc_in: 3.12, nohrsc_complete: true,
  observers_considered: 17, observers: [observer('used'), observer('used'), observer('used'), observer('partial', null)],
  computed_at: null, ...over,
});

test('snow days: snowfall or trace for the tile; past days also show snow on the ground', () => {
  assert.equal(hasSnowfall(day()), true);
  assert.equal(hasSnowfall(day({ snowfall_in: 0, trace: true })), true);
  assert.equal(hasSnowfall(day({ snowfall_in: 0.0 })), false);
  assert.equal(hasSnowfall(null), false);
  assert.equal(hasSnowToShow(day({ snowfall_in: 0, snow_depth_in: 6 })), true);
  assert.equal(hasSnowToShow(day({ snowfall_in: 0, snow_depth_in: 0.5 })), true);
});

test('amounts, trace and ranges', () => {
  assert.equal(snowAmount(day()), '3.6"');
  assert.equal(snowAmount(day({ snowfall_in: 0, trace: true })), 'Trace');
  assert.equal(snowAmount(day({ snowfall_in: null })), 'No report');
  assert.equal(snowRange(day()), '3.1–4.0"');
  assert.equal(snowRange(day({ low_in: 3.5, high_in: 3.7 })), null);          // too close to matter
  assert.equal(snowRange(day({ source: 'station' })), null);                   // station measured its own
});

test('labels for confidence, source and depth', () => {
  assert.equal(confidenceLabel('low'), 'Low confidence');
  assert.equal(sourceLabel(day()), 'From 3 nearby observers');
  assert.equal(sourceLabel(day({ source: 'station' })), 'Measured at the station');
  assert.equal(sourceLabel(day({ source: 'nohrsc', observers: [] })), 'NOAA snowfall analysis (no nearby observers)');
  assert.equal(sourceLabel(day({ source: 'nohrsc', observers: [observer('single')] })), 'NOAA snowfall analysis (1 nearby observer)');
  assert.equal(sourceLabel(day({ source: 'nohrsc', observers: [observer('disagree', 0), observer('disagree', 4)] })),
    'NOAA snowfall analysis (nearby observers disagreed)');
  assert.equal(depthLabel(day({ snow_depth_in: 4 })), '4" on the ground this morning');
  assert.equal(depthLabel(day({ snow_depth_in: null })), null);
  assert.equal(depthLabel(day({ snow_depth_in: 0 })), 'No snow on the ground this morning');
  assert.equal(depthLabel(day({ snow_depth_in: 0 }), true), null);
});

test('report windows read in local standard time', () => {
  assert.equal(obsHourLabel(7), '7 AM');
  assert.equal(obsHourLabel(18), '6 PM');
  assert.equal(obsHourLabel(24), 'midnight');
  assert.equal(obsHourLabel(null), 'time unknown');
  assert.equal(windowPointLabel('2026-12-14T07:00'), 'Dec 14, 7 AM');
  assert.equal(reportLine({ report_date: '2026-12-15', obs_hour_lst: 7, window_start: '2026-12-14T07:00',
    window_end: '2026-12-15T07:00', reported_in: 5.2, trace: false, assigned_in: 4.03, method: 'hourly_precip' }),
  'Reported 5.2" for Dec 14, 7 AM – Dec 15, 7 AM');
});

test('local dates for Today ("yesterday" in the station time zone)', () => {
  const lateEvening = new Date('2026-12-15T04:30:00Z');        // 11:30 PM Dec 14 in Detroit
  assert.equal(localDate('America/Detroit', lateEvening), '2026-12-14');
  assert.equal(localDate('UTC', lateEvening), '2026-12-15');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('parse fills missing arrays and rejects bad payloads', () => {
  const r = parseSnowfall({ station_id: 'KARB', start: '2026-12-14', end: '2026-12-14', days: [{ ...day(), observers: undefined }], note: 'n' });
  assert.deepEqual(r.days[0].observers, []);
  assert.deepEqual(r.credits, []);
  assert.throws(() => parseSnowfall({ detail: 'nope' }));
});
