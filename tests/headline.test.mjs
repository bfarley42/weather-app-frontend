import test from 'node:test'
import assert from 'node:assert/strict'
import { headlineChart, readingLine, dates } from '../src/weird/headline.ts'
test('chart follows the headline and preserves a dry year', () => {
  const high = { measure:'high_f',level:1,value:40,years:[{year:2026,value:40}] }
  const rain = { measure:'rain_in',level:3,value:0,years:[{year:2026,value:0}] }
  assert.equal(headlineChart([high,rain],3,'Week').value,0)
  assert.equal(headlineChart([high,rain],0,'Today').measure,'high_f')
  assert.equal(headlineChart([high,{...rain,level:1}],1,'Today').measure,'high_f')
})

test('Pasadena record uses rain throughout even with an unfinished yesterday and a high in main', () => {
  const frame = {key:'yesterday',start:'2027-01-01',end:'2027-01-01',final:false}
  const high = {measure:'high_f',level:0,value:61,normal:66,decimals:0,years:[{year:2027,value:61}]}
  const rain = {measure:'rain_in',level:4,value:3.12,normal:0.1,decimals:2,years:[{year:2027,value:3.12}]}
  const main = headlineChart([high,rain],4,'Yesterday')
  assert.equal(readingLine({...frame,main}), '3.12 in of rain, 0.10 in is normal')
  assert.equal(dates(frame),'Jan 1, 2027')
  assert.equal(headlineChart([{...high,level:4},rain],4,'Yesterday','rain_in').measure,'rain_in')
})
test('window dates use feed boundaries including both years and never infer from the clock',()=>{
  assert.equal(dates({start:'2026-12-26',end:'2027-01-01'}),'Dec 26, 2026 – Jan 1, 2027')
  assert.equal(dates({start:'2026-12-03',end:'2027-01-01'}),'Dec 3, 2026 – Jan 1, 2027')
  assert.equal(dates({start:'2026-12-25',end:'2026-12-31'}),'Dec 25 – Dec 31, 2026')
})
test('today alone can say so far and zero is a reading',()=>{
  const main = {measure:'rain_in',value:0,normal:null,decimals:2}
  assert.equal(readingLine({key:'today',final:false,main}),'0.00 in of rain so far')
  assert.equal(readingLine({key:'last_7_days',final:false,main}),'0.00 in of rain')
})
