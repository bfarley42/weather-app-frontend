import test from 'node:test';
import assert from 'node:assert/strict';
import { selectDaylight, daylightText, daylightPlot, initialSunshineHour } from '../src/utils/daylight.ts';
import { hourlyNotice } from '../src/utils/hourlyNotice.ts';

const iso = i => new Date(Date.UTC(2026, 5, 21, i)).toISOString();
const day = {
  method: 'daylight_v1', station_id: 'PANC', timezone: 'UTC', local_date: '2026-06-21',
  cutoff_utc: iso(24), daylight_intervals_utc: [[iso(5), iso(7)]],
  daylight_hours: 2, eligible_daylight_hours: 2, observed_daylight_hours: 2,
  estimated_sunshine_hours: 1.10, sunshine_pct: 55, status: 'complete',
  hours: Array.from({length:24}, (_,i) => ({
    start_utc: iso(i), end_utc: iso(i+1), local_start: iso(i),
    status: [5,6].includes(i) ? 'observed' : 'night', sky: 'SCT', factor: .55,
    sunshine_hours: [5,6].includes(i) ? .55 : 0, daylight_hours: [5,6].includes(i) ? 1 : 0,
  })),
};
const select = d => selectDaylight(d, day.station_id, day.local_date);
const view = patch => daylightText(select({...day, ...patch}), true, Date.parse(iso(3)));

test('complete uses API total, percentage and hourly contributions', () => {
  assert.equal(view({}).total.toFixed(2), '1.10');
  assert.equal(view({}).note, '55.0% of 2.00 daylight hours');
  assert.equal(daylightPlot(day).hours.reduce((n,h) => n+h.sunshine_hours,0), view({}).total);
  assert.doesNotMatch(view({sunshine_pct:null}).note, /%/);
  assert.match(view({sunshine_pct:0,estimated_sunshine_hours:0}).note, /^0.0%/);
});

test('complete so far uses eligible daylight and station cutoff', () => {
  const t = view({status:'complete_so_far', timezone:'America/Anchorage', cutoff_utc:iso(20),
    daylight_intervals_utc:[[iso(19),iso(21)]], eligible_daylight_hours:1});
  assert.match(t.note, /1.00 daylight hours so far/);
  assert.equal(t.cutoff, 'Through 12:00 PM');
});
test('partial coverage stays distinct from possible daylight and never implies a percentage', () => {
  const t = view({status:'partial', observed_daylight_hours:1, eligible_daylight_hours:15.2605, estimated_sunshine_hours:.25});
  assert.equal(t.note, '1.00 of 15.26 daylight hours covered');
  assert.equal(t.total, .25);
  assert.doesNotMatch(t.detail, /%/);
});
test('pending, no reports, night and unavailable have no estimate or percentage', () => {
  for (const [status, expected] of [['pending',/Sunrise/], ['no_observations',/No usable/],
    ['no_daylight',/Polar night/], ['unavailable',/unavailable/]]) {
    const t = view({status, estimated_sunshine_hours:null, sunshine_pct:null, observed_daylight_hours:null, daylight_intervals_utc:status==='pending'?day.daylight_intervals_utc:status==='unavailable'?null:[]});
    assert.match(t.note,expected);
    assert.equal(t.total,null);
    assert.doesNotMatch(t.detail,/%/);
  }
  assert.equal(daylightText({...day,status:'pending'},true,Date.parse(iso(5))+1).note,'First hour in progress');
});
test('midnight sun uses interval bounds, no fake sunrise or sunset', () => {
  const t = view({daylight_intervals_utc:[[iso(0),iso(24)]]});
  assert.match(t.interval,/Midnight sun/);
  assert.doesNotMatch(t.interval,/Sunrise|Sunset/);
});
test('legacy and mismatched rows do not select daylight', () => {
  for (const d of [null,undefined,{}, {...day,station_id:'PASI'}, {...day,local_date:'2025-12-21'}, {...day,hours:[{}]}])
    assert.equal(select(d),null);
  assert.doesNotMatch(hourlyNotice(0,null,null,undefined,'UTC',{window_local:'08:00-18:00',window_end_hour:10,sky_hours:1},true),/sunshine/);
});
test('clipping and valid zero versus missing or pending', () => {
  const hours = structuredClone(day.hours);
  Object.assign(hours[5], {factor:0,sunshine_hours:0});
  hours[6].status='missing';
  hours[7].status='pending';
  const p = daylightPlot({...day,hours,daylight_intervals_utc:[[iso(5).replace(':00:',':45:'),iso(8)]]});
  assert.equal(p.hours[5].segments[0].width,25);
  assert.match(p.hours[5].info,/no sun/);
  assert.match(p.hours[6].info,/No sky report/);
  assert.match(p.hours[7].info,/Pending/);
});
test('fall back keeps both 01:00 observations with their offsets', () => {
  const utc = i => new Date(Date.UTC(2026,10,1,i+4)).toISOString();
  const hours = Array.from({length:25},(_,i)=>({...day.hours[0],start_utc:utc(i),end_utc:utc(i+1),
    local_start:'2026-11-01T'+String(i<2?i:i-1).padStart(2,'0')+':00:00'+(i<2?'-04:00':'-05:00')}));
  const p = daylightPlot({...day,hours,timezone:'America/Detroit'});
  assert.equal(p.hours.length,25);
  assert.equal(p.hours[1].label,'1:00 AM UTC-04:00');
  assert.equal(p.hours[2].label,'1:00 AM UTC-05:00');
});

