import test from 'node:test'
import assert from 'node:assert/strict'
import { forecastHigh, highForPanel, sunshineWait } from '../src/utils/earlyDay.ts'
import { stationHour } from '../src/utils/todayRange.ts'

for (const [city,zone,offset,rise,label] of [
  ['Pasadena','America/Los_Angeles','-08:00','06:59:51','6:59 AM'],
  ['Ann Arbor','America/Detroit','-05:00','08:04:06','8:04 AM'],
  ['Sitka','America/Sitka','-09:00','08:39:52','8:39 AM']
]) {
  const instant = clock=>Date.parse('2027-01-02T'+clock+offset)
  const sunrise = instant(rise)
  const day = {timezone:zone, status:'complete_so_far', hours:[],
    daylight_intervals_utc:[[new Date(sunrise).toISOString(),new Date(instant('16:00:00')).toISOString()]]}
  test(city+' waits for a full hour from the actual sunrise, including seconds',()=>{
    assert.equal(sunshineWait(day,instant('00:30:00')).before,true)
    assert.equal(sunshineWait(day,sunrise+60000).note,'The sun came up at '+label+'. Check back in a bit.')
    assert.ok(sunshineWait(day,instant('07:00:00')))
    assert.ok(sunshineWait({...day,observed_daylight_hours:1},sunrise+3599999))
    assert.equal(sunshineWait({...day,observed_daylight_hours:1},sunrise+3600000),null)
    assert.equal(sunshineWait({...day,observed_daylight_hours:2},instant('12:00:00')),null)
    assert.equal(sunshineWait(null,sunrise+60000,zone,label).time,label)
    assert.equal(sunshineWait({...day,status:'no_daylight'},instant('12:00:00')),null)
  })
  test(city+' switches from forecast to measured at 5 PM in the city',()=>{
    for(const now of [instant('00:30:00'),sunrise+60000,instant('07:00:00'),instant('12:00:00'),instant('16:00:00'),instant('16:59:59')]) {
      const h=stationHour(now,zone)
      assert.deepEqual(highForPanel(h,50,63,67),{value:63,expected:true})
      assert.deepEqual(highForPanel(h,69,63,67),{value:69,expected:false})
      assert.equal(highForPanel(h,50,null,67),null)
    }
    const h=stationHour(instant('17:00:00'),zone)
    assert.deepEqual(highForPanel(h,50,63,67),{value:50,expected:false})
    assert.equal(highForPanel(h,null,63,67),null)
  })
}
test('the daytime forecast must belong to this date, including a real zero',()=>{
  const night={start_time:'2027-01-02T00:00:00-08:00',is_daytime:false,temperature:35}
  const today={start_time:'2027-01-02T07:00:00-08:00',is_daytime:true,temperature:0,temperature_unit:'F'}
  const tomorrow={...today,start_time:'2027-01-03T07:00:00-08:00',temperature:64}
  assert.equal(forecastHigh({periods:[night,tomorrow]},'2027-01-02'),null)
  assert.equal(forecastHigh({periods:[night,today,tomorrow]},'2027-01-02'),0)
  assert.equal(forecastHigh({periods:[{...today,temperature_unit:'C'}]},'2027-01-02'),32)
  assert.equal(forecastHigh(undefined,'2027-01-02'),null)
})
test('a tiny or rounded daylight sample cannot yield a misleading percentage',()=>{
  const day={status:'complete_so_far',timezone:'America/Los_Angeles',hours:[],
    daylight_intervals_utc:[['2027-01-02T14:59:51Z','2027-01-03T00:55:00Z']],
    eligible_daylight_hours:0.0025,observed_daylight_hours:0.0025,sunshine_pct:55}
  assert.equal(sunshineWait(day,Date.parse('2027-01-02T15:00:00Z')).note,'The sun came up at 6:59 AM. Check back in a bit.')
  assert.ok(sunshineWait(day,Date.parse('2027-01-02T16:20:00Z')))
})
