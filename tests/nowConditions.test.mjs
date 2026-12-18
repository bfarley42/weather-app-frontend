import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  codesFromText, describeReport, labelFromCodes, nowConditions, precipFromCodes, preferLiveReport, stationReportTime,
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
  const d = nowConditions(null, db({ wx_code: null, condition: 'Overcast' }), NOW);
  assert.deepEqual([d.source, d.label, d.snowing], ['station', 'Overcast', false]);
});
