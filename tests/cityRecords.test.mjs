import assert from 'node:assert/strict';
import test from 'node:test';
import { snowMinimum, bySeason, dailyRecord, displayExtreme, extreme, loadRecords, moreExtreme, rareSnow,
  seasonalRecords, sharedYears, sharedPeriodCount, since } from '../src/utils/cityRecords.ts';

const today = '2026-12-28';
const snow = (year, snow_in) => ({ year, period:'snow_season', snow_in });
const season = (year, mean_temp_f, period='winter', months_ok_temp=3) =>
  ({year, period, mean_temp_f, months_expected:3, months_ok_temp});
const annual = (year, prcp_in, months_ok_snow=12) =>
  ({year, period:'year', prcp_in, months_ok_prcp:12, days_tmin:365, days_tmax:365, months_ok_snow});
const station = (rows, firstDay='1881-03-01') => ({firstDay, id:'KTEST', rows});
const data = {
  a:station([season(1890,-8),season(1900,9),season(1901,10),season(1902,-9,'winter',2),
    annual(1900,45),annual(1901,51),annual(1902,47),snow(1900,5),snow(1902,49)]),
  b:station([season(1880,1),season(1900,4),season(1901,3),annual(1880,51),
    annual(1900,30),annual(1901,65,0),annual(1902,28),snow(1900,0),snow(1901,52)], '1900-01-02'),
};

test('full history keeps the record even when the other city lacks its year',()=>{
  assert.equal(since(data.a),1881);
  assert.equal(since(data.b),1880);
  assert.equal(since(station([],null)),null);
  assert.deepEqual(seasonalRecords(data,'winter',today,false),{
    a:{value:-8,date:'1889–90'},b:{value:1,date:'1879–80'},
  });
  assert.deepEqual(seasonalRecords(data,'rain',today,false).b,{value:65,date:'1901'});
  assert.equal(seasonalRecords({a:data.a,b:station([])},'snow',today,false).a.value,49);
});

test('shared comparisons intersect actual years for each metric, including gaps and observed zeros',()=>{
  assert.deepEqual(seasonalRecords(data,'winter',today,true),{
    a:{value:9,date:'1899–00'},b:{value:3,date:'1900–01'},
  });
  assert.equal(sharedPeriodCount(data,'snow',today),1);
  assert.equal(sharedPeriodCount(data,'winter',today),2);
  assert.deepEqual(seasonalRecords(data,'snow',today,true),{
    a:{value:5,date:'1899–00'},b:{value:0,date:'1899–00'},
  });
  assert.deepEqual(sharedYears(data,'snowfall'),[1900,1902]);
  assert.deepEqual(sharedYears(data,'hottest'),[1900,1901,1902]);
  assert.equal(sharedPeriodCount(data,'precipitation',today),3);
});

test('incomplete and open seasons, summers and years cannot win',()=>{
  const rows=[annual(2025,39),annual(2026,50),season(2026,80,'summer'),season(2025,81,'summer',2),
    snow(2025,null),snow(2026,10),snow(2027,99)];
  assert.deepEqual([...bySeason(rows,'snow',today)],[[2026,10]]);
  assert.deepEqual([...bySeason(rows,'rain',today)],[[2025,39]]);
  assert.deepEqual([...bySeason(rows,'summer',today)],[[2026,80]]);
  assert.equal(bySeason(rows,'summer','2026-08-31').size,0);
  assert.equal(bySeason(rows,'snow','2026-06-30').size,0);
});

test('almost never snows requires 20 distinct reported closed seasons and a mean strictly under 0.1',()=>{
  const reports = Array.from({length:19},(_,i)=>snow(1980+i,0));
  assert.equal(rareSnow([...reports,snow(1999,null),snow(2027,0),snow(1980,0)],today),false);
  assert.equal(rareSnow([...reports,snow(1999,1.99)],today),true);
  assert.equal(rareSnow([...reports,snow(1999,2)],today),false);
  assert.equal(rareSnow([...reports,snow(1999,0)],today),true);
  assert.equal(rareSnow(Array.from({length:50},(_,i)=>snow(1920+i,.1)),today),false);
});

test('highlight lower cold extremes, higher warm and wet extremes, neither on ties or missing',()=>{
  const pair={a:{value:-8},b:{value:-4}};
  for(const key of ['winter','coldest']) assert.equal(moreExtreme(key,pair),'a');
  for(const key of ['summer','hottest','snow','rain','snowfall','precipitation']) assert.equal(moreExtreme(key,pair),'b');
  assert.equal(moreExtreme('summer',{a:pair.a,b:pair.a}),null);
  assert.equal(moreExtreme('snow',{a:pair.a,b:null}),null);
  assert.equal(extreme('snow',[]),null);
  assert.equal(displayExtreme('precipitation',4.5),'4.50″');
  assert.equal(displayExtreme('coldest',-23),'-23°F');
});

function rankMock(t, list) {
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    const query = Object.fromEntries(new URL(url).searchParams);
    calls.push(query);
    const items=list(query);
    if (items === null) return new Response(null,{status:503});
    return Response.json({station_id:query.station,metric:query.metric,items});
  });
  return calls;
}
const signal = new AbortController().signal;
const rank = (year,value) => ({period_label:'Jan 08, '+year,value});

test('daily records request the specified station and use the actual observation date', async t=>{
  const calls=rankMock(t,()=>[rank(1901,-50),rank(1900,-22),rank(1902,-30)]);
  const result=await dailyRecord('https://example.org',data.b,'coldest',today,[1900,1902],signal);
  assert.deepEqual(result,{value:-30,date:'Jan 08, 1902'});
  assert.deepEqual(calls,[{station:'KTEST',metric:'coldest',period:'daily',start:'1900-01-02',end:'1902-12-31'}]);
});

test('when excluded years fill the top ten, query the remaining contiguous shared ranges',async t=>{
  const calls=rankMock(t,({start,end})=>start.startsWith('1900') && end.startsWith('1902')
    ? Array(10).fill(rank(1901,80)) : [start.startsWith('1900') ? rank(1900,20) : rank(1902,32)]);
  assert.deepEqual(await dailyRecord('https://example.org',data.b,'snowfall',today,[1900,1902],signal),
    {value:32,date:'Jan 08, 1902'});
  assert.equal(calls.length,3);
});

test('failed daily rankings do not hide other records and empty rankings stay unavailable',async t=>{
  rankMock(t,({metric})=>metric==='coldest'?null:[]);
  const result=await loadRecords('https://example.org',{stations:data,today,failed:false},false,signal);
  assert.equal(result.failed,true);
  assert.equal(result.results.snowfall.a,null);
  assert.equal(result.results.snow.a.value,49);
  assert.equal(result.results.coldest.b,null);
});

test('seasonal averages use tenths and incomplete snow minima follow July–June', () => {
  assert.equal(displayExtreme('summer', 74.32), '74.3°F');
  assert.equal(displayExtreme('winter', 9), '9.0°F');
  const complete = { value: 0.3, date: '1948–49' };
  const day = { value: 2, date: 'Jan 15, 1932' };
  assert.deepEqual(snowMinimum(complete, day), { amount: '2.0″', season: '1931–32' });
  assert.equal(snowMinimum(complete, {...day, date:'Jul 01, 1999'}).season, '1999–00');
  assert.equal(snowMinimum(complete, {...day, value:0.3}), null);
  assert.equal(snowMinimum(complete, null), null);
});
