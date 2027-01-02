import test from 'node:test'
import assert from 'node:assert/strict'
import { headlineChart } from '../src/weird/headline.ts'
test('chart follows the headline and preserves a dry year', () => {
  const high = { measure:'high_f',level:1,value:40,years:[{year:2026,value:40}] }
  const rain = { measure:'rain_in',level:3,value:0,years:[{year:2026,value:0}] }
  assert.equal(headlineChart([high,rain],3,'Week').value,0)
  assert.equal(headlineChart([high,rain],0,'Today').measure,'high_f')
  assert.equal(headlineChart([high,{...rain,level:1}],1,'Today').measure,'high_f')
})
