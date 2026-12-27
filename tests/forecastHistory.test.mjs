import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, defaultLead, headline, leadLabel, parseForecastHistory, partialNote } from '../src/utils/forecastHistory.ts';

const snap = (over = {}) => ({
  lead_days: 1, target_date: '2026-12-21', issued_at: '2026-12-20T10:12:00Z', high_f: 39, low_f: 23,
  range_low_f: 24, range_high_f: 38, pop_pct: 20, precip_in: 0.1, snow_in: 0, snow_low_in: null, snow_high_in: null,
  precip_type: null, condition: 'Mostly Sunny', hours_covered: 24, ...over,
});
const measured = { high_f: 36, low_f: 22, precip_in: 0.05, snow_in: 0 };

test('parse keeps known leads, newest lead last (6 first)', () => {
  const got = parseForecastHistory({ snapshots: [snap({ lead_days: 0 }), snap({ lead_days: 6 }), snap({ lead_days: 2 }), { lead_days: 3 }, null] });
  assert.deepEqual(got.map(s => s.lead_days), [6, 0]);
  assert.deepEqual(parseForecastHistory({}), []);
  assert.deepEqual(parseForecastHistory(null), []);
});

test('default lead: 1 day, else the shortest lead ahead, else same day', () => {
  assert.equal(defaultLead([snap({ lead_days: 6 }), snap({ lead_days: 1 }), snap({ lead_days: 0 })]), 1);
  assert.equal(defaultLead([snap({ lead_days: 6 }), snap({ lead_days: 3 })]), 3);
  assert.equal(defaultLead([snap({ lead_days: 0 })]), 0);
  assert.equal(defaultLead([]), null);
  assert.deepEqual([6, 3, 1, 0].map(leadLabel), ['6 days', '3 days', '1 day', 'same day']);
});

test('temperatures compare the calendar-day range with measured H/L', () => {
  const rows = compare(snap(), measured);
  const high = rows.find(r => r.key === 'high');
  assert.deepEqual([high.forecast, high.measured, high.diff, high.miss], ['38°', '36°', '+2°', false]);
  const low = rows.find(r => r.key === 'low');
  assert.deepEqual([low.forecast, low.measured, low.diff], ['24°', '22°', '+2°']);
  assert.equal(headline(snap(), rows), 'Forecast 1 day ahead: within 2° on high and low');
});

test('a 5° miss is flagged and named in the headline', () => {
  const rows = compare(snap({ range_high_f: 30 }), measured);
  assert.equal(rows.find(r => r.key === 'high').miss, true);
  assert.equal(headline(snap({ range_high_f: 30 }), rows), 'Forecast 1 day ahead: high 6° too cold');
  assert.equal(headline(snap({ lead_days: 0, range_low_f: 30 }), compare(snap({ lead_days: 0, range_low_f: 30 }), measured)),
    'Same-day forecast: low 8° too warm');
});

test('falls back to NWS high/low windows when the range is missing', () => {
  const rows = compare(snap({ range_high_f: null, range_low_f: null }), measured);
  assert.deepEqual(rows.filter(r => r.key !== 'precip').map(r => r.forecast), ['39°', '23°']);
});

test('precipitation miss threshold', () => {
  const wet = compare(snap({ precip_in: 0.6 }), measured).find(r => r.key === 'precip');
  assert.deepEqual([wet.forecast, wet.measured, wet.diff, wet.miss], ['0.60"', '0.05"', '+0.55"', true]);
});

test('snow: range text, inside the range is not a miss, outside is', () => {
  const s = snap({ snow_low_in: 1, snow_high_in: 3, snow_in: 2 });
  const inside = compare(s, { ...measured, snow_in: 1.4 }).find(r => r.key === 'snow');
  assert.deepEqual([inside.forecast, inside.measured, inside.diff, inside.miss], ['1–3"', '1.4"', 'in range', false]);
  const over = compare(s, { ...measured, snow_in: 5.2 }).find(r => r.key === 'snow');
  assert.deepEqual([over.diff, over.miss], ['−2.2"', true]);
  assert.equal(compare(snap(), measured).some(r => r.key === 'snow'), false);         // no snow either way: no row
  assert.equal(compare(s, { ...measured, snow_in: null }).some(r => r.key === 'snow'), false);
});

test('nothing measured: no rows', () => {
  assert.deepEqual(compare(snap(), { high_f: null, low_f: null, precip_in: null, snow_in: null }), []);
});

test('partial same-day capture is noted', () => {
  assert.equal(partialNote(snap({ lead_days: 0, hours_covered: 9 })), "Forecast covered 9 of the day's hours");
  assert.equal(partialNote(snap()), null);
});

test('comparison precipitation keeps hundredths and distinguishes reported traces', () => {
  const row = trace => compare(snap({ precip_in:0 }), {...measured, precip_in:0, precip_is_trace:trace}).find(r => r.key === 'precip');
  assert.equal(row(true).measured, 'Trace');
  assert.equal(row(false).measured, '0.00"');
  assert.equal(row(true).forecast, '0.00"');
});
