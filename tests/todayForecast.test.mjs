import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, todayPlot, hourFormatter, tempMarks } from '../src/utils/todayForecast.ts';
import { parseForecastDetail } from '../src/utils/forecastRows.ts';

const date = '2026-12-26', timezone = 'America/Los_Angeles';
const midnight = Date.parse(date + 'T08:00Z');
const iso = h => new Date(midnight + h * HOUR).toISOString();
const report = (i, t = 40) => ({
  ts_local: date + 'T' + String(i).padStart(2, '0') + ':00:00', tmpf: t,
  feelslike_f: t - 4, avg_wspd_mph: 9, max_gust_mph: 12, precip_in: .02
});
const hours = Array.from({ length: 24 }, (_, i) => ({
  ts_utc: iso(i), temp_f: i === 16 ? 55 : 39,
  feels_like_f: i === 16 ? 46 : 31, wind_mph: 13, wind_gust_mph: i === 14 ? 22 : null, pop_pct: i * 4, precip_in: 99
}));
const block = (start, end, amount_in) => ({ start: iso(start), end: iso(end), amount_in });
function scope(hour, patch = {}) {
  const body = {
    date, timezone, station_id: 'KSEA', issued_at: iso(hour - 2), hours, amounts_shown: true,
    qpf_blocks: [block(10, 16, .12), block(16, 22, .21), block(22, 28, .24)], ...patch
  };
  return { date, timezone, now: midnight + hour * HOUR, detail: parseForecastDetail(body, 'KSEA', date) };
}

test('early morning keeps midnight and joins only after the measured hour', () => {
  const p = todayPlot(scope(.4), [report(0)], 'tmpf');
  assert.equal(p.start, midnight);
  assert.equal(p.future[0].time, Date.parse(iso(1)));
  assert.equal(hourFormatter(timezone).format(p.start), '12 AM');
  assert.equal(hourFormatter(timezone).format(p.end), '12 AM');
  const empty = todayPlot(scope(.2), [], 'tmpf');
  assert.equal(empty.last, undefined);
  assert.equal(empty.labels.length, 0);
  assert.equal(empty.hasForecast, true);
});

test('midday: extrema stay measured, forecast labels and feels-like reflect their own series', () => {
  const data = [report(1, 40), report(8, 46), report(12, 41)];
  const p = todayPlot(scope(12.5), data, 'tmpf');
  assert.deepEqual([p.low, p.high, p.measured.length], [40, 46, 3]);
  assert.deepEqual(p.labels.map(l => l.value), [55, 39]);
  assert.equal(p.future[0].time, Date.parse(iso(13)));
  assert.equal(hourFormatter(timezone).format(p.future[0].time), '1 PM');
  const feels = todayPlot(scope(12.5), data, 'feelslike_f');
  assert.deepEqual(feels.labels.map(l => l.value), [46, 31]);
  assert.equal(todayPlot(scope(12.5, { hours: hours.map(h => ({ ...h, feels_like_f: null })) }), data, 'feelslike_f').hasForecast, false);
  assert.deepEqual(tempMarks([38, 41, 40.9]), [41, 38]);
  assert.deepEqual(tempMarks([41, 41]), [41]);
  assert.deepEqual(todayPlot(scope(12.5), [report(1, 38), report(12, 55)], 'tmpf').labels, []);
});

test('wind and gusts never enter observation arrays or invent missing gusts', () => {
  const p = todayPlot(scope(12.5), [report(12)], 'avg_wspd_mph');
  assert.equal(p.high, 9);
  assert.deepEqual(p.future.slice(0, 2).map(p => p.row.max_gust_mph), [null, 22]);
});

test('native precipitation periods retain full amounts, excluding underway and overnight periods from the subtotal', () => {
  const p = todayPlot(scope(12.5), [report(12)], 'precip_in');
  assert.deepEqual(p.blocks.map(b => b.amount), [.21, .24]);
  assert.equal(p.blocks[0].to - p.blocks[0].from, 6 * HOUR);
  assert.equal(p.expected, .21);
  assert.equal(p.measured[0].row.precip_in, .02);
  assert.equal(p.future[0].row.pop_pct, 52);
  assert.equal(todayPlot(scope(12.5, { amounts_shown: false }), [], 'precip_in').expected, null);
});

test('dry day shows a real zero chance and dry periods, missing amounts remain unknown', () => {
  const p = todayPlot(scope(7.2, { hours: hours.map(h => ({ ...h, pop_pct: 0 })), qpf_blocks: [block(10, 16, 0)] }),
    [{ ...report(7), precip_in: 0 }], 'precip_in');
  assert.equal(p.expected, 0);
  assert.equal(p.future[0].row.pop_pct, 0);
  assert.equal(p.hasForecast, true);
  assert.equal(todayPlot(scope(7.2, { qpf_blocks: [] }), [], 'precip_in').expected, null);
});

test('late evening never rolls into tomorrow', () => {
  const p = todayPlot(scope(22.25), [report(22)], 'tmpf');
  assert.equal(p.future.length, 1);
  assert.equal(p.end, Date.parse(iso(24)));
  assert.equal(todayPlot(scope(23.5), [report(23)], 'tmpf').hasForecast, false);
});

test('missing, stale, invalid and mismatched grids retain a full measured day', () => {
  const cases = [{ ...scope(12), detail: null }, ...[{ issued_at: iso(-1) }, { issued_at: iso(14) }, { issued_at: null }, { stale: true },
  { date: '2026-12-25' }, { station_id: 'KXYZ' }, { timezone: 'America/New_York' }].map(p => scope(12, p))];
  for (const s of cases) {
    const p = todayPlot(s, [report(10)], 'precip_in');
    assert.equal(p.hasForecast, false);
    assert.equal(p.measured.length, 1);
    assert.equal(p.end - p.start, 24 * HOUR);
  }
});

test('station midnights span 23 or 25 hours on DST transition dates', () => {
  for (const [date, hours] of [['2026-03-08', 23], ['2026-11-01', 25]]) {
    const p = todayPlot({ date, timezone: 'America/Detroit', now: Date.parse(date + 'T13:00Z'), detail: null }, [], 'tmpf');
    assert.equal(p.end - p.start, hours * HOUR);
  }
});
