import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hourPrecipText, parseForecastPrecip, precipHeadline, precipMeta, precipTileLabel, rateStrength, stripLabel,
} from '../src/utils/forecastPrecip.ts';
import { hourLine, hourSummaries, ribbonGradient } from '../src/sky/scene.ts';

const raw = (over = {}) => ({
  date: '2026-12-17', rest_of_day: false, window_start: '', window_end: '', pop_pct: 80, type: 'snow', thunder: false,
  chance_label: 'Snow', amounts_shown: true, snow_in: 2.4, snow_low_in: 2, snow_high_in: 4, snow_source: 'text',
  rain_in: 0.24, rain_low_in: null, rain_high_in: null, rain_source: 'grid', show: true, tile: 'snow', ...over,
});
const day = (over = {}) => parseForecastPrecip({ days: { '2026-12-17': raw(over) } })['2026-12-17'];

test('parsing keeps known values and drops bad ones', () => {
  const days = parseForecastPrecip({ days: { '2026-12-17': raw(), 'bad-date': raw(), '2026-12-18': raw({ tile: 'hail', snow_in: 'x' }) } });
  assert.deepEqual(Object.keys(days), ['2026-12-17', '2026-12-18']);
  assert.equal(days['2026-12-18'].show, false, 'unknown tile kind is not shown');
  assert.equal(days['2026-12-18'].snow_in, null);
  assert.deepEqual(parseForecastPrecip(null), {});
});

test('tile headline: text range, grid value, rain, chance only', () => {
  assert.deepEqual(precipHeadline(day()), { main: '2–4"', unit: 'snow' });
  assert.deepEqual(precipHeadline(day({ snow_low_in: 0.5, snow_high_in: 1.5 })), { main: '0.5–1.5"', unit: 'snow' });
  assert.deepEqual(precipHeadline(day({ snow_low_in: 0, snow_high_in: 1 })), { main: 'Under 1"', unit: 'snow' });
  assert.deepEqual(precipHeadline(day({ snow_low_in: null, snow_high_in: null, snow_in: 1.2, snow_source: 'grid' })), { main: '1.2"', unit: 'snow' });
  assert.deepEqual(precipHeadline(day({ tile: 'rain', type: 'rain' })), { main: '0.24"', unit: 'rain' });
  assert.deepEqual(precipHeadline(day({ tile: 'rain', type: 'rain', rain_low_in: 0.1, rain_high_in: 0.25 })), { main: '0.10–0.25"', unit: 'rain' });
  assert.deepEqual(precipHeadline(day({ tile: 'rain', type: 'rain', thunder: true })), { main: '0.24"', unit: 'rain, with storms' });
  assert.deepEqual(precipHeadline(day({ tile: 'chance', chance_label: 'Snow likely', amounts_shown: false })), { main: 'Snow likely', unit: null });
  assert.equal(precipHeadline(day({ show: false, tile: null })), null, 'nothing meaningful: no tile');
});

test('tile label and small line', () => {
  assert.equal(precipMeta(day()), '80% chance · NWS forecast range');
  assert.equal(precipMeta(day({ snow_low_in: null, snow_high_in: null, snow_source: 'grid' })), '80% chance · NWS gridded forecast');
  assert.equal(precipMeta(day({ tile: 'chance', pop_pct: 70 })), '70% chance · Amounts are forecast about 3 days ahead');
  assert.equal(precipTileLabel(day()), 'Forecast precip');
  assert.equal(precipTileLabel(day({ rest_of_day: true })), 'Forecast precip · rest of today');
});

