import test from 'node:test';
import assert from 'node:assert/strict';
import { hourlyNotice, currentGust, weekPrecip } from '../src/utils/hourlyNotice.ts';
import { heroWind } from '../src/utils/forecast.ts';
import { metarObservedAt } from '../src/utils/metarTime.ts';

const now = Date.parse('2026-12-21T22:07Z');
const sky = { window_local: '08:00-18:00', window_end_hour: 16, sky_hours: 1 };
const db = { wind_mph: 7, wind_direction_deg: 75, hours_ago: 8.1 };
const live = { wind_mph: 11, wind_direction_deg: 120, wind_gust_mph: null, wind_observed_at: null };

test('KIAH separates stored and current report times in Houston', () => {
  const text = hourlyNotice(now, metarObservedAt('KIAH 211453Z 08006KT', now), 8.1,
    '2026-12-21T21:20Z', 'America/Chicago', sky);
  assert.match(text, /8:53 AM.*7h ago.*3:20 PM.*may be incomplete.*1 of 8/);
});

test('no fabricated counts or times and no warning for complete elapsed hours', () => {
  for (const value of [null, {}, { ...sky, sky_hours: null }, { ...sky, sky_hours: 8 },
    { ...sky, window_end_hour: 8 }, { ...sky, window_local: undefined }]) {
    assert.equal(hourlyNotice(now, now - 7200000, 3, undefined, 'UTC', value), '');
  }
  assert.match(hourlyNotice(now, now, 0, undefined, 'UTC', { ...sky, sky_hours: 0 }), /0 of 8/);
  assert.equal(hourlyNotice(now, null, 4, undefined, 'UTC', null),
    "Hourly observations delayed. Today's totals and averages may be incomplete.");
});

test('live wind never borrows a stored gust, including calm and missing speed', () => {
  const wind = heroWind(live, db);
  assert.equal(wind.mph, 11);
  assert.equal(wind.directionDeg, 120);
  assert.equal(currentGust(live, wind.mph, 22), null);
  assert.equal(currentGust({ ...live, wind_mph: 0 }, 0, 22), null);
  assert.equal(currentGust({ ...live, wind_gust_mph: 19 }, 11, 22), 19);
  const missing = { ...live, wind_mph: null };
  assert.equal(currentGust(missing, heroWind(missing, db).mph, 22), null);
  assert.equal(currentGust(missing, heroWind(missing, { ...db, hours_ago: 1 }).mph, 22), 22);
});

test('missing rain differs from reported zero', () => {
  const days = Array.from({ length: 7 }, () => ({ precip_in: 0 }));
  assert.equal(weekPrecip(days), 0);
  assert.equal(weekPrecip(days.slice(1)), null);
  days[1].precip_in = null;
  assert.equal(weekPrecip(days), null);
});
