import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchCities, fetchReport } from '../src/weird/feed.ts'

const sample = JSON.parse(readFileSync(new URL('../src/weird/sample.json', import.meta.url)))
const signal = new AbortController().signal
const load = () => fetchReport('/report', sample.place.place, signal)

test('request uses the city key and cancellation signal, with explicit live provenance', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/report?place=city%3A4984247')
    assert.equal(init.signal, signal)
    return Response.json({ ...sample, sample: false })
  })
  const report = await load()
  assert.equal(report.badge, 'Live data')
  assert.equal(report.normalNote, undefined)
  assert.deepEqual(report.windows, sample.windows)
})

test('failed request can retry and a sample from the server stays labelled', async t => {
  let first = true
  t.mock.method(globalThis, 'fetch', async () => {
    if (!first) return Response.json(sample)
    first = false
    return new Response(null, { status: 503 })
  })
  await assert.rejects(load(), /unavailable/)
  assert.equal((await load()).badge, 'Sample data')
})

test('reject wrong city, unknown provenance and missing chart data', async t => {
  for (const patch of [{ place: { place: 'other', label: 'Elsewhere' } }, { sample: undefined }, { windows: [] }]) {
    const stub = t.mock.method(globalThis, 'fetch', async () => Response.json({ ...sample, ...patch }))
    await assert.rejects(load(), /Invalid report/)
    stub.mock.restore()
  }
})

test('picker uses the supported cities from the report endpoint', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/api/weird/places')
    return Response.json({ places: [sample.place] })
  })
  assert.deepEqual(await fetchCities('/api/weird', signal), [sample.place])
})

test('empty list can be retried instead of exposing unsupported cities', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ places: [] }))
  await assert.rejects(fetchCities('/api/weird', signal), /Invalid city list/)
})
