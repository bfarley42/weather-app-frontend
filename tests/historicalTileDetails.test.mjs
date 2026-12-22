import test from 'node:test';
import assert from 'node:assert/strict';
import { historicalTileDetails } from '../src/utils/historicalTileDetails.ts';

const karb = {
  high_f: null, low_f: null, avg_wind_mph: null, precip_in: 0,
  coverage: { calendar_day_hours: 24, temperature_observation_count: 0,
    precipitation_observation_count: 24, wind_observation_count: 0 },
  sources: { prcp_in: 'daily_obs' }, published_observation: { precipitation_state: 'zero' },
  evidence: { precipitation: { kind: 'published', partial: false, accumulation_period_verified: false } },
};

test('KARB June 20 and July 4: placeholder rows do not prove dry weather', () => {
  assert.deepEqual(historicalTileDetails(karb), { noTemperature: true, precipText: '--', windNote: '0 of 24 hours' });
});
test('KARB June 21: a single wind reading is not a full day', () => {
  assert.deepEqual(historicalTileDetails({ ...karb, avg_wind_mph: 3.45234,
    coverage: { ...karb.coverage, wind_observation_count: 1 } }),
  { noTemperature: true, precipText: '--', windNote: 'from 1 of 24 hours' });
});
test('KARB June 15: preserve published zero and do not annotate full wind coverage', () => {
  const normal = { ...karb, high_f: 72, low_f: 45, avg_wind_mph: 7.36,
    coverage: { ...karb.coverage, temperature_observation_count: 24, wind_observation_count: 24 } };
  assert.deepEqual(historicalTileDetails(normal), { noTemperature: false, precipText: '0.00"', windNote: '' });
});
test('honor missing, partial, trace and confirmed amounts and DST day length', () => {
  const day = { ...karb, sources: { prcp_in: 'hourly_obs' }, evidence: undefined,
    avg_wind_mph: 4, high_f: 72, coverage: { calendar_day_hours: 25, wind_observation_count: 23 } };
  const check = patch => historicalTileDetails({ ...day, ...patch });
  assert.equal(check({}).windNote, 'from 23 of 25 hours');
  assert.equal(check({coverage:{}}).windNote, '');
  assert.equal(check({}).precipText, '--');
  assert.equal(check({precip_in:null}).precipText, '--');
  assert.equal(check({precip_in:0.0001}).precipText, 'Trace');
  assert.equal(check({precip_in:0.42}).precipText, '0.42"');
  assert.equal(check({precip_in:0.42,evidence:{precipitation:{partial:true}}}).precipText, '--');
  assert.equal(check({precip_in:0.42,coverage:{calendar_day_hours:25,precipitation_observation_count:2}}).precipText, '--');
});
