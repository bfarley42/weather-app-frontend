import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locationFeatureEnabled, temperatureLabels, resolutionKey, validateResolution, resolveLocation } from '../src/utils/locationResolution.ts';
const city={kind:'city',id:'pilot-unit-unique',label:'Ann Arbor, MI',lat:42.28,lon:-83.73};
const station={station_id:'KYIP',name:'Willow Run',timezone:'America/Detroit'};
const report={contract_version:'location-weather-selection-v1',location:city,current_station:station,calendar_station:station,
  published_baseline_station:{...station,station_id:'USC00200228'},resolver_report:{},limitations:[]};

test('feature defaults off, remains disabled in every production build, and requires explicit local true',()=>{
  assert.equal(locationFeatureEnabled(true,undefined),false);
  assert.equal(locationFeatureEnabled(false,'true'),false);
  assert.equal(locationFeatureEnabled(true,'true'),true);
});
test('hourly, native, mixed and unknown derivations have honest location labels while station labels stay unchanged',()=>{
  assert.equal(temperatureLabels(true,{tmax_f:'hourly_obs',tmin_f:'hourly_obs'}).range,'HOURLY HIGH / LOW');
  assert.equal(temperatureLabels(true,{tmax_f:'daily_obs',tmin_f:'daily_obs'}).range,'DAILY HIGH / LOW');
  assert.equal(temperatureLabels(true,{tmax_f:'hourly_obs',tmin_f:'daily_obs'}).range,'HIGH / LOW');
  assert.equal(temperatureLabels(true).high,'HIGH');
  assert.equal(temperatureLabels(false,{tmax_f:'hourly_obs'}).high,'DAILY HIGH');
});
test('ZIP/city cache identities remain distinct and wrong search identity is rejected',()=>{
  assert.notEqual(resolutionKey(city),resolutionKey({...city,kind:'zipcode'}));
  assert.throws(()=>validateResolution({...report,location:{...city,id:'different'}},city));
  assert.equal(validateResolution(report,city).current_station.station_id,'KYIP');
});
test('bounded cache isolates location IDs, expires, and prevents caller mutation',async()=>{
  let calls=0;const fetcher=async()=>{calls++;return {ok:true,json:async()=>structuredClone(report)}};
  const signal=new AbortController().signal;
  const a=await resolveLocation('local',city,signal,fetcher,1000);a.current_station.station_id='WRONG';
  assert.equal((await resolveLocation('local',city,signal,fetcher,1001)).current_station.station_id,'KYIP');
  assert.equal(calls,1);
  await resolveLocation('local',city,signal,fetcher,301001);assert.equal(calls,2);
  await resolveLocation('other-backend',city,signal,fetcher,301002);assert.equal(calls,3);
});
test('errors and aborted requests do not poison cache or substitute stations',async()=>{
  const location={...city,id:'failure-fixture'};
  await assert.rejects(resolveLocation('local',location,new AbortController().signal,async()=>({ok:false,status:503}),1));
  const controller=new AbortController();controller.abort();
  await assert.rejects(resolveLocation('local',location,controller.signal,async()=>({ok:true,json:async()=>({...report,location})}),2));
  const success=await resolveLocation('local',location,new AbortController().signal,async()=>({ok:true,json:async()=>({...report,location})}),3);
  assert.equal(success.current_station.station_id,'KYIP');
});
