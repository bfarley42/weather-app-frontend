import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarMonth, dayMode, lastForecastDate, nextDate, prevDate, resolveDate, shiftDate } from '../src/utils/dayNavigation.ts';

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

test('calendar aligns weekdays and applies Gregorian leap years', () => {
  for (const [year, count] of [[1900, 28], [2000, 29], [2024, 29], [2025, 28]]) {
    const feb = calendarMonth(year + '-02', today);
    assert.equal(feb.days.length, count);
    assert.equal(feb.days.at(-1).date, year + '-02-' + count);
  }
  assert.equal(calendarMonth('2024-02', today).firstWeekday, 4);
  assert.equal(calendarMonth('2023-01', today).firstWeekday, 0);
});

test('December and January follow the forecast boundary across years', () => {
  const latest = lastForecastDate(['2027-01-09'], '2026-12-28');
  const dec = calendarMonth('2026-12', latest);
  assert.equal(dec.next, '2027-01');
  const jan = calendarMonth(dec.next, latest);
  assert.equal(jan.previous, '2026-12');
  assert.equal(jan.next, null);
  assert.equal(jan.days.filter(d => !d.disabled).length, 4);
  assert.equal(calendarMonth('0001-01', today).previous, null);
});

test('without a forecast only dates through station today can be chosen', () => {
  const month = calendarMonth(today.slice(0, 7), today);
  assert.equal(month.next, null);
  assert.deepEqual(month.days.filter(d => !d.disabled).at(-1), { date: today, disabled: false });
  assert.equal(month.days[13].disabled, true);
});

test('station coverage starts mid-month and does not alter the forecast cutoff', () => {
  const first = '2000-02-29';
  const last = '2026-12-17';
  const feb = calendarMonth('2000-02', last, first);
  assert.equal(feb.previous, null);
  assert.deepEqual(feb.days.filter(d => !d.disabled).map(d => d.date), [first]);
  assert.equal(resolveDate('1999-12-15', today, last, first), today);
  assert.equal(resolveDate(first, today, last, first), first);
  assert.equal(resolveDate(last, today, last, first), last);
  assert.equal(resolveDate('2026-12-18', today, last, first), today);
});
