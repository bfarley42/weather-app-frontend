import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getConditionStyle, timelineConditionColor } from '../src/utils/conditionPresentation.ts';

test('freezing rain uses its cyan palette ahead of generic rain, retaining thunder priority', () => {
  assert.equal(getConditionStyle('OVC','FZRA',false).color,'#06b6d4');
  assert.equal(getConditionStyle('OVC','-FZRA',true).colorDark,'#22d3ee');
  assert.equal(getConditionStyle('OVC','RA',false).color,'#3b82f6');
  assert.equal(getConditionStyle('OVC','TSFZRA',false).color,'#6366f1');
});

test('only established nighttime changes Clear and Mostly Clear; rain and unknown daylight stay unchanged', () => {
  for (const dark of [false,true]) {
    const clear=getConditionStyle('CLR',null,dark);
    const fallback=dark?clear.colorDark:clear.color;
    assert.equal(timelineConditionColor('Clear',fallback,dark,null),fallback);
    assert.equal(timelineConditionColor('Clear',fallback,dark,true),fallback);
    const night=timelineConditionColor('Clear',fallback,dark,false);
    assert.notEqual(night,fallback);
    assert.notEqual(night,timelineConditionColor('Mostly Clear',fallback,dark,false));
    assert.equal(timelineConditionColor('Rain','#3b82f6',dark,false),'#3b82f6');
  }
});