test('Today cutoff stops at station sunset, even on the next UTC date', () => {
  const station = { ...day, timezone: 'America/Los_Angeles',
    daylight_intervals_utc: [[iso(13), iso(27)]] };
  const cutoff = (offset, today = true) => daylightText({
    ...station, cutoff_utc: new Date(Date.parse(iso(27)) + offset).toISOString(),
  }, today, Date.parse(iso(29))).cutoff;
  assert.equal(cutoff(-60000), 'Through 7:59 PM');
  assert.equal(cutoff(0), '');
  assert.equal(cutoff(60000), '');
  assert.equal(cutoff(-60000, false), '');
});

test('station hours use plain sky, whole sunshine minutes and no codes', () => {
  const describe = (i, patch) => {
    const hours = structuredClone(day.hours);
    Object.assign(hours[i], day.hours[5], { start_utc: iso(i), end_utc: iso(i+1), local_start: iso(i) }, patch);
    return daylightPlot({...day, hours}).hours[i].info;
  };
  assert.equal(describe(16, {sky:'OVC', factor:.005, sunshine_hours:.005}), '4 PM · Overcast · less than 1 min of sun');
  assert.equal(describe(13, {}), '1 PM · Partly cloudy · 33 min of sun');
  assert.equal(describe(20, {status:'night'}), '8 PM · Night');
  for (const patch of [{status:'missing'}, {sky:null}])
    assert.equal(describe(10, patch), '10 AM · No sky report');
  for (const [sky, name] of [['CLR','Clear'],['FEW','Mostly clear'],['BKN','Mostly cloudy']])
    assert.equal(describe(12, {sky, sunshine_hours:0}), '12 PM · ' + name + ' · no sun');
});

test('past days select actual sunshine, with local noon breaking ties', () => {
  const hours = structuredClone(day.hours);
  for (let i=8; i<=17; i++) Object.assign(hours[i], {status:'observed', daylight_hours:1, sunshine_hours:.2});
  hours[5].status = hours[6].status = 'night';
  assert.equal(initialSunshineHour(hours, true), hours[12]);
  Object.assign(hours[17], {factor:1, sunshine_hours:.1});
  hours[11].sunshine_hours = .201;
  assert.equal(initialSunshineHour(hours, true), hours[11]);
  assert.equal(initialSunshineHour(hours, false), hours[17]);
  hours.forEach(h => { if (h.status === 'observed') h.status = 'missing'; });
  assert.equal(initialSunshineHour(hours, true), hours[12]);
});

test('sunset at 5:06 PM sits just past the 5 PM tick', () => {
  const plot = daylightPlot({...day, daylight_intervals_utc:[[iso(8), iso(17).replace(':00:', ':06:')]]});
  assert.equal(plot.hours[17].tick, true);
  assert.equal(plot.hours[16].tick, false);
  assert.ok(Math.abs(plot.edges[1] - 100 * 17.1 / 24) < 1e-9);
});

test('summary rounds only the displayed numbers', () => {
  const t = view({sunshine_pct:89.24, eligible_daylight_hours:9.08, estimated_sunshine_hours:8.162});
  assert.equal(t.note, '89.2% of 9.08 daylight hours');
  assert.equal(t.total, 8.162);
  assert.equal(view({sunshine_pct:3.87, eligible_daylight_hours:9.1}).note, '3.9% of 9.10 daylight hours');
});
