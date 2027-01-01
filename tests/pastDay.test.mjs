import test from 'node:test'
import assert from 'node:assert/strict'
import { resolvePastDay, showPublishedSnow } from '../src/utils/pastDay.ts'
import { precipitationDisplay } from '../src/utils/historicalTileDetails.ts'

const history = { station_id: 'USC00200230', station_name: 'Ann Arbor U of Mich', coverage: {},
  has_observations: false, high_f: null, low_f: null, precip_in: null,
  published_daily: { tmax_f: 37, tmin_f: 29, prcp_in: 0.47, snow_in: 2.9 },
  record_source: { label: 'University' } }
const airport = { station_id: 'KARB', high_f: 39, low_f: 30, precip_in: 0.31, has_observations: true,
  coverage: { hourly_observation_count: 24 } }

test('airport drives past observations but not record metadata', () => {
  const d = resolvePastDay(history, airport)
  assert.deepEqual([d.station_id, d.high_f, d.low_f, d.precip_in], ['KARB',39,30,0.31])
  assert.equal(d.record_source, history.record_source)
  assert.equal(d.coverage, airport.coverage)
})

test('individual missing readings use published values without replacing zero', () => {
  const d = resolvePastDay(history, { ...airport, low_f: null, precip_in: 0 })
  assert.deepEqual([d.high_f,d.low_f,d.precip_in],[39,29,0])
  assert.deepEqual(d.pastSources.published,['low','snow'])
  assert.equal(airport.low_f,30)
})

test('before airport coverage or after an airport error, use the published report', () => {
  for (const missing of [undefined, { coverage: {}, has_observations: false }]) {
    const d = resolvePastDay(history, missing)
    assert.equal(d.has_observations,true)
    assert.equal(d.station_id,history.station_id)
    assert.equal(precipitationDisplay(d).text,'0.47"')
  }
})

test('Leesburg partial day retains zero precipitation and missing high', () => {
  const d = resolvePastDay({ ...history, published_daily: { tmax_f:null, tmin_f:19, prcp_in:0 } }, undefined)
  assert.equal(d.high_f,null)
  assert.equal(d.low_f,19)
  assert.equal(precipitationDisplay(d).text,'0.00"')
})

test('trace from co-op replaces estimate and stale gauge attribution', () => {
  const d = resolvePastDay({ ...history, published_daily: { prcp_in:0, precip_is_trace:true } },
    { ...airport, estimated:{ rain:{ text:'Estimated' } } })
  assert.equal(precipitationDisplay(d).text,'Trace')
  assert.equal(d.estimated.rain,undefined)
})

test('one failed source does not discard a usable day, two failures require retry', () => {
  assert.equal(resolvePastDay(undefined,airport).high_f,39)
  assert.throws(()=>resolvePastDay(undefined,undefined))
  assert.equal(resolvePastDay({coverage:{}},undefined).has_observations,false)
})

test('Ann Arbor calendar snowfall wins over the 2.9 inch morning total, even for a zero', () => {
  const d = resolvePastDay(history, airport)
  assert.equal(d.snow_in,2.9)
  for (const amount of [3.9,0]) assert.equal(showPublishedSnow(d,amount != null),false)
  assert.equal(showPublishedSnow(d,false),true)
})
