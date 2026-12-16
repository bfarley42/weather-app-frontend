import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historicalCondition,parseConditions,conditionTimeline,conditionBreakdown,conditionPrecipitation,historicalNarrative} from '../src/utils/historicalConditions.ts';
const date='2026-10-09';const row=(hour,extra={})=>({ts_local:date+'T'+String(hour).padStart(2,'0')+':00:00',skyc1:'CLR',...extra});
test('specific precipitation precedes generic rain and sky',()=>{assert.equal(historicalCondition('OVC','FZRA'),'Freezing Rain');assert.equal(historicalCondition('CLR','FZDZ'),'Freezing Drizzle');assert.equal(historicalCondition('OVC','-RA'),'Light Rain');assert.equal(historicalCondition('CLR','TSRA'),'Thunderstorm');});
test('missing and unrecognized classifications stay Unknown',()=>{assert.equal(historicalCondition(null,null),'Unknown');assert.equal(historicalCondition('ZZZ',null),'Unknown');assert.equal(historicalCondition('CLR','ZZZ'),'Unknown');});
test('missing hours are explicit and observed timestamps are preserved',()=>{const rows=parseConditions([row(3,{ts_local:date+'T03:17:00'})],date);const slots=conditionTimeline(rows,date);assert.equal(slots.length,24);assert.equal(slots[0].missing,true);assert.equal(slots[3].ts_local,date+'T03:17:00');assert.equal('missing' in slots[3],false);});
test('breakdown excludes Unknown and counts samples only',()=>{const rows=parseConditions([row(1),row(2,{skyc1:'OVC'}),row(3,{skyc1:null})],date);assert.deepEqual(conditionBreakdown(rows).map(v=>[v.condition,v.count,v.percentage]),[['Clear',1,50],['Overcast',1,50]]);assert.deepEqual(conditionBreakdown(parseConditions([row(0,{skyc1:null})],date)),[]);});
test('null readings and observed zeros stay distinct',()=>{const rows=parseConditions([row(0),row(1,{tmpf:0,avg_wspd_mph:0,precip_in:0})],date);assert.equal(rows[0].tmpf,null);assert.equal(rows[1].tmpf,0);assert.equal(conditionPrecipitation([rows[0]]).amount,null);assert.equal(conditionPrecipitation([rows[1]]).amount,0);});
test('Trace sentinel never contributes a measured amount',()=>{const rows=parseConditions([row(0,{precip_in:0.0001}),row(1,{precip_in:0.1}),row(2,{precip_in:null})],date);assert.deepEqual(conditionPrecipitation(rows),{amount:0.1,trace:true,count:2});assert.equal(conditionPrecipitation(rows.slice(0,1)).amount,0);});
test('wrong dates and invalid responses are rejected',()=>{assert.throws(()=>parseConditions([row(0,{ts_local:'2026-10-10T00:00:00'})],date));assert.throws(()=>parseConditions([row(0,{ts_local:date+'T25:00:00'})],date));assert.throws(()=>parseConditions({},date));assert.throws(()=>parseConditions([row(0,{tmpf:'70'})],date));});
test('narrative makes no invented wind or precipitation claims',()=>{const text=historicalNarrative(parseConditions([row(0,{skyc1:null})],date));assert.match(text,/unclassified/);assert.match(text,/do not establish continuous/);assert.doesNotMatch(text,/averaged|inches/);});

test('brief uses dominant observations, temperature range and a recorded gust without transitions', () => {
  const text = historicalNarrative(parseConditions([row(0,{tmpf:42,skyc1:'OVC'}),row(1,{tmpf:55,skyc1:'OVC',max_gust_mph:32}),row(2,{tmpf:50,skyc1:'CLR'})],date));
  assert.match(text,/predominantly overcast/);
  assert.match(text,/42.*55/);
  assert.match(text,/recorded gust reached 32 mph/);
  assert.ok(text.split(/\s+/).length >= 20 && text.split(/\s+/).length <= 30);
  assert.doesNotMatch(text,/began|ended|changed|cleared/);
});

test('brief preserves Trace and qualifies partial precipitation as an observed sum', () => {
  const text=historicalNarrative(parseConditions([row(3,{tmpf:45,precip_in:0.0001}),row(5,{tmpf:50,precip_in:0.1})],date));
  assert.match(text,/Observed precipitation summed to 0.10 inches, plus Trace/);
  assert.doesNotMatch(text,/daily total|0.1001/);
});

 test('day/night uses historical station clock with exact sunrise/sunset',async()=>{const {conditionIsDay}=await import('../src/utils/historicalConditions.ts');const rise='2026-10-09T06:57:45-05:00',set='2026-10-09T18:19:25-05:00';assert.equal(conditionIsDay('2026-10-09T06:57:44','America/Chicago',rise,set),false);assert.equal(conditionIsDay('2026-10-09T06:57:45','America/Chicago',rise,set),true);assert.equal(conditionIsDay('2026-10-09T18:19:25','America/Chicago',rise,set),false);assert.equal(conditionIsDay('2026-10-09T12:00:00','America/Chicago',null,null),null);});

