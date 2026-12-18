import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateAmount, estimateSource, parseSnowSoFar, showSoFar, soFarBars, soFarLabel, todayTileState, yesterdayEstimate,
} from '../src/utils/snowSoFar.ts';

const hour = (i, snow, cum, source = 'asos') => ({
  start: new Date(Date.UTC(2026, 11, 17, 5 + i)).toISOString(), snow_in: snow, cum_in: cum, source,
  precip_in: 0, temp_f: 30, snow_coded: snow > 0,
});
const est = (over = {}) => ({
  station_id: 'KARB', date: '2026-12-17', timezone: 'America/Detroit', as_of: '2026-12-18T00:41:00Z',
  day_complete: false, total_in: 0.59, nohrsc_in: 0.41, asos_in: 0.18, snowing_now: true, show: true, measured_final: false,
  hours: [hour(0, 0, 0), hour(1, 0.41, 0.41, 'nohrsc'), hour(2, 0.18, 0.59)],
  blocks: [{ end: '2026-12-17T18:00:00Z', status: 'ok', inches: 0.41, used: true }], note: 'Estimated…', ...over,
});
const stored = (over = {}) => ({
  date: '2026-12-16', snowfall_in: 2.1, trace: false, low_in: null, high_in: null, snow_depth_in: 1, depth_source: 'station',
  source: 'station', method: 'native', confidence: 'high', nohrsc_in: 2.0, nohrsc_complete: true,
  observers_considered: 0, observers: [], computed_at: null, ...over,
});

test('parse: needs a total and hours; blocks default to empty', () => {
  assert.equal(parseSnowSoFar({ ...est(), blocks: undefined }).blocks.length, 0);
  assert.throws(() => parseSnowSoFar({ hours: [] }));
  assert.throws(() => parseSnowSoFar(null));
});

test('label: "≈X″ so far today · estimated", trace while snowing', () => {
  assert.equal(soFarLabel(est()), '≈0.6″ so far today · estimated');
  assert.equal(soFarLabel(est({ total_in: 0.01 })), 'Trace so far today · estimated');
  assert.equal(estimateAmount(1.26), '≈1.3″');
  assert.equal(estimateAmount(0.02), 'Trace');
});

test('today: shown only when snow is reported or falling, and only while the day runs', () => {
  assert.equal(showSoFar(est()), true);
  assert.equal(showSoFar(est({ show: false })), false);
  assert.equal(showSoFar(est({ day_complete: true })), false);
  assert.equal(showSoFar(null), false);
});

test('yesterday: the estimate stands in until the measured value arrives, then disappears', () => {
  const y = est({ date: '2026-12-16', day_complete: true, snowing_now: false });
  assert.equal(yesterdayEstimate(null, y), y);
  assert.equal(yesterdayEstimate(stored(), y), null);                         // measured row wins
  assert.equal(yesterdayEstimate(null, { ...y, measured_final: true }), null); // worker ran: no snow measured
  assert.equal(yesterdayEstimate(null, { ...y, total_in: 0.02 }), null);
  assert.equal(yesterdayEstimate(null, est()), null);                          // a running day is not "yesterday"
});

test('tile state on Today', () => {
  const y = est({ date: '2026-12-16', day_complete: true });
  assert.deepEqual(todayTileState(null, null, null), { day: null, estimate: null, soFar: null, visible: false });
  const a = todayTileState(stored(), y, est());
  assert.equal(a.day.snowfall_in, 2.1); assert.equal(a.estimate, null); assert.equal(a.soFar.total_in, 0.59); assert.equal(a.visible, true);
  const b = todayTileState(null, y, est({ show: false }));
  assert.equal(b.estimate, y); assert.equal(b.soFar, null); assert.equal(b.visible, true);
  const c = todayTileState(stored({ snowfall_in: 0 }), null, est());           // a stored 0 is not shown, today is
  assert.equal(c.day, null); assert.equal(c.soFar.total_in, 0.59);
});

test('bars: local-standard hour labels with the running total', () => {
  assert.deepEqual(soFarBars(est()).map(b => [b.label, b.snow, b.cum, b.source]),
    [['midnight', 0, 0, 'asos'], ['1 AM', 0.41, 0.41, 'nohrsc'], ['2 AM', 0.18, 0.59, 'asos']]);
});

test('source text names NOAA only when an analysis block was used', () => {
  assert.equal(estimateSource(est()), 'NOAA snowfall analysis + station observations');
  assert.equal(estimateSource(est({ nohrsc_in: 0, blocks: [] })), 'Station observations');
});
