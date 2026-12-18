import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRadar, describeReport, intensitySign, nowConditions, parseRadarNow, radarCodes, radarKind, withIntensity, withoutPrecip,
} from '../src/utils/nowConditions.ts';

const NOW = Date.parse('2026-12-18T16:40:00Z');
const min = m => NOW - m * 60000;
const iso = ms => new Date(ms).toISOString();
const clock = ms => new Date(ms).toISOString().slice(11, 16) + 'Z';
const radar = (over = {}) => ({ status: 'ok', valid_at: iso(min(3)), precip_flag: 3, precip_type: 'snow', rate_mm_h: 0.6, ...over });
const dryRadar = (over = {}) => radar({ precip_flag: 0, precip_type: 'none', rate_mm_h: 0, ...over });
const report = (over = {}) => ({ observed_at: iso(min(25)), sky_code: 'OVC', wx_code: null, condition: 'Cloudy',
  temp_f: 30, dewpoint_f: 28, humidity_pct: 92, ...over });
const run = (rep, rad, ageMin) => {
  const r = report(rep);
  return applyRadar(describeReport(r.sky_code, r.wx_code, r.condition), r, min(ageMin), rad, NOW, clock);
};
const view = r => [r.label, r.wxCode, r.precip, r.snowing, r.radar.effect];

test('parse: status checked, odd fields dropped', () => {
  assert.deepEqual(parseRadarNow({ status: 'ok', valid_at: 'x', precip_flag: 3, precip_type: 'snow', rate_mm_h: 0.6 }),
    { status: 'ok', valid_at: 'x', precip_flag: 3, precip_type: 'snow', rate_mm_h: 0.6 });
  assert.equal(parseRadarNow({ status: 'ok', precip_type: 'sleet', rate_mm_h: 'a' }).precip_type, null);
  assert.throws(() => parseRadarNow({ status: 'weird' }));
  assert.throws(() => parseRadarNow(null));
});

test('intensity from the liquid rate; snow is heavier for the same rate', () => {
  assert.deepEqual([0.5, 2.4, 3, 8].map(r => intensitySign(r, false)), ['-', '-', '', '+']);
  assert.deepEqual([0.5, 1.2, 3].map(r => intensitySign(r, true)), ['-', '', '+']);
});

test('radar type checked against the surface temperature', () => {
  const r = over => radar(over);
  assert.equal(radarKind(r({ precip_type: 'snow' }), 30), 'snow');
  assert.equal(radarKind(r({ precip_type: 'snow' }), 39), 'rain');
  // cool stratiform rain (flag 10) is often wet snow near freezing (Dec 18: 8 of 8 such cases were snow at 32-36F)
  assert.deepEqual([33, 36, 40].map(t => radarKind(r({ precip_type: 'rain', precip_flag: 10 }), t)), ['snow', 'mixed', 'rain']);
  assert.deepEqual([29, 32, 35].map(t => radarKind(r({ precip_type: 'rain', precip_flag: 1 }), t)), ['snow', 'mixed', 'rain']);
  assert.equal(radarKind(r({ precip_type: 'rain' }), null), 'rain');
  assert.equal(radarKind(r({ precip_type: 'hail', precip_flag: 7 }), 60), 'hail');
  assert.equal(radarCodes(r({ precip_type: 'snow', rate_mm_h: 3 }), 25), '+SN');
  assert.equal(radarCodes(r({ precip_type: 'rain', precip_flag: 1, rate_mm_h: 0.4 }), 45), '-RA');
  assert.equal(radarCodes(r({ precip_type: 'unknown' }), 45), 'UP');
});

test('codes helpers', () => {
  assert.equal(withoutPrecip('-SN BR'), 'BR');
  assert.equal(withoutPrecip('-SN'), null);
  assert.equal(withoutPrecip('BLSN'), 'BLSN');
  assert.equal(withIntensity('-SN BR', '+'), '+SN BR');
  assert.equal(withIntensity('-RA -SN', ''), 'RA SN');
});

test('not used: unavailable, no coverage, out of date, or not newer than the report', () => {
  assert.deepEqual(view(run({}, null, 25)), ['Cloudy', null, null, false, 'not-used']);
  assert.equal(run({}, { ...dryRadar(), status: 'unavailable', valid_at: null }, 25).radar.text, 'Radar unavailable');
  assert.equal(run({}, radar({ status: 'no_coverage' }), 25).radar.text, 'No radar coverage here');
  assert.equal(run({}, radar({ valid_at: iso(min(7)) }), 25).radar.text, 'Radar data is out of date');
  assert.equal(run({}, radar({ status: 'stale' }), 25).radar.effect, 'not-used');
  const older = run({}, radar({ valid_at: iso(min(30)) }), 25);      // radar 30 min old: out of date too
  assert.equal(older.radar.effect, 'not-used');
  const notNewer = run({ observed_at: iso(min(2)) }, radar({ valid_at: iso(min(3)) }), 2);
  assert.deepEqual(view(notNewer), ['Cloudy', null, null, false, 'not-used']);
});

