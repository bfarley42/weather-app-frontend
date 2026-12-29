import assert from 'node:assert/strict';
import test from 'node:test';
import { locationResults, locationLabel } from '../src/utils/locationResults.ts';

const city = { result_type:'city', station_id:'USC00200230', now_station:{station_id:'KARB'},
  selected_location:{kind:'city', id:'4984247', label:'Ann Arbor, MI'} };
const nearby = {result_type:'station', station_id:'USC00208972'};
test('city search preserves the first source pair and removes nearby station rows', () => {
  const rows = [city, {...city,station_id:'KARB'}, nearby];
  assert.deepEqual(locationResults(rows,'Ann Arbor'), [city]);
  assert.equal(locationLabel(city),'Ann Arbor, MI');
  assert.deepEqual(locationResults(rows,'Ann Arbor','city:4984247'), []);
});
test('distinct Madison identities survive, even with the same underlying station', () => {
  const rows = ['5261457','4074267'].map(id => ({...city,selected_location:{kind:'city',id,label:'Madison'}}));
  assert.deepEqual(locationResults(rows,'Madison'), rows);
});
test('ZIP, three and four letter airports and full station IDs', () => {
  const zip = {...city,result_type:'zipcode',selected_location:{kind:'zipcode',id:'48104',label:'Ann Arbor, MI 48104'}};
  assert.deepEqual(locationResults([zip,nearby],'48104'),[zip]);
  const airport = {...nearby,station_id:'KDTW'};
  for (const code of ['DTW',' kdtw ']) assert.deepEqual(locationResults([nearby,airport],code),[airport]);
  assert.deepEqual(locationResults([nearby],'USC00208972'),[nearby]);
});
