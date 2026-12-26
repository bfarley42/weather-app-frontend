import test from 'node:test';
import assert from 'node:assert/strict';
import { recentSnowCard, todaySnowCard } from '../src/utils/snowSoFar.ts';
import { cumulativeSnowText, dailySnowPlots, snowBars, snowPlot, seasonTotal, snowTotalText } from '../src/utils/snowfall.ts';
import { precipLabel } from '../src/utils/historicalPrecipitation.ts';
import { sunshineHeadline } from '../src/utils/sunshineDisplay.ts';
import { daylightText } from '../src/utils/daylight.ts';

const end = '2026-12-24';
const first = '2026-12-11';
const row = { date: first, snowfall_in: null, snow_depth_in: null, source: 'station', trace: false };
const trace = { ...row, trace: true, snowfall_in: 0 };
const measured = { ...row, date: end, snowfall_in: 2.1 };

test('KDKB Dec 24 flurries have an outline and no invented accumulation', () => {
  const seen = new Set([end]);
  const card = recentSnowCard(end, [], seen, true, null, true);
  assert.equal(card.amount, 'Flurries seen, amount not measured');
  const plot = snowPlot(snowBars([], end).at(-1), true, true);
  assert.equal(plot.labelText, card.amount);
  assert.equal(plot.itemStyle.color, 'transparent');
  assert.equal(plot.value, .01);
  assert.equal(seasonTotal([], first, end), null);
});

test('Today and historical cards use the same inclusive 14 station dates', () => {
  for (const past of [true, false]) {
    const card = (days, dates=[]) => recentSnowCard(end, days, new Set(dates), past, null);
    assert.equal(card([]), null);
    assert.equal(card([{...row, snowfall_in:0, snow_depth_in:0}]), null);
    assert.equal(card([{...trace, date:'2026-12-10'}], ['2026-12-25']), null);
    for (const d of [trace, {...row, snowfall_in:.1}, {...row, snow_depth_in:.5}]) assert.ok(card([d]));
    assert.ok(card([], [first]));
    assert.equal(card([measured], [end]).amount, '2.1\u2033');
    assert.equal(card([{...trace,date:end}], [end]).amount, 'Trace');
  }
});

test('trace-only periods, mixed periods and zero bars keep drawing values out of totals', () => {
  const days = [trace, {...trace,date:'2026-12-12',snowfall_in:null}];
  assert.equal(seasonTotal(days, first, end), 0);
  assert.equal(snowTotalText(days, first, end), 'Trace');
  assert.equal(snowTotalText([...days,measured], first, end), '2.1"');
  const bars = snowBars(days,end);
  const light = snowPlot(bars[0],true);
  assert.equal(light.value,.01);
  assert.equal(light.labelText,'Trace');
  assert.notEqual(light.itemStyle.color,'transparent');
  assert.equal(snowPlot(bars[2],false).value,null);
  const [p] = dailySnowPlots([{obs_date:first,snow_in:0}], {snowfall:{days},seen:new Set()});
  assert.equal(p.value,.01);
  assert.equal(p.amount,0);
  assert.equal(cumulativeSnowText(0,[p]),'Trace');
  assert.equal(cumulativeSnowText(0,[snowPlot(bars[2],true)]),'Amount not measured');
  assert.equal(cumulativeSnowText(2.1,[p]),'2.10"');
});

test('a current estimate takes priority over the hourly-only message', () => {
  const e = {total_in:.6, day_complete:false, hours:[]};
  const live = todaySnowCard(null,null,e,true);
  const card = recentSnowCard(end, [], new Set([end]), false, live);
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
