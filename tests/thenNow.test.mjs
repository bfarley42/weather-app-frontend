import test from 'node:test';
import assert from 'node:assert/strict';
import { amount, publicNote, stationLine, available, comparable, periodLabel, summary, timeline } from '../src/utils/thenNow.ts';

const record = {
  yearly: [{ year: 1898, value: 1 }, { year: 1901, value: 0 }, { year: 1903, value: 4 }],
  trend_since_1900: { first_year: 1901, last_year: 1903, start_value: 3, end_value: 7 },
  trend: { first_year: 1898, last_year: 1903, start_value: 1, end_value: 6 },
};

test('the slider includes missing years and keeps a measured zero', () => {
  const chart = timeline(record, false);
  assert.deepEqual(chart.years, [1900, 1901, 1902, 1903]);
  assert.deepEqual(chart.values, [null, 0, null, 4]);
  assert.deepEqual(chart.trend, [null, 3, 5, 7]);
  assert.deepEqual(timeline(record, true).trend, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(timeline(record, true).values, [1, null, null, 0, null, 4]);
});

test('a moved station can have a chart without a comparison or trend', () => {
  const moved = { yearly: record.yearly, change: null, trend: null };
  assert.deepEqual(available([moved, { yearly: [] }, { yearly: [{ year: 2000, value: null }] }]), [moved]);
  assert.equal(comparable(moved), false);
  assert.deepEqual(timeline(moved, false).trend, []);
});

test('a zero change is still a comparison and hidden periods stay hidden', () => {
  const shown = { status: 'shown', value: 0 };
  assert.equal(comparable({ then: shown, now: shown, change: 0 }), true);
  assert.equal(comparable({ then: { ...shown, status: 'hidden' }, now: shown, change: 0 }), false);
});

const data = { place: { label: 'Example, MI' }, then: '1977–1986', now: '2017–2026' };
const winter = {
  element: 'winter', direction: 'warmer', change: 3.2, notes: [],
  then: { status: 'shown', value: 20 }, now: { status: 'shown', value: 23.2, years_used: 10 },
  then_off_trend_f: -2, now_off_trend_f: 1.9,
  trend_since_1900: { per_decade: 0.36, first_year: 1900 },
};

test('unusual decades need a flag and timing must amplify the reported change', () => {
  assert.equal(summary(winter, data).context, 'The long-term trend is about 0.4°F warmer each decade.');
  const notes = [{ kind: 'off_trend', text: data.then }, { kind: 'off_trend', text: data.now }];
  const result = summary({ ...winter, notes }, data);
  assert.equal(result.headline, 'Winters are about 3.2°F warmer');
  assert.match(result.context, /^Part of that is timing: 1977–1986 was unusually cold, and the last ten winters were unusually warm/);
  assert.doesNotMatch(summary({ ...winter, notes, change: -3.2, direction: 'colder' }, data).context, /timing/);
});

test('precipitation uses actual years, signed direction and fit start', () => {
  const rain = { ...winter, element: 'rain', direction: 'less', change: -1.26,
    now: { ...winter.now, years: '2017–2025' }, trend_since_1900: { per_decade: -0.23, first_year: 1912 } };
  const result = summary(rain, data);
  assert.equal(result.headline, 'About 1.3 fewer inches of rain and melted snow a year');
  assert.match(result.explanation, /2017–2025/);
  assert.equal(result.context, 'The long-term trend is about 0.2″ less each decade since 1912.');
  assert.equal(periodLabel({}, data.now), data.now);
  assert.equal(amount('winter', 20, true), '20.0°');
});

test('same seasons use the reported range without counting gaps or earlier years', () => {
  const yearly = [{ year: 2016, value: 99 }, { year: 2017, value: 0 }, { year: 2018, value: null }, { year: 2026, value: 55 }];
  const result = summary({ ...winter, element: 'snow', direction: 'same', yearly }, data);
  assert.equal(result.headline, 'Snowfall is about the same');
  assert.equal(result.context, 'The 2 reported seasons ranged from 0.0″ to 55.0″.');
});

test('best available estimates explain nearby differences, replacement station and coverage', () => {
  const sample = {
    ...winter, basis: 'best_available',
    notes: [{ kind: 'nearby_disagree', text: 'Nearby stations warmed less.' }],
    source_station: { name: 'North Field', station_id: 'TEST', distance_mi: 4.5 },
    now: { ...winter.now, years: '2018–2026', years_used: 7, years_expected: 10 },
  };
  const result = summary(sample, data);
  assert.match(result.context, /^Nearby stations warmed less\./);
  assert.match(result.explanation, /2018–2026 \(based on 7 of 10 years\)/);
  assert.equal(stationLine(sample, data.place), 'Measured at North Field (TEST), 4.5 mi away.');
  assert.doesNotMatch(summary(winter, data).explanation, /based on/);
});

test('empty measures hide diagnostics and retain real zero readings and usable averages', () => {
  const diagnostic = 'too few complete years (3 of 10; 8 needed)';
  const empty = { ...winter, change: null, yearly: [], then: { reason: diagnostic }, now: { reason: diagnostic } };
  const zero = { ...empty, yearly: [{year: 2020, value: 0}] };
  const averages = { ...winter, yearly: [] };
  assert.equal(publicNote(diagnostic), '');
  assert.doesNotMatch(summary(empty, data).explanation, /needed|too few/);
  assert.deepEqual(available([empty, zero, averages]), [zero, averages]);
  assert.deepEqual(available([empty]), []);
});
