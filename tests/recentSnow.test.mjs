import { dailyRainPlots } from '../src/utils/historicalPrecipitation.ts';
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
    assert.equal(card([{...measured,source:'nohrsc'}]), null);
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
