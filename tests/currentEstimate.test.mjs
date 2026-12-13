import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpolate, estimateNow, isUsableLiveObservation, FRESH_MINUTES } from '../src/utils/currentEstimate.ts';

const T = iso => Date.parse(iso);
const series = [
  { time: '2026-12-14T18:00:00+00:00', temp_f: 40, apparent_f: 34 },
  { time: '2026-12-14T19:00:00+00:00', temp_f: 42, apparent_f: 36 },
  { time: '2026-12-14T20:00:00+00:00', temp_f: 46, apparent_f: 41 },
  { time: '2026-12-14T21:00:00+00:00', temp_f: 45, apparent_f: null },
];
const obs = { observed_at: '2026-12-14T19:15:00+00:00', temp_f: 43, feels_like_f: 37 };

test('linear interpolation between hourly points', () => {
  assert.equal(interpolate(series, 'temp_f', T('2026-12-14T19:00:00Z')), 42);
  assert.equal(interpolate(series, 'temp_f', T('2026-12-14T19:30:00Z')), 44);
  assert.equal(interpolate(series, 'temp_f', T('2026-12-14T19:15:00Z')), 43);
  assert.equal(interpolate(series, 'temp_f', T('2026-12-14T20:45:00Z')), 45.25);
  assert.equal(interpolate(series, 'apparent_f', T('2026-12-14T19:15:00Z')), 37.25);
});

test('interpolation is null outside the series, across a missing value, or across a gap', () => {
  assert.equal(interpolate(series, 'temp_f', T('2026-12-14T17:59:00Z')), null);
  assert.equal(interpolate(series, 'temp_f', T('2026-12-14T21:01:00Z')), null);
  assert.equal(interpolate(series, 'apparent_f', T('2026-12-14T20:30:00Z')), null);
  const gappy = [series[0], series[2]];
  assert.equal(interpolate(gappy, 'temp_f', T('2026-12-14T19:00:00Z')), null);
  assert.equal(interpolate([], 'temp_f', T('2026-12-14T19:00:00Z')), null);
});

test('an observation 15 minutes old or less is shown as observed', () => {
  for (const minutes of [0, 10, FRESH_MINUTES]) {
    const e = estimateNow(obs, series, T('2026-12-14T19:15:00Z') + minutes * 60000);
    assert.equal(e.mode, 'observed');
    assert.equal(e.temp_f, 43);
    assert.equal(e.feels_like_f, 37);
  }
});

test('over 15 minutes: observed + (forecast(now) - forecast(observed time))', () => {
  // forecast at 19:15 = 43; at 19:31 = 42 + 4*31/60
  const e = estimateNow(obs, series, T('2026-12-14T19:31:00Z'));
  assert.equal(e.mode, 'estimated');
  assert.ok(Math.abs(e.ageMinutes - 16) < 1e-9);
  assert.ok(Math.abs(e.temp_f - (43 + (42 + 4 * 31 / 60 - 43))) < 1e-9);
  const later = estimateNow(obs, series, T('2026-12-14T20:15:00Z'));   // forecast 45.75
  assert.equal(later.temp_f, 43 + (45.75 - 43));
  assert.equal(later.observed_temp_f, 43);
});

test('feels-like is adjusted with apparent temperature only when NWS provides it', () => {
  // apparent at 19:15 = 37.25, at 19:45 = 39.75 -> +2.5
  const e = estimateNow(obs, series, T('2026-12-14T19:45:00Z'));
  assert.equal(e.feelsLikeAdjusted, true);
  assert.equal(e.feels_like_f, 37 + 2.5);
  // at 20:15 the apparent series has no value at 21:00: temperature is adjusted, feels-like is not
  const partial = estimateNow(obs, series, T('2026-12-14T20:15:00Z'));
  assert.equal(partial.mode, 'estimated');
  assert.equal(partial.feelsLikeAdjusted, false);
  assert.equal(partial.feels_like_f, 37);
  const noApparent = series.map(p => ({ ...p, apparent_f: null }));
  const plain = estimateNow(obs, noApparent, T('2026-12-14T19:45:00Z'));
  assert.equal(plain.mode, 'estimated');
  assert.equal(plain.feels_like_f, 37);
  assert.equal(plain.feelsLikeAdjusted, false);
  const noFeels = estimateNow({ ...obs, feels_like_f: null }, series, T('2026-12-14T19:45:00Z'));
  assert.equal(noFeels.feels_like_f, null);
});

test('without a usable hourly forecast only the observation is shown', () => {
  const e = estimateNow(obs, [], T('2026-12-14T20:15:00Z'));
  assert.equal(e.mode, 'observed');
  assert.equal(e.temp_f, 43);
  const pastEnd = estimateNow(obs, series, T('2026-12-14T22:30:00Z'));
  assert.equal(pastEnd.mode, 'observed');
});

test('live observation is used only while reasonably current', () => {
  const now = T('2026-12-14T21:00:00Z');
  assert.equal(isUsableLiveObservation('2026-12-14T19:00:00+00:00', now), true);
  assert.equal(isUsableLiveObservation('2026-12-14T18:59:00+00:00', now), false);
  assert.equal(isUsableLiveObservation('not a time', now), false);
});

test('hero footer: estimated shows update time and source observation; fresh shows "as of"', async () => {
  const { heroFooter } = await import('../src/utils/currentEstimate.ts');
  const { formatStationClock } = await import('../src/utils/metarTime.ts');
  const clock = instant => formatStationClock(instant, 'America/Detroit');
  const o = { observed_at: '2026-12-14T20:00:00+00:00', temp_f: 43, feels_like_f: 37 };
  const s = [{ time: '2026-12-14T20:00:00+00:00', temp_f: 43, apparent_f: 37 }, { time: '2026-12-14T21:00:00+00:00', temp_f: 45, apparent_f: 39 }];
  const now = T('2026-12-14T20:27:00Z');
  assert.equal(heroFooter(estimateNow(o, s, now), now, null, clock), 'Updated 3:27 PM · from 3:00 PM observation');
  const fresh = T('2026-12-14T20:10:00Z');
  assert.equal(heroFooter(estimateNow(o, s, fresh), fresh, null, clock), 'as of 3:00 PM');
  // No live observation: our row's real METAR time; nothing known -> null (caller falls back).
  assert.equal(heroFooter(null, now, T('2026-12-14T18:53:00Z'), clock), 'as of 1:53 PM');
  assert.equal(heroFooter(null, now, null, clock), null);
});

test('estimated hero numbers carry no "~" decoration (plain rounded values)', () => {
  const e = estimateNow(obs, series, T('2026-12-14T19:45:00Z'));
  assert.equal(`${Math.round(e.temp_f)}°`, '45°');
  assert.equal(`${Math.round(e.feels_like_f)}°`, '40°');
});
