import test from 'node:test';
import assert from 'node:assert/strict';
import { available, comparable, timeline } from '../src/utils/thenNow.ts';

const record = {
  yearly: [{ year: 1898, value: 1 }, { year: 1901, value: 0 }, { year: 1903, value: 4 }],
  trend: { first_year: 1898, last_year: 1903, start_value: 1, end_value: 6 },
};

test('the slider includes missing years and keeps a measured zero', () => {
  const chart = timeline(record, false);
  assert.deepEqual(chart.years, [1900, 1901, 1902, 1903]);
  assert.deepEqual(chart.values, [null, 0, null, 4]);
  assert.deepEqual(chart.trend, [3, 4, 5, 6]);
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
