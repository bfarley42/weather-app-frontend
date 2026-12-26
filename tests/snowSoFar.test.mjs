import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateAmount, estimateSource, parseSnowSoFar, pastSnowCard, snowSoFarToday, soFarBars, storedAmount, todaySnowCard,
  yesterdayEstimate,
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

test('amounts: no "≈"; small estimate below 0.05″', () => {
  assert.equal(estimateAmount(1.26), '1.3″');
  assert.equal(estimateAmount(0.3), '0.3″');
  assert.equal(estimateAmount(0.02), '<0.05\u2033');
  assert.equal(estimateAmount(0), '--');
  assert.equal(storedAmount(stored()), '2.1″');
  assert.equal(storedAmount(stored({ snowfall_in: 0.0, trace: true })), 'Trace');
  assert.equal(storedAmount(stored({ snowfall_in: 0.0 })), '0.0″');
});

test('today has snow so far: an amount, or a snow-coded hour, while the day runs', () => {
  assert.equal(snowSoFarToday(est()), true);
  assert.equal(snowSoFarToday(est({ total_in: 0, hours: [hour(0, 0, 0)] })), false);
  const coded = est({ total_in: 0, hours: [{ ...hour(0, 0, 0), snow_coded: true }] });
  assert.equal(snowSoFarToday(coded), true);
  assert.equal(snowSoFarToday(est({ day_complete: true })), false);
  assert.equal(snowSoFarToday(null), false);
});

test('yesterday: the estimate stands in until the measured value arrives, then disappears', () => {
  const y = est({ date: '2026-12-16', day_complete: true, snowing_now: false });
  assert.equal(yesterdayEstimate(null, y), y);
  assert.equal(yesterdayEstimate(stored(), y), null);                         // measured row wins
  assert.equal(yesterdayEstimate(null, { ...y, measured_final: true }), null); // worker ran: no snow measured
  assert.equal(yesterdayEstimate(null, { ...y, total_in: 0.02 }), null);
  assert.equal(yesterdayEstimate(null, est()), null);                          // a running day is not "yesterday"
});

const none = (over = {}) => est({ total_in: 0, nohrsc_in: 0, asos_in: 0, snowing_now: false, show: false, hours: [hour(0, 0, 0)], ...over });
const yest = (over = {}) => est({ date: '2026-12-16', day_complete: true, snowing_now: false, ...over });
const card = c => c && [c.day, c.title, c.amount, c.tag];

test('card: snowing now -> "Today\'s snowfall", distinguish estimates from unmeasured snow', () => {
  assert.deepEqual(card(todaySnowCard(stored(), yest(), none(), true)), ['today', "Today's snowfall", 'Snow seen, amount not measured', null]);
  assert.deepEqual(card(todaySnowCard(null, null, est({ total_in: 0.31 }), true)), ['today', "Today's snowfall", '0.3″', 'est.']);
  assert.deepEqual(card(todaySnowCard(null, null, null, true)), ['today', "Today's snowfall", 'Snow seen, amount not measured', null]);   // so-far not loaded
});

test('card: snow today but not falling now -> still today\'s', () => {
  const c = todaySnowCard(stored(), null, est({ snowing_now: false }), false);
  assert.deepEqual(card(c), ['today', "Today's snowfall", '0.6″', 'est.']);
  assert.equal(c.estimate.total_in, 0.59); assert.equal(c.stored, null);
});

test('card: the backend\'s own snowing flag does not decide; the shared now does', () => {
  // so-far says snowing (from another report) but nothing has fallen and the current report has no snow
  assert.deepEqual(card(todaySnowCard(stored(), null, none({ snowing_now: true, show: true }), false)),
    ['yesterday', "Yesterday's snowfall", '2.1″', null]);
});

test('card: no snow today -> yesterday, measured (no tag) or estimated (est.)', () => {
  assert.deepEqual(card(todaySnowCard(stored(), yest(), none(), false)), ['yesterday', "Yesterday's snowfall", '2.1″', null]);
  const e = todaySnowCard(null, yest({ total_in: 0.41 }), none(), false);
  assert.deepEqual(card(e), ['yesterday', "Yesterday's snowfall", '0.4″', 'est.']);
  assert.equal(e.estimate.total_in, 0.41);
  assert.equal(todaySnowCard(null, yest({ measured_final: true }), none(), false), null);   // measured: none fell
  assert.equal(todaySnowCard(stored({ snowfall_in: 0 }), null, none(), false), null);
  assert.equal(todaySnowCard(null, null, null, false), null);
});

test('card: a past day shows its measured amount; snow on the ground only as the tag', () => {
  assert.deepEqual(card(pastSnowCard(stored())), ['past', 'Snowfall', '2.1″', null]);
  assert.deepEqual(card(pastSnowCard(stored({ snowfall_in: 0, snow_depth_in: 4.6 }))), ['past', 'Snowfall', '0.0″', '5″ on ground']);
  assert.equal(pastSnowCard(stored({ snowfall_in: 0, snow_depth_in: 0 })), null);
  assert.equal(pastSnowCard(null), null);
});

test('bars: local-standard hour labels with the running total', () => {
  assert.deepEqual(soFarBars(est()).map(b => [b.label, b.snow, b.cum, b.source]),
    [['midnight', 0, 0, 'asos'], ['1 AM', 0.41, 0.41, 'nohrsc'], ['2 AM', 0.18, 0.59, 'asos']]);
});

test('source text names NOAA only when an analysis block was used', () => {
  assert.equal(estimateSource(est()), 'NOAA snowfall analysis + station observations');
  assert.equal(estimateSource(est({ nohrsc_in: 0, blocks: [] })), 'Station observations');
});
