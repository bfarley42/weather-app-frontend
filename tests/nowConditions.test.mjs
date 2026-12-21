import { test } from 'node:test';
import { conditionWeather, observationWeather } from '../src/sky/scene.ts';
import assert from 'node:assert/strict';
import {
  codesFromText, describeReport, labelFromCodes, metarCodes, nowConditions, precipFromCodes, preferLiveReport, skyLabel,
  stationLocalIso, stationReport, stationReportTime,
} from '../src/utils/nowConditions.ts';

const NOW = Date.parse('2026-12-18T15:40:00Z');
const live = (over = {}) => ({ observed_at: '2026-12-18T15:30:00+00:00', sky_code: 'OVC', wx_code: null, condition: 'Cloudy', ...over });
// Our latest row: the 10 AM (15Z) hour bucket, whose last METAR was at 15:08Z.
const db = (over = {}) => ({
  observed_at: '2026-12-18T15:00:00+00:00', metar_raw: 'KARB 181508Z AUTO 36008KT 3SM -SN OVC012 M02/M04 A3001',
  sky_code: 'OVC', wx_code: '-SN', condition: 'Light Snow', ...over,
});

test('codes -> what is falling', () => {
  assert.equal(precipFromCodes('-SN BR').flags.snow, true);
  assert.equal(precipFromCodes('-SN BR').intensity, 'light');
  assert.equal(precipFromCodes('BR').any, false);
  assert.equal(precipFromCodes('BLSN').any, false);          // blowing snow is not falling
  assert.equal(precipFromCodes('VCSH').any, false);          // showers in the vicinity
  assert.equal(precipFromCodes(null).any, false);
  assert.equal(precipFromCodes('+RA -SN').intensity, 'heavy');
});

test('labels from codes', () => {
  assert.equal(labelFromCodes('-SN'), 'Light snow');
  assert.equal(labelFromCodes('-SN BR'), 'Light snow');
  assert.equal(labelFromCodes('SN'), 'Snow');
  assert.equal(labelFromCodes('+SN'), 'Heavy snow');
  assert.equal(labelFromCodes('-SHSN'), 'Light snow showers');
  assert.equal(labelFromCodes('-RASN'), 'Light rain and snow');
  assert.equal(labelFromCodes('-FZRA'), 'Light freezing rain');
  assert.equal(labelFromCodes('PL'), 'Sleet');
  assert.equal(labelFromCodes('-RA'), 'Light rain');
  assert.equal(labelFromCodes('-DZ'), 'Light drizzle');
  assert.equal(labelFromCodes('TSRA'), 'Thunderstorm');
  assert.equal(labelFromCodes('-SG'), 'Light snow grains');
  assert.equal(labelFromCodes('UP'), 'Precipitation');
  assert.equal(labelFromCodes('BR'), null);
});

test('text -> codes, only for precipitation falling at the station', () => {
  assert.equal(codesFromText('Light Snow'), '-SN');
  assert.equal(codesFromText('Light Snow and Fog/Mist'), '-SN');
  assert.equal(codesFromText('Heavy Rain'), '+RA');
  assert.equal(codesFromText('Rain and Snow'), 'RASN');
  assert.equal(codesFromText('Light Freezing Rain'), '-FZRA');
  assert.equal(codesFromText('Thunderstorm with Rain'), 'TSRA');
  assert.equal(codesFromText('Snow Showers'), 'SHSN');
  assert.equal(codesFromText('Cloudy'), null);
  assert.equal(codesFromText('Fog/Mist'), null);
  assert.equal(codesFromText('Showers in Vicinity'), null);
  assert.equal(codesFromText('Blowing Snow'), null);
  assert.equal(codesFromText(null), null);
});

test('a snow code beats a "Cloudy" text: label, codes and precipitation agree', () => {
  const r = describeReport('OVC', '-SN', 'Cloudy');
  assert.deepEqual([r.label, r.wxCode, r.precip, r.snowing], ['Light snow', '-SN', 'snow', true]);
});

test('text naming snow with no codes: codes are derived so the icon and sky agree', () => {
  const r = describeReport('OVC', null, 'Light Snow');
  assert.deepEqual([r.label, r.wxCode, r.precip, r.snowing], ['Light snow', '-SN', 'snow', true]);
});