test('radar adds what the report has not seen yet', () => {
  const r = run({}, radar({ rate_mm_h: 0.6 }), 25);
  assert.deepEqual(view(r), ['Light snow', '-SN', 'snow', true, 'added']);
  assert.match(r.radar.text, /^Radar \d\d:\d\dZ: light snow \(0\.02 in\/h\)$/);
  const rain = run({ temp_f: 45, dewpoint_f: 43 }, radar({ precip_type: 'rain', precip_flag: 1, rate_mm_h: 3 }), 25);
  assert.deepEqual(view(rain), ['Rain', 'RA', 'rain', false, 'added']);
  const mist = run({ wx_code: 'BR' }, radar(), 25);
  assert.equal(mist.wxCode, '-SN BR');
});

test('virga: a very recent dry report in dry air vetoes the echo', () => {
  const r = run({ observed_at: iso(min(10)), temp_f: 34, dewpoint_f: 20 }, radar(), 10);
  assert.deepEqual(view(r), ['Cloudy', null, null, false, 'virga']);
  const moist = run({ observed_at: iso(min(10)), temp_f: 30, dewpoint_f: 28 }, radar(), 10);
  assert.equal(moist.radar.effect, 'added');
  const rhOnly = run({ observed_at: iso(min(10)), dewpoint_f: null, humidity_pct: 55 }, radar(), 10);
  assert.equal(rhOnly.radar.effect, 'virga');
});

test('no echo: a report of snow within the hour wins (shallow snow under the beam); an overdue one is cleared', () => {
  const kept = run({ observed_at: iso(min(20)), wx_code: '-SN BR' }, dryRadar(), 20);
  assert.deepEqual(view(kept), ['Light snow', '-SN BR', 'snow', true, 'surface-kept']);
  const kept45 = run({ observed_at: iso(min(45)), wx_code: '-SN BR' }, dryRadar(), 45);   // within the hour: still kept
  assert.equal(kept45.radar.effect, 'surface-kept');
  const cleared = run({ observed_at: iso(min(80)), wx_code: '-SN BR' }, dryRadar(), 80);
  assert.deepEqual(view(cleared), ['Cloudy', 'BR', null, false, 'removed']);
  const fog = run({ observed_at: iso(min(80)), wx_code: '-SN FG' }, dryRadar(), 80);
  assert.equal(fog.label, 'Fog');
  assert.match(cleared.radar.text, /nothing falling/);
});

test('both: a recent report keeps its type, radar sets the intensity', () => {
  // KSMP 2026-12-18: -SN BR at 32.5F, MRMS cool stratiform rain 1.2 mm/h
  const r = run({ observed_at: iso(min(15)), wx_code: '-SN BR', temp_f: 32.5 }, radar({ precip_type: 'rain', precip_flag: 10, rate_mm_h: 1.2 }), 15);
  assert.deepEqual(view(r), ['Snow', 'SN BR', 'snow', true, 'intensity']);
  const same = run({ observed_at: iso(min(15)), wx_code: '-SN' }, radar({ rate_mm_h: 0.4 }), 15);
  assert.deepEqual(view(same), ['Light snow', '-SN', 'snow', true, 'confirmed']);
});

test('both, but the report is over an hour old: radar decides the type too', () => {
  const r = run({ observed_at: iso(min(90)), wx_code: '-SN BR', temp_f: 40, dewpoint_f: 38 },
    radar({ precip_type: 'rain', precip_flag: 1, rate_mm_h: 0.8 }), 90);
  assert.deepEqual(view(r), ['Light rain', '-RA BR', 'rain', false, 'intensity']);
});

test('nowConditions: the chosen report plus radar, one result', () => {
  const live = { observed_at: iso(min(20)), sky_code: 'OVC', wx_code: null, condition: 'Cloudy', temp_f: 30, dewpoint_f: 28 };
  const db = { observed_at: iso(min(100)), metar_raw: null, sky_code: 'OVC', wx_code: null, condition: 'Overcast' };
  const n = nowConditions(live, db, NOW, radar({ rate_mm_h: 1.5 }), clock);
  assert.deepEqual([n.source, n.label, n.wxCode, n.snowing, n.radar.effect], ['nws', 'Snow', 'SN', true, 'added']);
  const without = nowConditions(live, db, NOW);
  assert.deepEqual([without.label, without.snowing, without.radar.effect], ['Cloudy', false, 'not-used']);
});

test('our own report (read from its METAR) combined with radar', () => {
  // Row codes say snow (hour-combined); its 80-min-old METAR says light snow too; radar now sees nothing -> cleared.
  const db = { observed_at: '2026-12-18T11:00:00', sky_code: 'FEW', wx_code: '-SN', condition: 'Light Snow',
    metar_raw: 'KARB 181520Z AUTO 30008KT 3SM -SN BR OVC020 M00/M04 A3008', temp_f: 32, dewpoint_f: 28 };
  const n = nowConditions(null, db, NOW, dryRadar(), clock);
  assert.deepEqual([n.source, n.label, n.wxCode, n.snowing, n.radar.effect], ['station', 'Cloudy', 'BR', false, 'removed']);
  // Same report 20 min old: the report wins over "no echo".
  const recent = { ...db, metar_raw: 'KARB 181620Z AUTO 30008KT 3SM -SN BR OVC020 M00/M04 A3008' };
  const k = nowConditions(null, recent, NOW, dryRadar(), clock);
  assert.deepEqual([k.label, k.snowing, k.radar.effect], ['Light snow', true, 'surface-kept']);
});
