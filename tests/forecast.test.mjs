import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseForecast, forecastIconCodes, dailyForecastDays, forecastHourLabel, forecastDayLabel } from '../src/utils/forecast.ts';

const period = (number, start, isDay, temperature, pop = null, short = 'Sunny', name = null) => ({
  number, name, start_time: start, end_time: start, is_daytime: isDay, temperature, temperature_unit: 'F',
  precip_probability: pop, wind_speed: '5 mph', wind_direction: 'SW', short_forecast: short, detailed_forecast: null,
});
const body = (periods, kind = 'daily') => ({ station_id: 'KDTW', kind, timezone: 'America/Detroit', office: 'DTX', updated_at: null, fetched_at: '2026-12-13T20:00:00+00:00', stale: false, periods });

test('parseForecast accepts the backend shape and rejects malformed data', () => {
  const ok = parseForecast(body([period(1, '2026-12-13T13:00:00-05:00', true, 35, 20)]), 'daily');
  assert.equal(ok.periods[0].temperature, 35);
  assert.equal(ok.office, 'DTX');
  assert.throws(() => parseForecast(body([]), 'hourly'), /Invalid forecast/);
  assert.throws(() => parseForecast({ periods: 'x' }, 'daily'));
  assert.throws(() => parseForecast(body([{ ...period(1, '2026-12-13T13:00:00', true, 35) }]), 'daily'), /time/);
  assert.throws(() => parseForecast(body([period(1, '2026-12-13T13:00:00-05:00', true, '35')]), 'daily'), /temperature/);
  assert.throws(() => parseForecast(body([period(1, '2026-12-13T13:00:00-05:00', true, 35, 140)]), 'daily'), /precip/);
});

test('days pair the daytime high with the night that starts that date', () => {
  const days = dailyForecastDays([
    period(1, '2026-12-13T13:00:00-05:00', true, 35, 10, 'Mostly Sunny', 'This Afternoon'),
    period(2, '2026-12-13T18:00:00-05:00', false, 22, 40, 'Chance Snow Showers', 'Tonight'),
    period(3, '2026-12-14T06:00:00-05:00', true, 30, null, 'Cloudy', 'Monday'),
    period(4, '2026-12-14T18:00:00-05:00', false, 18, null, 'Mostly Clear', 'Monday Night'),
  ]);
  assert.deepEqual(days.map(d => [d.date, d.label, d.high, d.low, d.precip]), [
    ['2026-12-13', 'Today', 35, 22, 40],
    ['2026-12-14', 'Mon', 30, 18, null],
  ]);
  assert.equal(days[0].iconPeriod.is_daytime, true);
});

test('a forecast that starts at night has no high for the first day', () => {
  const days = dailyForecastDays([
    period(1, '2026-12-13T18:00:00-05:00', false, 22, 30, 'Light Snow', 'Tonight'),
    period(2, '2026-12-14T06:00:00-05:00', true, 30, 0, 'Sunny', 'Monday'),
  ]);
  assert.deepEqual(days.map(d => [d.label, d.high, d.low]), [['Tonight', null, 22], ['Mon', 30, null]]);
  assert.equal(days[0].iconPeriod.is_daytime, false);
});

test('at most seven days are shown', () => {
  const periods = [];
  for (let d = 0; d < 9; d++) {
    const date = `2026-12-${String(13 + d).padStart(2, '0')}`;
    periods.push(period(d * 2 + 1, `${date}T06:00:00-05:00`, true, 30), period(d * 2 + 2, `${date}T18:00:00-05:00`, false, 20));
  }
  assert.equal(dailyForecastDays(periods).length, 7);
});

test('short forecasts map to icon codes, precipitation first', () => {
  assert.deepEqual(forecastIconCodes('Chance Rain Showers then Mostly Sunny'), { sky: null, wx: 'RA' });
  assert.deepEqual(forecastIconCodes('Slight Chance Thunderstorms'), { sky: null, wx: 'TS' });
  assert.deepEqual(forecastIconCodes('Freezing Rain'), { sky: null, wx: 'FZRA' });
  assert.deepEqual(forecastIconCodes('Snow Showers Likely'), { sky: null, wx: 'SN' });
  assert.deepEqual(forecastIconCodes('Patchy Fog'), { sky: null, wx: 'FG' });
  assert.deepEqual(forecastIconCodes('Mostly Cloudy'), { sky: 'BKN', wx: null });
  assert.deepEqual(forecastIconCodes('Partly Sunny'), { sky: 'SCT', wx: null });
  assert.deepEqual(forecastIconCodes('Mostly Clear'), { sky: 'FEW', wx: null });
  assert.deepEqual(forecastIconCodes('Cloudy'), { sky: 'OVC', wx: null });
  assert.deepEqual(forecastIconCodes('Sunny'), { sky: 'CLR', wx: null });
  assert.deepEqual(forecastIconCodes(null), { sky: null, wx: null });
});

test('hour and day labels use the forecast location clock, not the browser', () => {
  assert.equal(forecastHourLabel('2026-12-13T00:00:00-10:00'), '12 AM');
  assert.equal(forecastHourLabel('2026-12-13T12:00:00-05:00'), '12 PM');
  assert.equal(forecastHourLabel('2026-12-13T15:00:00-05:00'), '3 PM');
  assert.equal(forecastDayLabel('2026-12-13T23:00:00-09:00'), 'Sun 12/13');
  // Both fall-back 1 AM hours keep distinct start times (keys) with different offsets.
  assert.equal(forecastHourLabel('2026-11-01T01:00:00-04:00'), forecastHourLabel('2026-11-01T01:00:00-05:00'));
});

