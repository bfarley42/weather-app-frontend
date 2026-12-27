import { amountReadouts, measuredAmount } from '../src/utils/amountReadout.ts';
import { blockHours, forecastDay, periodLabel, forecastInches } from '../src/utils/forecastRows.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, todayRain, temperatureReadout, temperatureScale, todayPlot, hourFormatter, tempMarks } from '../src/utils/todayForecast.ts';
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
  assert.deepEqual(feels.labels.map(l => Math.round(l.value)), [55, 31]);
  const withoutApparent = hours.map(h => ({ ...h, feels_like_f: null }));
  assert.deepEqual(todayPlot(scope(12.5, { hours: withoutApparent }), data, 'feelslike_f').labels, feels.labels);
  assert.deepEqual(tempMarks([38, 41, 40.9]), [41, 38]);
  assert.deepEqual(tempMarks([41, 41]), [41]);
  assert.deepEqual(todayPlot(scope(12.5), [report(1, 38), report(12, 55)], 'tmpf').labels, []);
});

test('wind and gusts never enter observation arrays or invent missing gusts', () => {
  const p = todayPlot(scope(12.5), [report(12)], 'avg_wspd_mph');
  assert.equal(p.high, 9);
  assert.deepEqual(p.future.slice(0, 2).map(p => p.row.max_gust_mph), [null, 22]);
});

