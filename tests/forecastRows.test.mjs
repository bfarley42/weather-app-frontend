import test from 'node:test';
import assert from 'node:assert/strict';
import { blockHours, blocksForDay, coverCode, localHourIso, parseForecastDetail } from '../src/utils/forecastRows.ts';

// 2026-12-17 in Detroit (EST): local midnight is 05:00Z.
const BODY = {
  station_id: 'KARB', timezone: 'America/Detroit', date: '2026-12-17', issued_at: '2026-12-16T18:15:00+00:00',
  sunrise: '2026-12-17T07:59:00-05:00', sunset: '2026-12-17T17:04:00-05:00', amounts_shown: true,
  hours: [
    { local_hour: 23, ts_utc: '2026-12-17T04:00:00+00:00', temp_f: 30 },   // previous day: dropped
    { local_hour: 0, ts_utc: '2026-12-17T05:00:00+00:00', temp_f: 29.5, feels_like_f: 22, dewpoint_f: 20, humidity_pct: 82,
      wind_mph: 9, wind_gust_mph: 18, wind_dir_deg: 240, precip_in: 0.02, snow_in: 0.2, pop_pct: 60, cloud_cover_pct: 95,
      condition: { label: 'Light snow', sky_code: 'OVC', wx_code: 'SN' } },
    { local_hour: 1, ts_utc: '2026-12-17T06:00:00+00:00', temp_f: 29, cloud_cover_pct: 40, condition: null },
  ],
  qpf_blocks: [{ start: '2026-12-17T00:00:00+00:00', end: '2026-12-17T06:00:00+00:00', amount_in: 0.12 }, { start: 'x' }],
  snow_blocks: [],
};

test('forecast grid hours become observed-shape rows for the day', () => {
  const d = parseForecastDetail(BODY, 'KARB', '2026-12-17');
  assert.equal(d.rows.length, 2);
  const [first, second] = d.rows;
  assert.deepEqual(
    [first.ts_local, first.tmpf, first.feelslike_f, first.dwpf, first.relh_pct, first.avg_wspd_mph, first.max_gust_mph, first.drct_deg],
    ['2026-12-17T00:00:00', 29.5, 22, 20, 82, 9, 18, 240]);
  assert.deepEqual([first.skyc1, first.sky_total, first.wxcodes, first.label, first.pop_pct, first.estimated], ['OVC', 'OVC', 'SN', 'Light snow', 60, false]);
  assert.deepEqual([second.skyc1, second.sky_total, second.wxcodes, second.relh_pct], ['SCT', 'SCT', null, null]);
  assert.equal(d.qpfBlocks.length, 1);                       // malformed block dropped
  assert.deepEqual([d.issuedAt, d.amountsShown, d.sunrise], ['2026-12-16T18:15:00+00:00', true, '2026-12-17T07:59:00-05:00']);
});

test('cover codes and local hours', () => {
  assert.deepEqual([0, 5, 6, 25, 50, 87, 88, null].map(coverCode), ['CLR', 'CLR', 'FEW', 'FEW', 'SCT', 'BKN', 'OVC', null]);
  assert.equal(localHourIso('2026-11-01T05:00:00Z', 'America/Detroit'), '2026-11-01T01:00:00');   // first 1 AM (EDT)
  assert.equal(localHourIso('2026-11-01T06:00:00Z', 'America/Detroit'), '2026-11-01T01:00:00');   // repeated 1 AM (EST)
});

test('a 6-hour block straddling midnight counts toward the day by its hours', () => {
  const blocks = [
    { start: '2026-12-17T02:00:00Z', end: '2026-12-17T08:00:00Z', amount_in: 0.6 },   // 3 of 6 hours inside
    { start: '2026-12-17T08:00:00Z', end: '2026-12-17T14:00:00Z', amount_in: 0.1 },
  ];
  const day = blocksForDay(blocks, '2026-12-17T05:00:00Z', '2026-12-18T05:00:00Z');
  assert.equal(day.items.length, 2);
  assert.ok(Math.abs(day.items[0].share - 0.3) < 1e-9 && day.items[0].partial);
  assert.ok(Math.abs(day.total - 0.4) < 1e-9);
});

test('each hour carries its whole block, with one label per block', () => {
  const rows = ['05', '06', '07', '08', '09', '10', '11', '12', '13', '14'].map(h => ({ ts_utc: `2026-12-17T${h}:00:00Z` }));
  const blocks = [
    { start: '2026-12-17T02:00:00Z', end: '2026-12-17T08:00:00Z', amount_in: 0.6 },
    { start: '2026-12-17T08:00:00Z', end: '2026-12-17T14:00:00Z', amount_in: 0.1 },
  ];
  const hours = blockHours(rows, blocks);
  assert.deepEqual(hours.map(h => h.amount), [0.6, 0.6, 0.6, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, null]);
  assert.deepEqual(hours.flatMap((h, i) => (h.center ? [i] : [])), [1, 5]);
});
