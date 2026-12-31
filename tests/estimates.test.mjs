import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportedTotal, rainSources, sources, official, rankValue, estimateTip } from '../src/utils/estimates.ts';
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