test('native precipitation periods include only unobserved hours through local midnight', () => {
  const p = todayPlot(scope(12.5), [report(12)], 'precip_in');
  assert.deepEqual(p.blocks.map(b => b.amount), [.06, .21, .24 * (2 / 6)]);
  assert.equal(p.blocks[1].to - p.blocks[1].from, 6 * HOUR);
  assert.ok(Math.abs(p.expected - .35) < 1e-12);
  assert.equal(p.blocks[2].original, .24);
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

test('both station days conserve the overnight amount and label the native duration', () => {
  const blocks = [block(22, 28, .01)];
  const first = forecastDay(blocks, date, timezone);
  const second = forecastDay(blocks, iso(24).slice(0,10), timezone);
  assert.equal(first.total, .01 * (2 / 6));
  assert.equal(forecastInches(first.total), '<0.01"');
  assert.ok(Math.abs(first.total + second.total - .01) < 1e-12);
  assert.equal(second.items[0].amount_in, .01);
  assert.equal(periodLabel(blocks), '6-hour periods');
  assert.equal(periodLabel([block(0,3,0),block(3,6,.1)]), '3-hour periods');
  assert.equal(periodLabel([...blocks,block(0,3,0)]), 'forecast periods');
});

test('station midnight boundaries exclude neighboring dry periods and preserve hourly chances', () => {
  const blocks = [block(-3,0,0), block(21,24,.04), block(24,27,0)];
  const day = forecastDay(blocks, date, timezone);
  assert.equal(day.items.length, 1);
  assert.equal(day.total, .04);
  assert.equal(day.items[0].partial, false);
  const p = todayPlot(scope(20, { hours: hours.map(h => ({ ...h, pop_pct: 13.5 })), qpf_blocks: blocks }), [], 'precip_in');
  assert.equal(p.future[0].row.pop_pct, 13.5);
  assert.equal(p.expected, .04);
});

test('Seattle groups measurements, preserves traces and preserves each hourly chance', () => {
  const p = todayRain(scope(11.7, { qpf_blocks: [block(10,16,.08),block(16,22,.11),block(22,28,.03)] }),
    [report(3), report(4), {...report(5),precip_in:.0001}, {...report(10),precip_in:.0001}, {...report(11),precip_in:null}]);
  assert.equal(p.groups.length, 8);
  assert.equal(p.groups[1].amount, .04);
  assert.equal(p.total, .04);
  assert.equal(p.groups[3].trace, true);
  assert.equal(p.groups[3].amount, 0);
  assert.equal(p.groups[0].amount, null);
  assert.deepEqual(p.groups[4].hours.map(h=>h.pop_pct), [48,52,56]);
  assert.equal(p.blocks[0].from, midnight + 11 * HOUR);
  assert.equal(p.blocks[0].amount, .08 * (5/6));
  assert.equal(p.blocks[1].amount,.11);
  assert.equal(p.blocks.length,3);
  assert.equal(p.expected.toFixed(2),'0.19');
  assert.equal(todayRain({...scope(13),detail:null},[report(12)]).expected,null);
});

test('Seattle join preserves the real wind chill drop and both raw temperatures', () => {
  const rows = [[47,7.863663],[48,7.1139126],[48.2,13.23397]].map(([tmpf,avg_wspd_mph],i) =>
    ({...report(10+i,tmpf), avg_wspd_mph, feelslike_f: 99}));
  const forecast = [[44,11.5],[44,12.7],[45,12.7]].map(([temp_f,wind_mph],i) =>
    ({...hours[13+i],temp_f,wind_mph,feels_like_f: 99}));
  const s = scope(12.5,{hours:forecast});
  const p = todayPlot(s,rows,'feelslike_f');
  const points = [...p.measured,...p.future];
  assert.deepEqual(points.map(p=>p.row.tmpf),[47,48,48.2,44,44,45]);
  assert.deepEqual(points.map(p=>Number(p.row.feelslike_f.toFixed(1))),[43.2,44.7,42.8,38,37.6,38.9]);
  assert.equal(temperatureReadout('11 AM',points[1].row,true,false),'11 AM · Feels like 45° · Temperature 48°');
  assert.equal(temperatureReadout('1 PM',points[3].row,true,true),'1 PM · Forecast · Feels like 38° · Temperature 44°');
  assert.equal(temperatureReadout('1 PM',points[3].row,false,true),'1 PM · Forecast · Temperature 44°');
  assert.deepEqual(p.marks,[]);
  assert.deepEqual(p.labels.map(l=>[l.kind,Math.round(l.value)]),[['high',45],['low',38]]);
  assert.equal(todayPlot(s,rows,'tmpf').future[0].row.tmpf,44);
  assert.equal(rows[1].feelslike_f,99);
  assert.deepEqual(temperatureScale([36,48.2]),{floor:35,interval:5,count:3});
});

test('consistent heat index on both sides and missing wind leaves the gray temperature available', () => {
  const s = scope(11.5,{hours:[{...hours[12],temp_f:90,humidity_pct:70},{...hours[13],temp_f:44,wind_mph:null}]});
  const p = todayPlot(s,[{...report(11,90),relh_pct:70}],'feelslike_f');
  assert.equal(p.last.row.feelslike_f,p.future[0].row.feelslike_f);
  assert.ok(p.last.row.feelslike_f > 90);
  assert.equal(p.future[1].row.feelslike_f,null);
  assert.equal(p.future[1].row.tmpf,44);
});

test('Seattle hourly taps use exact chances and switch periods at 4 PM and 10 PM', () => {
  const rain = todayRain(scope(15.1, {
    qpf_blocks: [block(10, 16, .06), block(16, 22, .11), block(22, 28, .24)]
  }), [report(14)]);
  const bars = blockHours(rain.rows, rain.blocks.map(b => ({
    start: new Date(b.from).toISOString(), end: new Date(Math.min(b.to, rain.end)).toISOString(), amount_in: b.amount,
  })));
  const lines = amountReadouts(rain.rows, bars, timezone, rain);
  assert.equal(lines[15], '3 PM · Forecast 60% chance\nNow-4 PM: 0.01" expected');
  assert.equal(lines[16], '4 PM · Forecast 64% chance\n4 PM-10 PM: 0.11" expected');
  assert.equal(lines[17], '5 PM · Forecast 68% chance\n4 PM-10 PM: 0.11" expected');
  assert.equal(lines[22], '10 PM · Forecast 88% chance\n10 PM-12 AM: 0.08" expected');
  assert.equal(lines[14], '2 PM · Measured 0.02"\n12 PM-3 PM: 0.02" total');
  assert.equal(amountReadouts(rain.rows, [], timezone, rain)[17], '5 PM · Forecast 68% chance');
});

test('past measured reports distinguish trace, dry and missing', () => {
  assert.equal(measuredAmount(9, .01), '9 AM · Measured 0.01"');
  assert.equal(measuredAmount(9, .0001), '9 AM · Measured Trace');
  assert.equal(measuredAmount(9, 0), '9 AM · Measured No precipitation');
  assert.equal(measuredAmount(9, null), '9 AM · No report');
});

test('tomorrow uses one native rain or snow period for each hour', () => {
  const bars = blockHours(hours, [block(16, 22, .2)]);
  assert.equal(amountReadouts(hours, bars, timezone)[17], '5 PM · Forecast 68% chance\n4 PM-10 PM: 0.20" expected');
  assert.equal(amountReadouts(hours, bars, timezone, undefined, true)[17], '5 PM · Forecast 68% chance\n4 PM-10 PM: 0.2" expected');
  assert.equal(amountReadouts(hours, bars, timezone)[22], '10 PM · Forecast 88% chance');
});

test('measured taps pair the hour with the plotted three-hour sum including trace and midnight', () => {
  const readings = [6, 7, 8, 9, 23].map((i, j) => ({ ...report(i), precip_in: [.01, 0, .01, .0001, .03][j] }));
  const rain = todayRain(scope(23.5), readings);
  const text = amountReadouts(rain.rows, [], timezone, rain);
  assert.equal(text[8], '8 AM · Measured 0.01"\n6 AM-9 AM: 0.02" total');
  assert.equal(text[7], '7 AM · Measured No precipitation\n6 AM-9 AM: 0.02" total');
  assert.equal(text[9], '9 AM · Measured Trace\n9 AM-12 PM: Trace total');
  assert.equal(text[23], '11 PM · Measured 0.03"\n9 PM-12 AM: 0.03" total');
});

test('hourly chance and strip retain peaks, valleys, zero and 100 without inventing missing values', () => {
  const probabilities = [0, 100, 12, 98, 37, 0, 0, 100, null, -1, 101];
  const day = scope(.1, { hours: probabilities.map((pop_pct, i) => ({ ...hours[i], pop_pct })) });
  const rain = todayRain(day, []);
  for (const [rows, today] of [[day.detail.rows, undefined], [rain.rows, rain]]) {
    const text = amountReadouts(rows, [], timezone, today);
    probabilities.forEach((p, i) => {
      const value = p != null && p >= 0 && p <= 100 ? p : null;
      assert.equal(rows[i].pop_pct, value);
      assert.ok(text[i].endsWith(value == null ? 'chance unavailable' : value + '% chance'));
    });
  }
});
