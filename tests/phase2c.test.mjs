import test from 'node:test';
import assert from 'node:assert/strict';
import { historicalPrecipitation } from '../src/utils/historicalPrecipitation.ts';
import { temperatureLabels } from '../src/utils/locationResolution.ts';
test('KYIP mixed measurable rainfall and three Trace observations equals .03', () => {
 const rows=[.03,.0001,.0001,.0001].map((precip_in,i)=>({ts_local:`2026-10-11T0${i}:00:00`,precip_in}));
 assert.equal(historicalPrecipitation(rows).total,.03);
 assert.equal(historicalPrecipitation(rows).traces.filter(Boolean).length,3);
});
test('UTC identity keeps repeated DST hours consecutive', () => {
 const rows=[{ts_local:'2026-11-01T00:00:00',ts_utc:'2026-11-01T04:00:00Z',precip_in:0},
 {ts_local:'2026-11-01T01:00:00',ts_utc:'2026-11-01T05:00:00Z',precip_in:.1},
 {ts_local:'2026-11-01T01:00:00',ts_utc:'2026-11-01T06:00:00Z',precip_in:.2}];
 assert.deepEqual(historicalPrecipitation(rows).cumulative,[0,.1,.3]);
});
test('historical exact station uses hourly derivation labels too',()=> {
 assert.equal(temperatureLabels(true,{tmax_f:'hourly_obs',tmin_f:'hourly_obs'}).high,'HOURLY HIGH');
});
