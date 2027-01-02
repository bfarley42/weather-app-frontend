import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectSearchResult, placeSource, stationCaption, stationCredit } from '../src/utils/locationSelection.ts';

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

test('city, ZIP and explicit station keep their API-supplied current station', () => {
  const dekalb = { ...result, station_id: 'USC00112223', station_name: 'DEKALB', now_station: kdkb };
  assert.deepEqual(selectSearchResult(dekalb).now_station, kdkb);
  assert.equal(selectSearchResult(dekalb).station_id, 'USC00112223');
  const selected = selectSearchResult({ ...dekalb, result_type: 'station', history_only:true, complete_station:kdkb });
  assert.deepEqual(selected.now_station, kdkb);
  assert.equal(selected.history_only, true);
  assert.deepEqual(selected.complete_station, kdkb);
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


test('city and ZIP retain different headings and distances at the same station', () => {
  const dc = { ...result, station_id: 'KDCA', station_name: 'WASHINGTON REAGAN NATIONAL AIRPORT',
    selected_location: null, display_name: 'Washington, DC', distance_mi: 8 };
  const city = selectSearchResult(dc);
  const zip = selectSearchResult({ ...dc, result_type: 'zipcode', display_name: 'Arlington, VA 22201', distance_mi: 4.19 });
  assert.equal(city.place.label, 'Washington, DC');
  assert.equal(zip.place.label, 'Arlington, VA 22201');
  assert.equal(placeSource(city.place, city.station_id, city.name, null, false), 'Observed at Washington Reagan (KDCA) · 8 mi');
  assert.equal(placeSource(zip.place, zip.station_id, zip.name, null, false), 'Observed at Washington Reagan (KDCA) · 4.2 mi');
  assert.equal(selectSearchResult({ ...dc, result_type: 'station' }).place, undefined);
});

test('nearby uses location identity without requesting or retaining device coordinates', () => {
  const station = selectSearchResult({ ...result, result_type: 'station', selected_location: null, distance_mi: 0 }, true);
  assert.equal(station.place.label, 'My location');
  assert.equal(station.selected_location, null);
  assert.equal(placeSource(station.place, 'KARB', null, null, false), 'Observed at KARB · 0 mi');
  assert.equal(selectSearchResult(result, true).place.label, 'Ann Arbor, MI');
});

test('history and daily records use their own station and do not borrow the live distance', () => {
  const { place } = selectSearchResult({ ...result, station_id: 'USC00112223', now_station: kdkb,
    selected_location: { ...result.selected_location, label: 'DeKalb, IL' }, distance_mi: 1.3 });
  assert.equal(placeSource(place, 'KDKB', kdkb.name, kdkb, false), 'Observed at De Kalb Taylor (KDKB) · 3.5 mi');
  assert.equal(placeSource(place, 'USC00112223', 'DeKalb', kdkb, true), 'History from DeKalb (USC00112223)');
  assert.equal(placeSource(place, 'KORD', 'Chicago', null, false), 'Observed at Chicago (KORD)');
  assert.equal(stationCaption('USC00112223', 'DeKalb'), 'DeKalb (USC00112223)');
  assert.equal(stationCaption('KORD', 'KORD'), 'KORD');
});

test('Main credits retain distance and name, with identifiers in the picker only',()=>{
  assert.equal(stationCredit('Observed at Ann Arbor (KARB) · 3.7 mi','KARB'),'Observed at Ann Arbor · 3.7 mi');
  assert.equal(stationCredit('USC00200230','USC00200230'),'the local station');
});
