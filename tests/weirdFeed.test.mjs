import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchReport } from '../src/weird/feed.ts'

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

for (const code of ['short_history','stopped','no_station']) {
  test(code + ' shows the feed explanation even without a station label', async t => {
    const text = 'The station has 17 years of readings.'
    const body = { place: { ...sample.place, label: '' }, ready: false, sample: false,
      reason: { code, text }, windows: [], lead_window: null, snow_race: null }
    t.mock.method(globalThis, 'fetch', async () => Response.json(body))
    const result = await load()
    assert.equal(result.reason, text)
    assert.equal(result.badge, 'Live data')
    assert.equal(result.windows, undefined)
  })
}

test('a reason for a different place cannot replace the selected report', async t => {
  const body = { ready: false, place: { place: 'station:OTHER' }, sample: false, reason: { text: 'Unavailable' } }
  t.mock.method(globalThis, 'fetch', async () => Response.json(body))
  await assert.rejects(load(), /Invalid report/)
})

test('unready station keys can be lowercase even when the picker sent an airport code', async t => {
  const reason = { code: 'short_history', text: 'The station has 1 year.' }
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    place: { place:'station:kbdu', label:'Boulder' }, sample:false, ready:false, reason
  }))
  assert.equal((await fetchReport('/report','station:KBDU',signal)).reason, reason.text)
})

test('midnight in the feed location hides today’s rank and promotes a completed day', async t => {
  const body = structuredClone(sample)
  const today = body.windows[0]
  body.updated_at = today.end+'T00:30:00-09:00'
  body.lead_window = today.key
  today.level = 4
  today.record = {status:'provisional'}
  body.windows[1].level = 3
  t.mock.method(globalThis,'fetch',async()=>Response.json(body))
  const report = await load()
  assert.equal(report.windows[0].headline,'Too early to say.')
  assert.equal(report.windows[0].record,undefined)
  assert.equal(report.windows[0].main,null)
  assert.deepEqual(report.windows[0].ranks,[])
  assert.notEqual(report.lead_window,'today')
  assert.deepEqual(report.windows[1],body.windows[1])
  body.updated_at = today.end+'T01:00:00-09:00'
  assert.deepEqual((await load()).windows[0],today)
})

test('#119 uses the supplied week chart, record margin and local dates, and defers Today ranks',async t=>{
  const body=structuredClone(sample)
  body.sample=false
  const [today,,week]=body.windows
  Object.assign(today,{headline:'Too early to say.',level:0,provisional:false})
  Object.assign(week,{headline:'Provisionally the wettest week on record.',level:4,final:true,provisional:true,
    record:{status:'provisional'},sentence:'1.80 in more than the old mark.',
    measures:[{...week.main,measure:'high_f',level:4}],main:{...week.main,measure:'rain_in',unit:'in',title:'Rain'}})
  t.mock.method(globalThis,'fetch',async()=>Response.json(body))
  const report=await load()
  assert.deepEqual(report.windows[0].ranks,[])
  assert.deepEqual(report.windows[2],week)
})
