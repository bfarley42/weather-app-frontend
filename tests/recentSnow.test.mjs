import { dailyRainPlots } from '../src/utils/historicalPrecipitation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { recentSnowCard, todaySnowCard } from '../src/utils/snowSoFar.ts';
import { sourceLabel, cumulativeSnowText, dailySnowPlots, snowBars, snowPlot, seasonTotal, snowTotalText } from '../src/utils/snowfall.ts';
import { precipLabel } from '../src/utils/historicalPrecipitation.ts';
import { sunshineHeadline } from '../src/utils/sunshineDisplay.ts';
import { daylightText } from '../src/utils/daylight.ts';

const end = '2026-12-24';
const first = '2026-12-11';
const row = { date: first, snowfall_in: null, snow_depth_in: null, source: 'station', trace: false };
const trace = { ...row, trace: true, snowfall_in: 0 };
const measured = { ...row, date: end, snowfall_in: 2.1 };

test('KDKB Dec 24 flurries alone produce no snow card or bar', () => {
  const live = todaySnowCard(null, null, {total_in:0, hours:[{snow_coded:true}], snowing_now:true});
  assert.equal(live, null);
  assert.equal(recentSnowCard(end, [], true, null), null);
  assert.equal(recentSnowCard(end, [], false, live), null);
  const missing = snowBars([], end).at(-1);
  assert.equal(missing.inches, null);
  assert.equal(snowPlot(missing).value, null);
  assert.equal(snowPlot(missing).labelText, 'No report');
  assert.equal(snowPlot(missing, true).labelText, 'Not reported yet');
  assert.equal(snowPlot({...missing,inches:0}).labelText, '0.0"');
  assert.equal(seasonTotal([], first, end), null);
});

test('Today and historical cards use the same inclusive 14 station dates', () => {
  for (const past of [true, false]) {
    const card = days => recentSnowCard(end, days, past, null);
    assert.equal(card([]), null);
    assert.equal(card([{...row, snowfall_in:0, snow_depth_in:0}]), null);
    assert.equal(card([{...trace, date:'2026-12-10'}, {...trace,date:'2026-12-25'}]), null);
    for (const d of [trace, {...row, snowfall_in:.1}, {...row, snow_depth_in:.5}])
      assert.equal(card([d]).amount, past ? 'No report' : 'Not reported yet');
    assert.equal(card([measured]).amount, '2.1\u2033');
    assert.equal(card([{...trace,date:end}]).amount, 'Trace');
    assert.equal(card([{...measured,source:'nohrsc'}]).tag, 'est.');
    assert.equal(card([trace, {...measured,source:'nohrsc'}]).tag, 'est.');
  }
});

test('history separates dry, trace, measured and missing rain without adding artificial amounts', () => {
  const bars = dailyRainPlots([0, .0001, .04, null, 0].map((prcp_in,i) => ({obs_date:String(i),prcp_in})), new Set(['0','2']));
  assert.deepEqual(bars.map(b => b.value), [0,0,.04,null,null]);
  assert.deepEqual(bars.map(b => b.labelText), ['Trace','Trace','0.04"','No report','0.00"']);
  assert.equal(bars.reduce((sum,b) => sum + b.amount,0),.04);
});

test('trace-only periods, mixed periods and zero bars keep drawing values out of totals', () => {
  const days = [trace, {...trace,date:'2026-12-12',snowfall_in:null}];
  assert.equal(seasonTotal(days, first, end), 0);
  assert.equal(snowTotalText(days, first, end), 'Trace');
  assert.equal(snowTotalText([...days,measured], first, end), '2.1"');
  const bars = snowBars(days,end);
  const light = snowPlot(bars[0]);
  assert.equal(light.value,0);
  assert.equal(light.labelText,'Trace');
  assert.notEqual(light.itemStyle.color,'transparent');
  assert.equal(snowPlot(bars[2],false).value,null);
  const [p] = dailySnowPlots([{obs_date:first,snow_in:0}], {snowfall:{days}});
  assert.equal(p.value,0);
  assert.equal(p.amount,0);
  assert.equal(cumulativeSnowText(0,[p]),'Trace');
  assert.equal(cumulativeSnowText(0,[{trace:false,amount:null}]),'No report');
  assert.equal(cumulativeSnowText(2.1,[p]),'2.10"');
});

test('current estimates remain labeled on eligible cards', () => {
  const e = {total_in:.6, day_complete:false, hours:[]};
  const live = todaySnowCard(null,null,e);
  assert.equal(recentSnowCard(end, [], false, live), null);
  const card = recentSnowCard(end, [trace], false, live);
  assert.equal(card.estimate,e);
  assert.equal(card.tag,'est.');
});