test('latest observation and forecast-day responses are validated', async () => {
  const { parseLatestObservation, parseForecastDay } = await import('../src/utils/forecast.ts');
  const obs = parseLatestObservation({ station_id: 'KDTW', observed_at: '2026-12-13T19:20:00+00:00', temp_f: 50, feels_like_f: 50, wind_mph: 9,
    condition: 'Clear', sky_code: 'CLR', wx_code: null, hourly_context: [{ time: '2026-12-13T19:00:00+00:00', temp_f: 49.5, apparent_f: null }] });
  assert.equal(obs.hourly_context[0].temp_f, 49.5);
  assert.throws(() => parseLatestObservation({ station_id: 'KDTW', observed_at: '2026-12-13T19:20:00+00:00', temp_f: null }));
  assert.throws(() => parseLatestObservation({ station_id: 'KDTW', observed_at: 'yesterday', temp_f: 50 }));
  const day = { station_id: 'KDTW', date: '2026-12-14', timezone: 'America/Detroit', issued_at: '2026-12-13T18:24:01+00:00', high_f: 40, low_f: 29,
    range_low_f: 29, range_high_f: 40, feels_like_low_f: 20, feels_like_high_f: 33, condition: 'Rain And Snow', condition_is_daytime: true,
    max_wind_mph: 15, max_wind_direction: 'SW', max_gust_mph: 25, precip_probability_max: 97, precip_in: 0.41, snow_in: 1.2,
    cloud_cover_avg_pct: 95, hours_in_day: 24, hours_covered: 24 };
  assert.equal(parseForecastDay(day, '2026-12-14').precip_in, 0.41);
  const moist = parseForecastDay({ ...day, humidity_avg_pct: 81, dewpoint_avg_f: 27 }, '2026-12-14');
  assert.deepEqual([moist.humidity_avg_pct, moist.dewpoint_avg_f], [81, 27]);
  const older = parseForecastDay(day, '2026-12-14');
  assert.deepEqual([older.humidity_avg_pct, older.dewpoint_avg_f], [null, null], 'older backend: fields absent');
  const far = parseForecastDay({ ...day, amounts_shown: false }, '2026-12-14');
  assert.deepEqual([far.precip_in, far.snow_in, far.precip_probability_max], [null, null, 97], 'beyond the amount horizon: chance only');
  assert.throws(() => parseForecastDay(day, '2026-12-15'));
  assert.throws(() => parseForecastDay({ ...day, high_f: '40' }, '2026-12-14'));
});

test('only a 404 with a reason means "no NWS forecast"; a missing endpoint is an outage', async () => {
  const { isNwsNotFound } = await import('../src/utils/forecast.ts');
  assert.equal(isNwsNotFound(404, { detail: "No NWS forecast for this station's location" }), true);
  assert.equal(isNwsNotFound(404, { detail: 'No forecast for that date' }), true);
  assert.equal(isNwsNotFound(404, { detail: 'Not Found' }), false, 'FastAPI: no such route');
  assert.equal(isNwsNotFound(404, null), false);
  assert.equal(isNwsNotFound(503, { detail: 'Forecast temporarily unavailable' }), false);
});

test('latest observation: wind_observed_at is optional and validated', async () => {
  const { parseLatestObservation } = await import('../src/utils/forecast.ts');
  const base = { station_id: 'KARB', observed_at: '2026-12-16T17:53:00+00:00', temp_f: 30, wind_mph: 10 };
  assert.equal(parseLatestObservation(base).wind_observed_at, null, 'older backend');
  assert.equal(parseLatestObservation({ ...base, wind_observed_at: '2026-12-16T17:50:00+00:00' }).wind_observed_at, '2026-12-16T17:50:00+00:00');
  assert.equal(parseLatestObservation({ ...base, wind_observed_at: 'yesterday' }).wind_observed_at, null);
});

test('hero wind: live report, then a recent database row, never a stale one', async () => {
  const { heroWind } = await import('../src/utils/forecast.ts');
  const db = { wind_mph: 6, wind_direction_deg: 250, observed_at: '2026-12-16T17:00:00', hours_ago: 1.3 };
  const live = { wind_mph: 10, wind_direction_deg: 240, wind_observed_at: null };
  assert.deepEqual(heroWind(live, db), { mph: 10, directionDeg: 240, observedAt: null });
  // KARB 17:53Z had no wind group: the backend fills it from 17:50Z and says so.
  assert.equal(heroWind({ ...live, wind_observed_at: '2026-12-16T17:50:00+00:00' }, db).observedAt, '2026-12-16T17:50:00+00:00');
  // Live report without wind (older backend, or nothing recent): the database row if <= 2 h old.
  const noWind = { wind_mph: null, wind_direction_deg: null, wind_observed_at: null };
  assert.deepEqual(heroWind(noWind, db), { mph: 6, directionDeg: 250, observedAt: '2026-12-16T17:00:00' });
  assert.deepEqual(heroWind(noWind, { ...db, hours_ago: 3 }), { mph: null, directionDeg: null, observedAt: null });
  assert.deepEqual(heroWind(noWind, { ...db, wind_mph: null }), { mph: null, directionDeg: null, observedAt: null });
  // No live report: the database row as before, whatever its age.
  assert.equal(heroWind(null, { ...db, hours_ago: 5 }).mph, 6);
});