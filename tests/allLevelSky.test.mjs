import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allLevelSky, coverCode, ERA5_SKY_NOTE, gridCoverAt, metarSkySensorLimited, SKY_ANALYSIS_NOTE, skyNoteFor, withAllLevelSky } from '../src/utils/allLevelSky.ts';
import { nowConditions, skyLabel } from '../src/utils/nowConditions.ts';
import { parseLatestObservation } from '../src/utils/forecast.ts';

// KARB 2026-12-19, 2:15 PM EST (19:15Z): the 13:53 report says FEW120 under a mostly cloudy sky.
const NOW = Date.parse('2026-12-19T19:15:00Z');
const context = [
  { time: '2026-12-19T18:00:00+00:00', temp_f: 30, apparent_f: 22, sky_cover_pct: 80 },
  { time: '2026-12-19T19:00:00+00:00', temp_f: 31, apparent_f: 23, sky_cover_pct: 85 },
  { time: '2026-12-19T20:00:00+00:00', temp_f: 31, apparent_f: 23, sky_cover_pct: 90 },
];
const live = (over = {}) => ({ observed_at: '2026-12-19T18:53:00+00:00', sky_code: 'FEW', wx_code: null, condition: 'Mostly Clear',
  sky_sensor_limited: true, ...over });
const db = (over = {}) => ({ observed_at: '2026-12-19T18:00:00+00:00', metar_raw: 'KARB 191853Z AUTO 27009KT 10SM FEW120 M01/M08 A3010 RMK AO2',
  sky_code: 'FEW', wx_code: null, condition: 'Mostly Clear', ...over });

test('grid cover -> sky code, with the backend NWS ranges', () => {
  assert.deepEqual([0, 6, 7, 31, 32, 69, 70, 94, 95, 100].map(coverCode),
    ['CLR', 'CLR', 'FEW', 'FEW', 'SCT', 'SCT', 'BKN', 'BKN', 'OVC', 'OVC']);
  assert.equal(coverCode(6.4), 'CLR');
  assert.equal(coverCode(6.6), 'FEW');
});

test('grid cover for the current UTC hour only', () => {
  assert.equal(gridCoverAt(context, NOW), 85);
  assert.equal(gridCoverAt(context, Date.parse('2026-12-19T19:00:00Z')), 85);
  assert.equal(gridCoverAt(context, Date.parse('2026-12-19T21:05:00Z')), null);   // not in the context
  assert.equal(gridCoverAt([{ time: '2026-12-19T19:00:00+00:00', sky_cover_pct: null }], NOW), null);
  assert.equal(gridCoverAt(null, NOW), null);
});

test('a METAR whose sky is only the ceilometer\'s (below 12,000 ft), staffed or AUTO', () => {
  const m = metarSkySensorLimited;
  assert.equal(m('KARB 191753Z 19011KT 10SM CLR M01/M08 A3001 RMK AO2 SLP173'), true);      // staffed tower, still CLR
  assert.equal(m('KARB 191853Z AUTO 27009KT 10SM FEW120 M01/M08 A3010 RMK AO2'), true);
  assert.equal(m('KARB 191853Z AUTO 27009KT 10SM SCT045 SCT110 M01/M08 A3010 RMK AO2'), true);
  assert.equal(m('KDTW 191853Z 27009KT 10SM FEW120 BKN250 M01/M08 A3010 RMK AO2'), false); // observer added a high deck
  assert.equal(m('KXYZ 191853Z 27009KT 10SM SKC M01/M08 A3010'), false);                   // an observer's clear sky
  assert.equal(m('KXYZ 191853Z AUTO 27009KT 10SM FEW/// M01/M08 A3010'), null);            // height missing
  assert.equal(m('KXYZ 191853Z AUTO 27009KT 10SM M01/M08 A3010 RMK CLR'), null);           // sky only in remarks
  assert.equal(m(null), null);
  assert.equal(m('not a metar'), null);
});

test('only automated CLR/FEW/SCT reports are raised, and only upward', () => {
  assert.deepEqual(allLevelSky('CLR', true, 85), { skyCode: 'BKN', applied: true });
  assert.deepEqual(allLevelSky('FEW', true, 85), { skyCode: 'BKN', applied: true });
  assert.deepEqual(allLevelSky('SCT', true, 100), { skyCode: 'OVC', applied: true });
  assert.deepEqual(allLevelSky('NCD', true, 50), { skyCode: 'SCT', applied: true });
  assert.deepEqual(allLevelSky('SKC', true, 50), { skyCode: 'SKC', applied: false });   // observer's clear sky
  assert.deepEqual(allLevelSky('SCT', true, 40), { skyCode: 'SCT', applied: false });   // same category
  assert.deepEqual(allLevelSky('SCT', true, 10), { skyCode: 'SCT', applied: false });   // never lowered
  assert.deepEqual(allLevelSky('BKN', true, 100), { skyCode: 'BKN', applied: false });  // the sensor saw a deck
  assert.deepEqual(allLevelSky('FEW', false, 85), { skyCode: 'FEW', applied: false });  // a layer above 12,000 ft was seen
  assert.deepEqual(allLevelSky('FEW', null, 85), { skyCode: 'FEW', applied: false });   // unknown
  assert.deepEqual(allLevelSky('FEW', true, null), { skyCode: 'FEW', applied: false }); // no grid
  assert.deepEqual(allLevelSky(null, true, 85), { skyCode: null, applied: false });
});