test('fall-back day has 25 slots and both 01:00 observations keep their own UTC hour', async () => {
  const {conditionTimeline, conditionHourCoverage, dayHourSlots} = await import('../src/utils/historicalConditions.ts');
  const day = '2026-11-01', tz = 'America/New_York';
  const obs = (local, utc, extra = {}) => ({ts_local: day + 'T' + local, ts_utc: utc, skyc1: 'CLR', ...extra});
  // API order is by ts_utc; give the EST 01:00 row first to prove ts_utc decides the slot.
  const rows = parseConditions([obs('01:00:00', '2026-11-01T06:00:00+00:00', {skyc1: 'OVC'}), obs('00:00:00', '2026-11-01T04:00:00+00:00'), obs('01:00:00', '2026-11-01T05:00:00+00:00')], day);
  assert.deepEqual(dayHourSlots(day, {timezone: tz}).map(s => s.clock).slice(0, 4), ['00', '01', '01', '02']);
  const slots = conditionTimeline(rows, day, {timezone: tz, calendarDayHours: 25});
  assert.equal(slots.length, 25);
  assert.equal(slots[1].skyc1, 'CLR'); assert.equal(slots[1].ts_utc, '2026-11-01T05:00:00+00:00');
  assert.equal(slots[2].skyc1, 'OVC'); assert.equal(slots[2].ts_utc, '2026-11-01T06:00:00+00:00');
  assert.equal(slots[24].ts_local, day + 'T23:00:00'); assert.equal(slots[24].missing, true);
  assert.equal(new Set(slots.filter(s => s.missing).map(s => s.slot)).size, 22);
  assert.deepEqual(conditionHourCoverage(rows, day, {timezone: tz}), {observed: 3, total: 25, missing: 22});
  // A lone second 01:00 (EST) leaves the first 01:00 (EDT) slot missing.
  const lone = conditionTimeline(parseConditions([obs('01:00:00', '2026-11-01T06:00:00')], day), day, {timezone: tz});
  assert.equal(lone[1].missing, true); assert.equal(lone[2].ts_utc, '2026-11-01T06:00:00');
});

test('spring-forward day has 23 slots with no 02:00 and nothing is dropped', async () => {
  const {conditionTimeline, conditionHourCoverage, dayHourSlots} = await import('../src/utils/historicalConditions.ts');
  const day = '2026-03-08', tz = 'America/Chicago';
  const clocks = dayHourSlots(day, {timezone: tz}).map(s => s.clock);
  assert.equal(clocks.length, 23); assert.ok(!clocks.includes('02')); assert.deepEqual(clocks.slice(0, 3), ['00', '01', '03']);
  const all = Array.from({length: 24}, (_, h) => h).filter(h => h !== 2).map(h => ({ts_local: day + 'T' + String(h).padStart(2, '0') + ':53:00', skyc1: 'FEW'}));
  const rows = parseConditions(all, day);
  const slots = conditionTimeline(rows, day, {timezone: tz});
  assert.equal(slots.length, 23); assert.equal(slots.filter(s => s.missing).length, 0);
  assert.deepEqual(conditionHourCoverage(rows, day, {timezone: tz}), {observed: 23, total: 23, missing: 0});
  // An impossible 02:xx row is shown with the 01:00 slot rather than discarded.
  const odd = conditionTimeline(parseConditions([{ts_local: day + 'T02:10:00', skyc1: 'CLR'}], day), day, {timezone: tz});
  assert.equal(odd.length, 23); assert.equal(odd[1].ts_local, day + 'T02:10:00');
});

test('calendar_day_hours alone gives 23/25 slots and plain days stay 24', async () => {
  const {conditionTimeline, dayHourSlots} = await import('../src/utils/historicalConditions.ts');
  assert.deepEqual(dayHourSlots('2026-11-01', {calendarDayHours: 25}).map(s => s.clock).slice(0, 4), ['00', '01', '01', '02']);
  assert.ok(!dayHourSlots('2026-03-08', {calendarDayHours: 23}).some(s => s.clock === '02'));
  assert.equal(dayHourSlots('2026-03-08', {calendarDayHours: 23}).length, 23);
  assert.equal(conditionTimeline([], date, {timezone: 'America/Chicago', calendarDayHours: 24}).length, 24);
  assert.equal(conditionTimeline([], '2026-11-01', {timezone: 'America/Phoenix'}).length, 24);
});

test('repeated fall-back hour is tagged EDT then EST; other hours have no zone tag', async () => {
  const {conditionTimeline} = await import('../src/utils/historicalConditions.ts');
  const day = '2026-11-01';
  const rows = parseConditions([{ts_local: day + 'T01:00:00', ts_utc: '2026-11-01T05:00:00+00:00', skyc1: 'CLR'}], day);
  const slots = conditionTimeline(rows, day, {timezone: 'America/New_York'});
  assert.equal(slots[1].clockZone, 'EDT'); assert.equal(slots[1].missing, undefined);
  assert.equal(slots[2].clockZone, 'EST'); assert.equal(slots[2].missing, true);
  assert.equal(slots.filter(s => s.clockZone).length, 2);
  assert.equal(rows[0].clockZone, undefined, 'input rows are not mutated');
  assert.equal(conditionTimeline([], day, {timezone: 'America/Anchorage'})[2].clockZone, 'AKST');
  assert.equal(conditionTimeline([], '2026-03-08', {timezone: 'America/New_York'}).some(s => s.clockZone), false);
});
