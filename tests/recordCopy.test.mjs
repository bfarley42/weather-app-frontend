import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordCopy } from '../src/weird/wording.ts'

const record = {
  headline:'Provisionally the wettest week.',
  sentence:'3.12 in of rain and melted snow. 1.80 in more than the old mark. It stays provisional until NOAA confirms it. December 31 is from hourly reports and provisional.',
  start:'2026-12-25', end:'2026-12-31', record:{status:'provisional'},
  measures:[{measure:'low_f',value:50}],
}

test('Record copy keeps the margin and separates confirmation and incomplete reports',()=>{
  const copy = recordCopy(record,'Ranks count readings. New records stay provisional until NOAA confirms them.')
  assert.equal(copy.headline,'The wettest week.')
  assert.equal(copy.sentence,'3.12 in of rain and melted snow. 1.80 in more than the old mark.')
  assert.equal(copy.footer,'Ranks count readings.')
  assert.match(copy.details,/December 31/)
})
test('A warm day can say rain without changing a snowy period or a tie',()=>{
  const day={...record,start:record.end}
  assert.equal(recordCopy(day).rain,true)
  assert.equal(recordCopy({...day,measures:[...day.measures,{measure:'snow_in',value:1}]}).rain,false)
  assert.equal(recordCopy({...day,record:{status:'tie'},headline:'Ties the 1996 record.'}).headline,'Ties the 1996 record.')
})
