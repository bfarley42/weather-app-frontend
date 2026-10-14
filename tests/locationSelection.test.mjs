import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectSearchResult } from '../src/utils/locationSelection.ts';

const result = {result_type:'city', display_name:'Ann Arbor, MI', station_id:'KARB',
  station_name:'Ann Arbor Municipal', state:'MI', lat:42.22, lon:-83.74,
  selected_location:{kind:'city', id:'4984247', label:'Ann Arbor, MI', lat:42.28, lon:-83.73}};

test('city/ZIP identity travels with selected station without replacing its coordinates or ID', () => {
  for (const kind of ['city','zipcode']) {
    const selected=selectSearchResult({...result,result_type:kind,selected_location:{...result.selected_location,kind}});
    const navigated=structuredClone(selected);
    assert.deepEqual(navigated.selected_location, {...result.selected_location,kind});
    assert.equal(navigated.station_id,'KARB');
    assert.equal(navigated.lat,42.22);
  }
});

test('explicit station selection clears city context and remains exact', () => {
  const selected=selectSearchResult({...result,result_type:'station',station_id:'USC00200230'});
  assert.equal(selected.station_id,'USC00200230');
  assert.equal(selected.selected_location,null);
});

test('older server without location coordinates preserves label without inventing city coordinates', () => {
  const selected=selectSearchResult({...result,selected_location:undefined});
  assert.equal(selected.selected_location.label,'Ann Arbor, MI');
  assert.equal(selected.selected_location.lat,null);
});
