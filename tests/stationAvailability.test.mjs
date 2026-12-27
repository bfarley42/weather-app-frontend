import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stationAvailability } from '../src/api/stationAvailability.ts';

test('availability shares pending and completed requests, independently per station', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    const station_id = url.split('/').at(-2);
    return Response.json({ station_id, earliest_date: station_id === 'KARB' ? '1995-01-01' : '2025-09-01' });
  });
  const first = stationAvailability('', 'karb');
  assert.equal(stationAvailability('', 'KARB'), first);
  assert.equal(await first, '1995-01-01');
  assert.equal(await stationAvailability('', 'KDKB'), '2025-09-01');
  assert.equal(await stationAvailability('', 'KARB'), '1995-01-01');
  assert.equal(fetch.mock.callCount(), 2);
});

test('missing, invalid, wrong-station and failed responses leave history unrestricted', async t => {
  const responses = [
    Response.json({ station_id: 'A', earliest_date: null }),
    Response.json({ station_id: 'B', earliest_date: '2023-02-29' }),
    Response.json({ station_id: 'OTHER', earliest_date: '1995-01-01' }),
    new Response(null, { status: 404 }),
  ];
  t.mock.method(globalThis, 'fetch', async () => {
    if (!responses.length) throw new Error('offline');
    return responses.shift();
  });
  for (const id of ['A', 'B', 'C', 'D', 'E']) assert.equal(await stationAvailability('', id), null);
});