test('nothing falling: the text stays the label, no precipitation anywhere', () => {
  const r = describeReport('BKN', 'BR', 'Mostly Cloudy');
  assert.deepEqual([r.label, r.wxCode, r.precip, r.snowing], ['Mostly Cloudy', 'BR', null, false]);
  const plain = describeReport('CLR', null, null);
  assert.deepEqual([plain.label, plain.precip, plain.snowing], [null, null, false]);
});

test('rain is precipitation but not snowing; mixed is both', () => {
  assert.deepEqual([describeReport('OVC', '-RA', 'Light Rain').precip, describeReport('OVC', '-RA', null).snowing], ['rain', false]);
  const mixed = describeReport('OVC', '-RASN', null);
  assert.deepEqual([mixed.precip, mixed.snowing], ['mixed', true]);
});

test('report time of our own row: the METAR time, else the hour bucket', () => {
  assert.equal(stationReportTime(db(), NOW), Date.parse('2026-12-18T15:08:00Z'));
  assert.equal(stationReportTime(db({ metar_raw: null }), NOW), Date.parse('2026-12-18T15:00:00Z'));
  assert.equal(stationReportTime(db({ metar_raw: null, observed_at: null }), NOW), null);
});

test('live wins when usable and not older than our own report', () => {
  assert.equal(preferLiveReport(live(), db(), NOW), true);
  assert.equal(preferLiveReport(live({ observed_at: '2026-12-18T15:08:00+00:00' }), db(), NOW), true);   // same report
  assert.equal(preferLiveReport(live({ observed_at: '2026-12-18T14:53:00+00:00' }), db(), NOW), false);  // ours is newer
  assert.equal(preferLiveReport(live({ observed_at: '2026-12-18T12:00:00+00:00' }), db({ metar_raw: null, observed_at: null }), NOW), false); // too old
  assert.equal(preferLiveReport(null, db(), NOW), false);
});

test('one now: every field comes from the same report', () => {
  const a = nowConditions(live(), db(), NOW);
  assert.deepEqual([a.source, a.observedAt, a.label, a.snowing], ['nws', Date.parse('2026-12-18T15:30:00Z'), 'Cloudy', false]);
  const b = nowConditions(live({ observed_at: '2026-12-18T14:53:00+00:00' }), db(), NOW);   // ours is newer
  assert.deepEqual([b.source, b.observedAt, b.label, b.wxCode, b.snowing],
    ['station', Date.parse('2026-12-18T15:08:00Z'), 'Light snow', '-SN', true]);
  const c = nowConditions(live({ wx_code: '-SN', condition: 'Cloudy' }), db({ wx_code: null, condition: 'Overcast' }), NOW);
  assert.deepEqual([c.source, c.label, c.precip, c.snowing], ['nws', 'Light snow', 'snow', true]);
  const d = nowConditions(null, db({ metar_raw: null, wx_code: null, condition: 'Overcast' }), NOW);
  assert.deepEqual([d.source, d.label, d.snowing], ['station', 'Overcast', false]);
});

test('METAR text -> weather and the most opaque layer', () => {
  assert.deepEqual(metarCodes('KARB 181615Z AUTO 30008KT 10SM FEW025 OVC060 M00/M04 A3008 RMK T10001040 MADISHF'),
    { wxCode: null, skyCode: 'OVC' });
  assert.deepEqual(metarCodes('KARB 181508Z AUTO 36008KT 3SM -SN BR BKN012 OVC020 M02/M04 A3001 RMK AO2'),
    { wxCode: '-SN BR', skyCode: 'OVC' });
  assert.deepEqual(metarCodes('KBUF 181554Z 24015G25KT 1/2SM +SN BLSN VV005 M06/M08 A2990'), { wxCode: '+SN BLSN', skyCode: 'OVC' });
  assert.deepEqual(metarCodes('KDEN 181553Z 18005KT 10SM CLR 02/M10 A3020 RMK AO2 SNE10'), { wxCode: null, skyCode: 'CLR' });
  assert.deepEqual(metarCodes('KXYZ 181553Z VCSH SCT040 10/05'), { wxCode: 'VCSH', skyCode: 'SCT' });
  assert.equal(metarCodes(null), null);
  assert.equal(metarCodes('garbage'), null);
});

