import test from 'node:test';
import assert from 'node:assert/strict';
import { dayFields, displayField, loadRecent, nearbyNote, reading, sunshineDetail, sourceName } from '../src/utils/recent.ts';
import { currentSummaryPath, hourlyStationId, selectSearchResult } from '../src/utils/locationSelection.ts';
import { locationLabel } from '../src/utils/locationResults.ts';

const airport = { station_id: 'KARB', name: 'ANN ARBOR MUNICIPAL AP', distance_mi: 14.9 };
const missing = { status: 'not_reported', value: null, source: null };
const nearby = (value, source = airport) => ({ status: 'nearby', value, source });

test('Whitmore Lake keeps its own history, current source and suggested station', () => {
  const row = { result_type: 'station', station_id: 'USC00208972', station_name: 'Whitmore Lake',
    history_only: true, now_station: airport, complete_station: airport };
  const selected = selectSearchResult(row);
  assert.match(locationLabel(row), /history only/);
  assert.equal(sourceName(selected.complete_station), 'Ann Arbor Airport, 14.9 mi');
  const id = selected.station_id;
  assert.equal(currentSummaryPath(id, hourlyStationId(id, selected.now_station, false)),
    '/api/stations/USC00208972/current-summary?now_station=KARB');
  assert.equal(hourlyStationId(id, selected.now_station, true), id);
});

test('Ann Arbor source and value stay together without aggregating adjacent days', () => {
  const day = { date:'2026-12-28', high_f:{ value:44, status:'measured',
    source:{ station_id:'USC00200230', day:'observer_24h' } },
    humidity_pct:nearby(79,{...airport,distance_mi:3.7}) };
  const rows = dayFields(day);
  assert.equal(rows[0].field.source.day,'observer_24h');
  assert.equal(rows[1].value, '79%');
  assert.equal(nearbyNote(day, 'KARB'), null);
  assert.equal(nearbyNote(day), 'Humidity from Ann Arbor Airport, 3.7 mi');
});

test('Glendale borrows temperatures together and does not invent rain', () => {
  const source = {station_id:'KLUF', name:'LUKE AFB', distance_mi:11};
  const day = {high_f:nearby(69,source),low_f:nearby(45,source),precip_in:missing};
  assert.equal(nearbyNote(day), 'High and low from Luke AFB, 11 mi');
  assert.equal(nearbyNote({...day,precip_in:nearby(0.12,source)}),'Rain from Luke AFB, 11 mi');
  assert.equal(reading(missing),null);
});

test('Tucson missing snow differs from Miami climate, dry, trace and estimated amounts', () => {
  assert.equal(displayField(missing,'″'),'Not reported');
  assert.equal(displayField({...missing,status:'almost_never_snows'},'″'),'Almost never snows');
  assert.equal(displayField(nearby(0),'″'),'0.00″');
  assert.equal(displayField({...nearby(0),trace:true},'″'),'Trace');
  assert.equal(displayField({...nearby(1.2),status:'estimated'},' h'),'1.2 h est.');
});

test('off, invalid or failed responses keep existing cards and concurrent requests share a result', async t => {
  const date = '2026-12-29';
  const data = {local_date:date,today:{date},days:[]};
  const fetch = t.mock.method(globalThis,'fetch',async url => {
    const key = new URL(url).searchParams.get('place');
    if (key === 'station:KARB') return new Response(null,{status:404});
    if (key === 'zip:48104') throw Error('offline');
    return Response.json(key === 'city:4984247' ? data : {});
  });
  const get = place => loadRecent('https://example.org',place);
  assert.deepEqual(await Promise.all([get('station:KARB'),get('station:KARB')]),[null,null]);
  assert.equal(await get('zip:48104'),null);
  assert.equal(await get('station:BAD'),null);
  assert.deepEqual(await get('city:4984247'),data);
  assert.equal(fetch.mock.callCount(),4);
});

test('sunshine retains the reported percentage without inventing a zero for missing or partial days', () => {
  assert.equal(sunshineDetail({...nearby(2), percent:25}), '25%');
  assert.equal(sunshineDetail({...nearby(0), percent:0}), '0%');
  assert.equal(sunshineDetail({...missing, percent:0}), '');
  assert.equal(sunshineDetail({...nearby(1), coverage:'partial', percent:80}), 'Partial coverage');
});

test('dashboard retry replaces a failed nearby request immediately', async t => {
  const date = '2027-01-01'
  const data = { local_date: date, today: { date }, days: [] }
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () =>
    ++calls === 1 ? new Response(null, {status:503}) : Response.json(data))
  const request = () => loadRecent('https://example.org','city:5557293', new AbortController().signal)
  await assert.rejects(request(), /unavailable/)
  assert.deepEqual(await request(), data)
  assert.equal(calls, 2)
})

test('aborted nearby requests cannot replace or evict a successful retry', async t => {
  let rejectFirst
  const date = '2027-01-01'
  const data = { local_date: date, today: { date }, days: [] }
  const fetch = t.mock.method(globalThis, 'fetch', async () => rejectFirst
    ? Response.json(data) : new Promise((_,reject) => { rejectFirst = reject }))
  const request = controller => loadRecent('https://example.org','station:PASI',controller.signal)
  const first = new AbortController()
  const pending = request(first)
  first.abort()
  assert.deepEqual(await request(new AbortController()), data)
  rejectFirst(Error('aborted'))
  await assert.rejects(pending)
  assert.deepEqual(await request(new AbortController()), data)
  assert.equal(fetch.mock.callCount(), 2)
})
