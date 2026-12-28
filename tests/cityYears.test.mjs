import test from 'node:test';
import assert from 'node:assert/strict';
import { score, scoreTitle, yearLabel, yearsIn, yearlyValues, getHistory, story } from '../src/utils/cityYears.ts';

const names = { a: 'Ann Arbor', b: 'Madison' };
const shown = value => ({ value, status:'shown' });
const data = {
  a:{ history_station:'USC00200230' }, b:{ history_station:'KMSN' },
  elements:[
    { element:'winter', a:shown(28), b:shown(23), sentence:'Winters in Ann Arbor are about 5 °F milder than in Madison.' },
    { element:'snow', a:shown(59.8), b:shown(48.9), sentence:'Ann Arbor gets about 11 inches more snow a season than Madison.' },
    { element:'summer', a:shown(73), b:shown(73.1), sentence:'Summers in Ann Arbor and Madison are about the same.' },
    { element:'rain', a:shown(39), b:shown(36.75) },
  ]
};

test('the averaging window is inclusive and snow and winter use season ending years', () => {
  assert.equal(yearsIn('1996–2025').length,30);
  assert.deepEqual(yearsIn('2023-2025'),[2023,2024,2025]);
  assert.equal(yearLabel(2000,'winter'),'1999–00');
  assert.equal(yearLabel(2025,'snow'),'2024–25');
  assert.equal(yearLabel(2025,'rain'),'2025');
});

test('match by year, exclude incomplete temperatures, preserve precipitation zeros and gaps', () => {
  const row = {year:2024,period:'winter',mean_temp_f:19,months_ok_temp:3,months_expected:3};
  const rows = [row,{...row,year:2022,months_ok_temp:2},{...row,period:'year',prcp_in:0}];
  assert.deepEqual(yearlyValues(rows,[2022,2023,2024],'winter'),[null,null,19]);
  assert.deepEqual(yearlyValues(rows,[2024],'rain'),[0]);
  assert.deepEqual(yearlyValues(rows,[2024],'snow'),[null]);
});

test('the denominator includes ties and excludes every unmatched year', () => {
  const pair = {a:[2,0,1,2,null,7], b:[1,0,2,null,4,3]};
  assert.deepEqual(score(pair),{a:2,b:1,tied:1,total:4});
  assert.equal(scoreTitle('snow',pair,names),'Snowier in Ann Arbor 2 of 4 seasons');
  assert.equal(scoreTitle('snow',{a:[1],b:[null]},names),'Snow by year');
});

test('combine live statements and switch to the nearly tied summers when snow is hidden', () => {
  assert.deepEqual(story(data,names),{title:'Ann Arbor is milder but snowier',
    sentence:'Its winters are about 5°F milder than those in Madison, and it gets about 11 inches more snow a season.'});
  const copy = structuredClone(data);
  copy.elements[1].b.status = 'hidden';
  assert.match(story(copy,names).sentence,/their summers are about the same/);
  assert.doesNotMatch(story(copy,names).title,/snow/);
  copy.elements[0].sentence='Winters in Ann Arbor and Madison are about the same.';
  assert.match(story(copy,names).title,/about the same/);
});

test('summary requests use history stations and explicit periods, skip hidden snow and isolate failures',async t=>{
  const seen = [];
  t.mock.method(globalThis,'fetch',async url=>{
    const params = new URL(url).searchParams;
    const {station,from,to,period} = Object.fromEntries(params);
    seen.push([station,period,from,to]);
    if (station==='KMSN' && period==='year') return new Response(null,{status:503});
    return Response.json({station_id:station,rows:[{year:2025,period,prcp_in:8,snow_in:4}]});
  });
  const copy = structuredClone(data);
  copy.elements[1].b.status='hidden';
  const {series,failed}=await getHistory('https://example.org',copy,[2024,2025],new AbortController().signal);
  assert.equal(seen.length,7);
  assert.ok(seen.every(([,p,f,t])=>f==='2024' && t==='2025' && ['winter','summer','snow_season','year'].includes(p)));
  assert.equal(failed,true);
  assert.deepEqual(series.rain.a,[null,8]);
  assert.deepEqual(series.rain.b,[null,null]);
  assert.deepEqual(series.snow.a,[null,4]);
  assert.deepEqual(series.snow.b,[null,null]);
});