test('our report as one observation: the METAR wins over the hour-combined row (KARB 2026-12-18 16:15Z)', () => {
  // The row's wx_code/sky_code/condition came from earlier in the hour; its latest METAR had no weather.
  const row = { observed_at: '2026-12-18T11:00:00', sky_code: 'FEW', wx_code: '-SN', condition: 'Light Snow',
    metar_raw: 'KARB 181615Z AUTO 30008KT 10SM FEW025 OVC060 M00/M04 A3008 RMK T10001040 MADISHF' };
  const r = stationReport(row, NOW);
  assert.deepEqual([r.label, r.wxCode, r.skyCode, r.precip, r.snowing, r.observedAt],
    ['Cloudy', null, 'OVC', null, false, Date.parse('2026-12-18T16:15:00Z')]);
  const n = nowConditions(null, row, NOW);
  assert.deepEqual([n.source, n.label, n.snowing], ['station', 'Cloudy', false]);
  // Without METAR text the row's own fields are all there is.
  const bare = stationReport({ ...row, metar_raw: null }, NOW);
  assert.deepEqual([bare.label, bare.snowing], ['Light snow', true]);
});

test('sky labels and station-local times', () => {
  assert.deepEqual(['CLR', 'FEW', 'SCT', 'BKN', 'OVC', 'VV', null].map(skyLabel),
    ['Clear', 'Mostly clear', 'Partly cloudy', 'Mostly cloudy', 'Cloudy', 'Cloudy', null]);
  assert.equal(stationLocalIso(Date.parse('2026-12-18T16:15:00Z'), 'America/Detroit'), '2026-12-18T11:15:00');
  assert.equal(stationLocalIso(Date.parse('2026-12-18T16:15:00Z'), 'America/Denver'), '2026-12-18T09:15:00');
});

test('KARB 2026-12-21 06:11 EST: freezing fog stays dry with or without radar and NWS text', () => {
  const at = Date.parse('2026-12-21T11:50:00Z');
  const report = {
    observed_at: '2026-12-21T11:11:00Z', sky_code: 'CLR', wx_code: 'FZFG',
    condition: 'Freezing Fog', sky_sensor_limited: true, temp_f: 26.1, dewpoint_f: 25, humidity_pct: 96,
  };
  const station = {
    observed_at: '2026-12-21T06:00:00', sky_code: 'CLR', wx_code: 'FZFG', condition: 'Fog',
    metar_raw: 'KARB 211111Z AUTO 23003KT 1/4SM FZFG CLR M03/M04 A2990 RMK AO2 T10331039',
  };
  const dry = { status: 'ok', valid_at: '2026-12-21T11:46:00Z', precip_flag: 0,
    precip_type: 'none', rate_mm_h: 0, rate_in_h: 0 };
  for (const obs of [report, null]) {
    for (const radar of [dry, null]) {
      const result = nowConditions(obs, station, at, radar, undefined, 11);
      assert.equal(result.source, obs ? 'nws' : 'station');
      assert.equal(result.wxCode, 'FZFG');
      assert.match(result.label, /^freezing fog$/i);
      assert.equal(result.precip, null);
      assert.equal(result.snowing, false);
      for (const sky of [observationWeather(result.skyCode, result.wxCode, 3, 26), conditionWeather(result.label)]) {
        assert.equal(sky.fog, 1);
        assert.equal(sky.rain, 0);
        assert.equal(sky.snow, 0);
      }
    }
  }
});

test('freezing must qualify rain or drizzle to imply freezing precipitation', () => {
  for (const text of ['Freezing', 'Freezing Fog', 'Patchy freezing fog', 'Below freezing']) {
    assert.equal(codesFromText(text), null);
    assert.equal(conditionWeather(text).rain, 0);
  }
  assert.equal(codesFromText('Freezing fog with light rain'), '-RA');
  assert.equal(codesFromText('Light freezing drizzle and fog'), '-FZDZ');
  assert.equal(codesFromText('Heavy freezing rain'), '+FZRA');
  assert.equal(labelFromCodes('-FZDZ'), 'Light freezing drizzle');
  assert.equal(labelFromCodes('+FZRA'), 'Heavy freezing rain');
});

test('fog does not suppress separately reported precipitation', () => {
  for (const [codes, label] of [['FZFG -RA', 'Light rain'], ['-FZDZ FZFG', 'Light freezing drizzle'],
    ['FZFG FZRA', 'Freezing rain'], ['-SN FZFG', 'Light snow'], ['FZFG FZRA SN', 'Rain and snow']]) {
    const report = describeReport('CLR', codes, 'Freezing Fog');
    assert.equal(report.wxCode, codes);
    assert.equal(report.label, label);
    assert.ok(report.precip);
    const sky = observationWeather('CLR', codes, 3, 26);
    assert.ok(sky.rain || sky.snow);
  }
});