test('7-day strip: amounts only, short', () => {
  assert.deepEqual(stripLabel(day()), { text: '2–4"', snow: true });
  assert.deepEqual(stripLabel(day({ snow_low_in: 0, snow_high_in: 1 })), { text: '<1"', snow: true });
  assert.deepEqual(stripLabel(day({ snow_low_in: 0, snow_high_in: 0.5 })), { text: '<.5"', snow: true });
  assert.deepEqual(stripLabel(day({ snow_low_in: 1.5, snow_high_in: 2.5 })), { text: '1.5–2.5"', snow: true });
  assert.deepEqual(stripLabel(day({ snow_low_in: 10, snow_high_in: 20 })), { text: '10–20"', snow: true });
  assert.deepEqual(stripLabel(day({ tile: 'rain', type: 'rain' })), { text: '.24"', snow: false });
  assert.deepEqual(stripLabel(day({ tile: 'rain', type: 'rain', rain_low_in: 0.1, rain_high_in: 0.35 })), { text: '.1–.35"', snow: false });
  assert.deepEqual(stripLabel(day({ tile: 'rain', type: 'rain', rain_low_in: 1, rain_high_in: 2 })), { text: '1–2"', snow: false });
  assert.equal(stripLabel(day({ tile: 'chance' })), null, 'beyond the amount horizon: the strip keeps its % only');
  assert.equal(stripLabel(undefined), null);
});

test('hour line precipitation: amounts inside the horizon, else chance', () => {
  assert.equal(hourPrecipText(0.03, 0.3, 90, true), '0.3" snow');
  assert.equal(hourPrecipText(0.04, 0.0, 70, true), '0.04" precip');
  assert.equal(hourPrecipText(0.005, null, 20, true), null, 'trace and low chance: nothing');
  assert.equal(hourPrecipText(0.04, 0.3, 60, false), '60% chance', 'beyond the horizon');
  assert.equal(hourPrecipText(null, null, 40, null), '40% chance');
});

test('scrubber hour line and summaries carry forecast precipitation', () => {
  const rows = [
    { local_hour: 14, temp_f: 30, feels_like_f: 24, wind_mph: 8, precip_in: 0.04, snow_in: 0.4, pop_pct: 90, amounts_shown: true,
      condition: { label: 'Snow', sky_code: 'OVC', wx_code: 'SN' } },
    { local_hour: 15, temp_f: 30, feels_like_f: 24, wind_mph: 8, precip_in: 0.01, snow_in: 0.1, pop_pct: 60, amounts_shown: false,
      condition: { label: 'Light snow', sky_code: 'OVC', wx_code: '-SN' } },
  ];
  const [a, b] = hourSummaries(rows, 'forecast');
  assert.equal(a.snowIn, 0.4);
  assert.equal(hourLine(a, true), '2 PM · Snow · 0.4" snow · 30° · Chilly');
  assert.equal(hourLine(b, true), '3 PM · Light snow · 60% chance · 30° · Chilly');
  const observed = hourSummaries([{ ts_local: '2026-12-14 14:00', tmpf: 33, condition: { label: 'Light snow' } }], 'past');
  assert.equal(observed[0].precipIn, undefined, 'observed hours keep their own line');
});

test('ribbon: forecast precipitation deepens with rate in Conditions mode only', () => {
  assert.equal(rateStrength(null), 1);
  assert.equal(rateStrength(0.15), 1);
  assert.ok(Math.abs(rateStrength(0.015) - 0.415) < 1e-9);
  const hour = (h, label, precipIn) => ({ hour: h, kind: 'forecast', label, tempF: 30, feelsLikeF: 30, precipIn });
  const light = ribbonGradient([hour(10, 'Rain', 0.01), hour(11, 'Rain', 0.01)], 420, 1020, 'conditions');
  const heavy = ribbonGradient([hour(10, 'Rain', 0.2), hour(11, 'Rain', 0.2)], 420, 1020, 'conditions');
  assert.notEqual(light, heavy);
  assert.match(heavy, /#3b82f6|rgba\(59, ?130, ?246, ?1\)/);
  const cloudy = ribbonGradient([hour(10, 'Cloudy', 0.2), hour(11, 'Cloudy', 0.2)], 420, 1020, 'conditions');
  const cloudyDry = ribbonGradient([hour(10, 'Cloudy', null), hour(11, 'Cloudy', null)], 420, 1020, 'conditions');
  assert.equal(cloudy, cloudyDry, 'only precipitation hours vary');
  assert.equal(ribbonGradient([hour(10, 'Rain', 0.01), hour(11, 'Rain', 0.01)], 420, 1020, 'feels'),
    ribbonGradient([hour(10, 'Rain', 0.2), hour(11, 'Rain', 0.2)], 420, 1020, 'feels'));
});
