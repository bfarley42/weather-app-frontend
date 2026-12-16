import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayMode, lastForecastDate, nextDate, prevDate, resolveDate, shiftDate } from '../src/utils/dayNavigation.ts';

const today = '2026-12-13';
const strip = ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'];

test('modes', () => {
  assert.equal(dayMode('2026-12-12', today), 'history');
  assert.equal(dayMode(today, today), 'today');
  assert.equal(dayMode('2026-12-14', today), 'forecast');
});

test('the last forecast day is the last strip day, capped at today+7', () => {
  assert.equal(lastForecastDate(strip, today), '2026-12-19');
  assert.equal(lastForecastDate([...strip, '2026-12-20', '2026-12-21'], today), '2026-12-20');
  assert.equal(lastForecastDate([today], today), null);
  assert.equal(lastForecastDate([], today), null);
});

test('Next from Today goes to tomorrow and on through day 7, then is disabled', () => {
  const last = lastForecastDate(strip, today);
  let date = today;
  const visited = [];
  for (let next = nextDate(date, today, last); next; next = nextDate(date, today, last)) { visited.push(next); date = next; }
  assert.deepEqual(visited, strip.slice(1));
  assert.equal(nextDate('2026-12-19', today, last), null);
});

test('Next stays disabled on Today until the forecast is known', () => {
  assert.equal(nextDate(today, today, null), null);
  assert.equal(nextDate('2026-12-11', today, null), '2026-12-12');
  assert.equal(nextDate('2026-12-12', today, null), today);
});

test('Previous from a forecast day walks back to Today, then into history', () => {
  let date = '2026-12-16';
  const visited = [];
  while (date >= '2026-12-12') { date = prevDate(date); visited.push(date); }
  assert.deepEqual(visited, ['2026-12-15', '2026-12-14', today, '2026-12-12', '2026-12-11']);
});

test('a selection that is no longer valid falls back to Today', () => {
  assert.equal(resolveDate(null, today, '2026-12-19'), today);
  assert.equal(resolveDate('2026-12-15', today, '2026-12-19'), '2026-12-15');
  assert.equal(resolveDate('2026-12-15', today, null), today);
  assert.equal(resolveDate('2026-12-20', today, '2026-12-19'), today);
  assert.equal(resolveDate('2026-12-01', today, null), '2026-12-01');
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
});