test('small cards use minutes, whole percent, trace and hundredths', () => {
  assert.deepEqual(sunshineHeadline(.02), {value:'1',unit:'min'});
  const sun = daylightText({status:'complete', timezone:'UTC', hours:[], sunshine_pct:3.87,
    eligible_daylight_hours:9.1, estimated_sunshine_hours:.35}, false,0);
  assert.equal(sun.detail, '4%');
  assert.equal(sun.note, '3.9% of 9.10 daylight hours');
  assert.equal(precipLabel(0,true),'Trace');
  assert.equal(precipLabel(.0001),'Trace');
  assert.equal(precipLabel(.12,true),'0.12"');
  assert.equal(precipLabel(0),'0.00"');
  assert.equal(precipLabel(null),'--');
});

test('Berlin analysis applies to December 16 only, whether Today, Yesterday or older', () => {
  const storm = { ...row, date:'2026-12-16', source:'nohrsc', snowfall_in:8.4, snow_depth_in:0 };
  const days = [storm];
  for (const historical of [true, false]) {
    const card = recentSnowCard(storm.date, days, historical, null);
    assert.equal(card.amount, '8.4″');
    assert.equal(card.tag, 'est.');
    assert.equal(card.stored.source, 'nohrsc');
    assert.equal(recentSnowCard('2026-12-15', days, historical, null), null);
    assert.equal(recentSnowCard('2026-12-17', days, historical, todaySnowCard(storm, null, null)), null);
    const depth = {...storm, date:'2026-12-17', snowfall_in:0, snow_depth_in:5};
    assert.equal(recentSnowCard(depth.date, [storm, depth], historical, null).tag, '5″ on ground');
  }
  assert.equal(recentSnowCard(storm.date,[{...storm,snowfall_in:.09}],true,null),null);
  assert.equal(recentSnowCard(storm.date,[{...storm,snowfall_in:.1}],true,null).amount,'0.1″');
});

test('a station zero beats NOAA even with an active snow window', () => {
  const zero = {...measured, snowfall_in:0, nohrsc_in:8.4};
  const analysis = {...measured, source:'nohrsc', snowfall_in:8.4};
  const live = todaySnowCard(null, null, {date:end, total_in:8.4, nohrsc_in:8.4, day_complete:false});
  assert.equal(recentSnowCard(end, [], false, live).tag, 'est.');
  assert.equal(recentSnowCard(end, [analysis, zero], false, live), null);
  for (const historical of [true, false]) {
    const card = recentSnowCard(end, [trace, analysis, zero], historical, live);
    assert.equal(card.amount, '0.0″');
    assert.equal(card.tag, null);
    assert.equal(card.stored, zero);
  }
});

test('weather codes, forecasts and yesterday’s analysis alone cannot open Today', () => {
  const live = todaySnowCard(null, null, {date:end,total_in:0.3,nohrsc_in:0,day_complete:false,snowing_now:true});
  assert.equal(recentSnowCard(end,[{...row,date:end,forecast_snow_in:12}],false,live),null);
  assert.equal(recentSnowCard(end,[{...row,source:'nohrsc',snowfall_in:7}],false,live),null);
});

test('Ann Arbor’s first observer-only snow opens exactly 14 days without a trace or depth', () => {
  const day = { ...row, date:'2026-12-14', source:'observers', snowfall_in:3.4, snow_depth_in:0,
    observers:[...Array(5).fill({status:'used'}), {status:'partial'}] };
  for (const historical of [true, false]) {
    const card = recentSnowCard(day.date, [day], historical, null);
    assert.equal(card.amount, '3.4″');
    assert.equal(card.tag, 'est.');
    assert.equal(sourceLabel(card.stored), 'From 5 nearby observers');
    assert.ok(recentSnowCard('2026-12-27', [day], historical, null));
    assert.equal(recentSnowCard('2026-12-28', [day], historical, null), null);
    assert.equal(recentSnowCard('2026-12-13', [day], historical, null), null);
  }
});

test('observer estimates need a tenth of an inch, and a warm city stays clear', () => {
  const day = { ...row, source:'observers', snowfall_in:0.1, snow_depth_in:0 };
  assert.equal(recentSnowCard(first, [day], true, null).amount, '0.1″');
  for (const snowfall_in of [0.09, 0, null]) {
    const warm = [{ ...day, snowfall_in }];
    assert.equal(recentSnowCard(first, warm, true, null), null);
    assert.equal(recentSnowCard(end, warm, false, null), null);
  }
});

test('a station report overrides nearby observers, including zero on an earlier date', () => {
  const nearby = { ...row, source:'observers', snowfall_in:3.4 };
  const zero = { ...row, snowfall_in:0 };
  assert.equal(recentSnowCard(first, [nearby,zero], true, null), null);
  assert.equal(recentSnowCard(end, [nearby,zero], true, null), null);
  const card = recentSnowCard(first, [nearby,{...zero,snowfall_in:1}], true, null);
  assert.equal(card.amount, '1.0″');
  assert.equal(card.tag, null);
});
