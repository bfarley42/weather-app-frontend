import test from 'node:test'
import assert from 'node:assert/strict'
import { comparisonChoices, comparisonLink, nearbyReading, placeFor } from '../src/utils/cityComparison.ts'
import { recordStarts } from '../src/utils/cityRecords.ts'
import { selectSearchResult } from '../src/utils/locationSelection.ts'

const city = (id, label, ready) => ({
  result_type:'city', station_id:'K' + id, station_name:label, display_name:label,
  selected_location:{ kind:'city', id, label }, ready_to_compare:ready
})
const nearest = { ...city('2','Springfield, OH',true), distance_mi:20 }
const blocked = { ...city('1','Sample City, OH',false),
  comparison_reason:'Only 8 years of readings.', nearest_ready_city:nearest }

test('comparison results show the reason and one selectable nearest ready city', () => {
  const choices = comparisonChoices([blocked, nearest, city('3','Other',false)],'')
  assert.deepEqual(choices.results,[nearest])
  assert.match(choices.reason,/Only 8 years/)
  assert.match(choices.hint,/20 mi/)
  assert.equal(placeFor(selectSearchResult(blocked)).ready_to_compare,false)
})

test('exclude the other side, unready suggestions and unflagged rows in a flagged response', () => {
  assert.deepEqual(comparisonChoices([blocked],'city:2').results,[])
  assert.deepEqual(comparisonChoices([{ ...blocked, nearest_ready_city:{...nearest,ready_to_compare:false} },city('3','Other')],'').results,[])
})

test('old feeds keep existing results and a ready first match stays first', () => {
  const old = [city('1','London')]
  assert.deepEqual(comparisonChoices(old,'').results,old)
  assert.deepEqual(comparisonChoices([nearest,blocked],'').results,[nearest])
  assert.equal(new URL(comparisonLink('https://example.org','city:1','city:2')).searchParams.get('compareVersion'),'2')
})

test('name the actual nearby rain station without losing distance or rewriting unrelated notes', () => {
  assert.equal(nearbyReading('rain','London State Fish Hatchery has 13 of 30 complete years, so this uses Springfield Water Treatment Plant, 20 miles away.'),
    'Rain measured at Springfield Water Treatment Plant, 20 miles away.')
  assert.equal(nearbyReading('winter','No station moves.'),'No station moves.')
})

test('daily evidence and complete seasons have separate start years, with real shared years only', () => {
  const station = start => ({ firstDay:'1960-01-01', rows:[
    {period:'year',year:1910,days_tmax:300,months_ok_prcp:12},
    {period:'year',year:start,days_tmax:22,months_ok_prcp:0},
    {period:'year',year:1992,days_tmax:360,months_ok_prcp:10},
    {period:'year',year:1994,prcp_in:0,months_ok_prcp:12},
    {period:'snow_season',year:1996,snow_in:0},
    {period:'winter',year:1993,months_expected:3,months_ok_temp:2,mean_temp_f:31},
    {period:'winter',year:1997,months_expected:3,months_ok_temp:3,mean_temp_f:28},
  ] })
  const starts = (m,shared=false)=>recordStarts({a:station(1978),b:station(1982)},m,'2027-01-01',shared)
  assert.deepEqual(starts('hottest'),{a:1978,b:1982})
  assert.equal(starts('hottest',true).a,1992)
  assert.equal(starts('precipitation').b,1992)
  assert.equal(starts('rain').a,1994)
  assert.equal(starts('winter').a,1996)
  assert.equal(starts('snow').a,1995)
  assert.equal(starts('coldest').a,null)
})

import { seriesStation } from '../src/utils/cityYears.ts'
test('yearly data follows the average, never a different local station', async t => {
  const station = r => seriesStation('', 'HOME', r, new AbortController().signal)
  assert.equal(await station({source:{kind:'nearby',station_id:'SOURCE'}}),'SOURCE')
  assert.equal(await station({source:{kind:'area'}}),null)
  const note = '13 years, so this uses Springfield Water Treatment Plant, 20 miles away.'
  const rows = [{station_name:'SPRINGFIELD WATER TREATMENT PLANT',station_id:'USC00337935'}]
  t.mock.method(globalThis,'fetch',async()=>Response.json(rows))
  assert.equal(await station({note}),'USC00337935')
  rows.push({...rows[0],station_id:'OTHER'})
  assert.equal(await station({note}),null)
})

import { getHistory } from '../src/utils/cityYears.ts'
import { headline } from '../src/utils/cityComparison.ts'
test('Census towns keep signed city IDs',()=>{
  assert.equal(placeFor(selectSearchResult(city('-123','Town',true))).key,'city:-123')
})
test('Embedded older winters preserve gaps and measured zero without joining different records',async()=>{
  const a={status:'shown',value:1,yearly:[{year:1980,value:0},{year:1982,value:2}]}
  const item={element:'snow',a,b:{...a,yearly:[]},difference:null,sentence:'Invalid winner'}
  const result=await getHistory('',{elements:[item]},[2025,2026],new AbortController().signal)
  assert.equal(result.failed,false)
  assert.deepEqual(result.axes.snow,[1980,1981,1982])
  assert.deepEqual(result.series.snow,{a:[0,null,2],b:[null,null,null]})
  assert.equal(headline(item),null)
})
