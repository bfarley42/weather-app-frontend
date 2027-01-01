import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snowGaps, measuredPoint, historyNote, reportedTotal, rainSources, sources, official, rankValue, estimateTip } from '../src/utils/estimates.ts';
import { precipitationDisplay } from '../src/utils/historicalTileDetails.ts';

test('a dry day and a missing day stay distinct', () => {
  assert.equal(reportedTotal([null, undefined]), null);
  assert.equal(reportedTotal([0, null]), 0);
  assert.equal(reportedTotal([null, 1, 2]), 3);
});

test('daily total can be estimated without hourly verification', () => {
  const day = {coverage:{}, precip_unverified:null, precip_in:0.5};
  assert.equal(precipitationDisplay(day).text, '--');
  day.estimated = {rain:{method:'neighbor', text:'From next door'}};
  assert.equal(precipitationDisplay(day).text, '0.50"');
  assert.equal(sources([day, day], 'rain'), 'From next door');
  assert.equal(sources([day], 'high'), '');
  day.estimated.rain.method = 'low_gauge';
  day.precip_in = null;
  assert.equal(precipitationDisplay(day).text, '—');
});

test('hourly provenance appears once and is independent of interpolated hours', () => {
  const row = {precip_from:'Airport', estimated:true};
  assert.equal(rainSources([row,row,{}]), 'Airport');
  assert.equal(rainSources([{}]), undefined);
  assert.equal(estimateTip('<b>&'), '<br><small>&lt;b&gt;&amp;</small>');
});

test('estimates including zero cannot enter the standings', () => {
  assert.equal(rankValue(0, {}), 0);
  assert.equal(rankValue(null, {}), null);
  assert.equal(rankValue(10, {estimated_total:0}), null);
  assert.equal(rankValue(10, {estimated_text:'Estimate'}), null);
  assert.equal(official(10, {rain:{}}, 'precipitation'), false);
  assert.equal(official(10, {rain:{}}, 'high'), true);
  assert.equal(official(10, true, 'low'), false);
  assert.equal(official(null, undefined, 'low'), false);
});

test('Berlin keeps 8.4 inches and only adds estimates for uncovered dates', () => {
  const history = [14,15,16,17].map(d => ({date:'2026-12-'+d, estimated:{snow:{text:'Estimate'}}, snow_in:1}));
  const days = [
    {date:'2026-12-14', trace:true, snowfall_in:null},
    {date:'2026-12-15', trace:false, snowfall_in:0},
    {date:'2026-12-16', trace:false, snowfall_in:8.4},
  ];
  assert.deepEqual(snowGaps(days, history, '2026-12-14', '2026-12-16'), []);
  assert.deepEqual(snowGaps(days, history, '2026-12-14', '2026-12-17'), [history[3]]);
});

test('temperature markers consider only the measured field and skip gaps', () => {
  const days = [{estimated:{high:{}}},{estimated:{low:{}}},{},{}];
  assert.deepEqual(measuredPoint([100,70,70,null],days,'high','max'), {index:1,value:70});
  assert.deepEqual(measuredPoint([0,-10,12,null],days,'low','min'), {index:0,value:0});
  assert.deepEqual(measuredPoint([50,30,41,null],days,'avg','min'), {index:2,value:41});
  assert.equal(measuredPoint([100],days,'high','max'), undefined);
});

test('history messages are specific to the selected measure', () => {
  const notes = {rain:{text:'Four years of rain'},high:{text:'Only one high'}};
  assert.equal(historyNote(notes,'precipitation'), 'Four years of rain');
  assert.equal(historyNote(notes,'hottest'), 'Only one high');
  assert.equal(historyNote(notes,'snowfall'), undefined);
  assert.equal(historyNote(undefined,'coldest'), undefined);
});