test('the label follows the new sky only when it named just the sky', () => {
  const r = (label, precip = null) => ({ skyCode: 'CLR', label, precip });
  assert.equal(withAllLevelSky(r('Clear'), true, 85, skyLabel).label, 'Mostly cloudy');
  assert.equal(withAllLevelSky(r('Fair'), true, 85, skyLabel).label, 'Mostly cloudy');
  assert.equal(withAllLevelSky(r('Sunny'), true, 50, skyLabel).label, 'Partly cloudy');
  assert.equal(withAllLevelSky(r(null), true, 100, skyLabel).label, 'Cloudy');
  assert.equal(withAllLevelSky(r('Fog/Mist'), true, 85, skyLabel).label, 'Fog/Mist');
  const snowing = withAllLevelSky(r('Light snow', 'snow'), true, 85, skyLabel);
  assert.deepEqual([snowing.skyCode, snowing.label, snowing.skyAnalysis], ['BKN', 'Light snow', true]);
  assert.equal(withAllLevelSky(r('Clear'), true, 3, skyLabel).skyAnalysis, false);
});

test('KARB 2:15 PM: the hero says mostly cloudy, from the live report or our own row', () => {
  const fromLive = nowConditions(live(), db(), NOW, null, undefined, 85);
  assert.deepEqual([fromLive.source, fromLive.skyCode, fromLive.label, fromLive.skyAnalysis], ['nws', 'BKN', 'Mostly cloudy', true]);
  const fromDb = nowConditions(null, db(), NOW, null, undefined, 85);
  assert.deepEqual([fromDb.source, fromDb.skyCode, fromDb.label, fromDb.skyAnalysis], ['station', 'BKN', 'Mostly cloudy', true]);
  // Without the grid (or for a staffed report) nothing changes.
  const plain = nowConditions(live(), db(), NOW, null, undefined, null);
  assert.deepEqual([plain.skyCode, plain.label, plain.skyAnalysis], ['FEW', 'Mostly Clear', false]);
  const highDeckSeen = nowConditions(live({ sky_sensor_limited: false }), db(), NOW, null, undefined, 85);
  assert.deepEqual([highDeckSeen.skyCode, highDeckSeen.skyAnalysis], ['FEW', false]);
  // Our own row from the staffed-tower METAR (no AUTO) is raised too.
  const staffedRow = nowConditions(null, db({ metar_raw: 'KARB 191753Z 19011KT 10SM CLR M01/M08 A3001 RMK AO2', sky_code: 'CLR', condition: 'Clear' }),
    NOW, null, undefined, 85);
  assert.deepEqual([staffedRow.skyCode, staffedRow.label, staffedRow.skyAnalysis], ['BKN', 'Mostly cloudy', true]);
});

test('precipitation still comes from the report and radar', () => {
  const snow = nowConditions(live({ wx_code: '-SN', condition: 'Light Snow' }), db(), NOW, null, undefined, 85);
  assert.deepEqual([snow.skyCode, snow.label, snow.precip, snow.skyAnalysis], ['BKN', 'Light snow', 'snow', true]);
  // Radar adds snow the dry report lacks (newer echo); the sky stays the analysed one.
  const radar = { status: 'ok', valid_at: '2026-12-19T19:12:00Z', precip_flag: 3, precip_type: 'snow', rate_mm_h: 1.0 };
  const humid = live({ observed_at: '2026-12-19T18:20:00+00:00', humidity_pct: 90 });
  const added = nowConditions(humid, db({ metar_raw: null, observed_at: '2026-12-19T17:00:00+00:00' }), NOW, radar, undefined, 85);
  assert.equal(added.precip, 'snow');
  assert.equal(added.skyCode, 'BKN');
  assert.equal(added.skyAnalysis, true);
});

test('the modal note text', () => {
  assert.equal(SKY_ANALYSIS_NOTE, 'Sky: NWS analysis — station sensor sees only below 12,000 ft');
});

test('the observation parser keeps auto and grid sky cover, tolerating older backends', () => {
  const base = { station_id: 'KARB', observed_at: '2026-12-19T18:53:00+00:00', temp_f: 30, feels_like_f: 22, humidity_pct: 60,
    wind_mph: 10, wind_gust_mph: null, wind_direction_deg: 270, condition: 'Mostly Clear', sky_code: 'FEW', wx_code: null };
  const parsed = parseLatestObservation({ ...base, sky_sensor_limited: true, hourly_context: context });
  assert.equal(parsed.sky_sensor_limited, true);
  assert.equal(parsed.hourly_context[1].sky_cover_pct, 85);
  const older = parseLatestObservation({ ...base, hourly_context: [{ time: context[0].time, temp_f: 30, apparent_f: 22 }] });
  assert.equal(older.sky_sensor_limited, null);
  assert.equal(older.hourly_context[0].sky_cover_pct, null);
  const odd = parseLatestObservation({ ...base, sky_sensor_limited: 'yes', hourly_context: [{ time: context[0].time, temp_f: 30, apparent_f: 22, sky_cover_pct: 'x' }] });
  assert.deepEqual([odd.sky_sensor_limited, odd.hourly_context[0].sky_cover_pct], [null, null]);
});

test('skyNoteFor names the source that raised the sky', () => {
  assert.equal(skyNoteFor('era5'), ERA5_SKY_NOTE);
  assert.equal(skyNoteFor('nws_grid'), SKY_ANALYSIS_NOTE);
  assert.equal(skyNoteFor(null), null);
  assert.equal(skyNoteFor(undefined), null);
});
