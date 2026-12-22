import test from 'node:test';
import assert from 'node:assert/strict';
import { historicalTileDetails, precipitationDisplay, stationNotice } from '../src/utils/historicalTileDetails.ts';

const karb = {
  precip_unverified: true, not_reporting: 'no_sensor_data',
  high_f: null, low_f: null, avg_wind_mph: null, precip_in: 0,
  coverage: { expected_hours: 24, precip_hours_with_evidence: 0, calendar_day_hours: 24, temperature_observation_count: 0,
    precipitation_observation_count: 24, wind_observation_count: 0 },
  sources: { prcp_in: 'daily_obs' }, published_observation: { precipitation_state: 'zero' },
  evidence: { precipitation: { kind: 'published', partial: false, accumulation_period_verified: false } },
};

test('KARB June 20 and July 4: placeholder rows do not prove dry weather', () => {
  assert.deepEqual(historicalTileDetails(karb), { noTemperature: true, precipText: '--', precipNote: '', windNote: '0 of 24 hours' });
});
test('KARB June 21: a single wind reading is not a full day', () => {
  assert.deepEqual(historicalTileDetails({ ...karb, not_reporting: null, precip_unverified: true, avg_wind_mph: 3.45234,
    coverage: { ...karb.coverage, precip_hours_with_evidence: 1, wind_observation_count: 1 } }),
  { noTemperature: true, precipText: '0.00"', precipNote: 'unverified · 1 of 24 h', windNote: 'from 1 of 24 hours' });
});
test('KARB June 15: preserve published zero and do not annotate full wind coverage', () => {
  const normal = { ...karb, not_reporting: null, precip_unverified: false, high_f: 72, low_f: 45, avg_wind_mph: 7.36,
    coverage: { ...karb.coverage, precip_hours_with_evidence: 24, temperature_observation_count: 24, wind_observation_count: 24 } };
  assert.deepEqual(historicalTileDetails(normal), { noTemperature: false, precipText: '0.00"', precipNote: '', windNote: '' });
});
test('legacy counts cannot verify rain and wind still uses the DST day length', () => {
  const day = { ...karb, not_reporting: null, precip_unverified: undefined, high_f: 72,
    avg_wind_mph: 4, coverage: { calendar_day_hours: 25, wind_observation_count: 23, precipitation_observation_count: 25 } };
  assert.equal(historicalTileDetails(day).windNote, 'from 23 of 25 hours');
  assert.equal(historicalTileDetails({ ...day, coverage: {} }).windNote, '');
  assert.equal(historicalTileDetails(day).precipText, '--');
  const sparse = { ...day, precip_unverified: true, precip_in: 0.42,
    coverage: { ...day.coverage, expected_hours: 23, precip_hours_with_evidence: 2 } };
  assert.equal(historicalTileDetails(sparse).precipText, '0.42"');
  assert.equal(historicalTileDetails(sparse).precipNote, 'unverified · 2 of 23 h');
});

test('station messages follow the API status, never the maintenance hour count alone', () => {
  const flagged = { ...karb, coverage: { ...karb.coverage, maintenance_flag_hours: 1 } };
  assert.equal(stationNotice({ ...flagged, not_reporting: 'maintenance' }, true), 'Station not reporting (maintenance)');
  assert.equal(stationNotice({ ...karb, not_reporting: 'no_sensor_data' }, true), 'No sensor data recorded for this day');
  assert.equal(stationNotice({ ...flagged, not_reporting: null }, false), null);
  assert.equal(stationNotice({ ...flagged, not_reporting: null }, true), 'No temperature observations recorded for this day');
  assert.equal(stationNotice({ ...karb, not_reporting: undefined }, true), 'No observations recorded for this day');
});

test('verified published totals survive zero hourly evidence (KARB 2024-06-21)', () => {
  const day = { ...karb, not_reporting: null, precip_unverified: false };
  assert.equal(historicalTileDetails(day).precipText, '0.00"');
  assert.deepEqual(precipitationDisplay({ ...day, precip_in: 0.42 }), { text: '0.42"', note: '' });
  assert.equal(precipitationDisplay({ ...day, precip_unverified: true }).text, '--');
});

test('evidence distinguishes unsupported zeros, unverified amounts and verified published zeros', () => {
  const display = (hours, flag, rain = 0) => precipitationDisplay({
    ...karb, precip_in: rain, precip_unverified: flag,
    coverage: { ...karb.coverage, expected_hours: 24, precip_hours_with_evidence: hours },
  });
  assert.deepEqual(display(0, true), { text: '--', note: '' });
  assert.deepEqual(display(1, false), { text: '0.00"', note: '' });
  assert.deepEqual(display(24, false), { text: '0.00"', note: '' });
  assert.deepEqual(display(1, true), { text: '0.00"', note: 'unverified · 1 of 24 h' });
  assert.deepEqual(display(3, true, 0.42), { text: '0.42"', note: 'unverified · 3 of 24 h' });
  assert.deepEqual(display(2, true, 0.0001), { text: 'Trace', note: 'unverified · 2 of 24 h' });
  assert.deepEqual(display(0, true, 0.42), { text: '--', note: '' });
  assert.deepEqual(display(0, null, null), { text: '--', note: '' });
  assert.deepEqual(display(undefined, false), { text: '--', note: '' });
});
