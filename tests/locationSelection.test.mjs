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

import { currentSummaryPath, hourlyStationId, nowStationLabel } from '../src/utils/locationSelection.ts';

const kdkb = { station_id: 'KDKB', name: 'DE KALB TAYLOR MUNICIPAL AP', distance_mi: 3.5 };

test('city/ZIP now station travels with the selection; an explicit station has none', () => {
  const dekalb = { ...result, station_id: 'USC00112223', station_name: 'DEKALB', now_station: kdkb };
  assert.deepEqual(selectSearchResult(dekalb).now_station, kdkb);
  assert.equal(selectSearchResult(dekalb).station_id, 'USC00112223');
  assert.equal(selectSearchResult({ ...dekalb, result_type: 'station' }).now_station, null);
  assert.equal(selectSearchResult(result).now_station, null);           // older server: no field
});

test('Today reads hourly data from the now station; past days and plain stations do not', () => {
  assert.equal(hourlyStationId('USC00112223', kdkb, false), 'KDKB');
  assert.equal(hourlyStationId('USC00112223', kdkb, true), 'USC00112223');
  assert.equal(hourlyStationId('KARB', null, false), 'KARB');
  assert.equal(hourlyStationId('KARB', undefined, false), 'KARB');
});

test('current-summary asks for the now station only when it differs', () => {
  assert.equal(currentSummaryPath('USC00112223', 'KDKB'), '/api/stations/USC00112223/current-summary?now_station=KDKB');
  assert.equal(currentSummaryPath('KARB', 'KARB'), '/api/stations/KARB/current-summary');
});

test('now station label', () => {
  assert.equal(nowStationLabel(kdkb), 'Now: De Kalb Taylor Municipal AP (KDKB) · 3.5 mi');
  assert.equal(nowStationLabel({ station_id: 'KDKB', name: null, distance_mi: null }), 'Now: KDKB');
  assert.equal(nowStationLabel(null), null);
});
