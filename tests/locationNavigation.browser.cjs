// Run with node tests/locationNavigation.browser.cjs <installed-playwright-module>.
const { chromium } = require(process.argv[2] || 'playwright');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

async function selected(page) {
  return page.evaluate(() => {
    const node=document.querySelector('.app');
    const key=Object.keys(node).find(k=>k.startsWith('__reactFiber$'));
    let fiber=node[key];
    while (fiber && fiber.type?.name!=='App') fiber=fiber.return;
    return fiber.memoizedState.memoizedState;
  });
}

(async()=>{
  const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
  try {
    for (const width of [1280,360]) {
      const page=await browser.newPage({viewport:{width,height:900}});
      page.setDefaultTimeout(60000);
      const requests=[];
      await page.route('**/api/**',async route=>{
        const url=new URL(route.request().url());
        if (!url.pathname.startsWith('/api/')) return route.continue();
        requests.push(url);
        let data;
        if(url.pathname==='/api/stations/search') {
          const q=url.searchParams.get('q'); const kind=q==='KARB'?'station':q==='48104'?'zipcode':'city';
          data=[{result_type:kind,display_name:kind==='city'?'Ann Arbor, MI':q,station_id:'KARB',station_name:'Ann Arbor Municipal',state:'MI',lat:42.22,lon:-83.74,population:117070,distance_mi:3.7,
            selected_location:kind==='station'?null:{kind,id:kind==='city'?'4984247':'48104',label:kind==='city'?'Ann Arbor, MI':'Ann Arbor, MI 48104',lat:42.28,lon:-83.73}}];
        } else if(url.pathname.endsWith('/current-summary')) {
          const current=Object.fromEntries(['temp_f','feels_like_f','humidity_pct','wind_mph','wind_gust_mph','condition','sky_code','wx_code','observed_at','hours_ago'].map(k=>[k,null]));
          const stats=Object.fromEntries(['high_f','low_f','avg_temp_f','avg_dewpoint_f','precip_in','avg_humidity_pct','avg_wind_mph','max_gust_mph','dominant_condition','condition_hours'].map(k=>[k,null]));
          data={station_id:'KARB',station_name:'Ann Arbor Municipal',timezone:'America/Detroit',current,last_24h:{...stats,observation_count:0},hourly_history:[],daily_history:[],vs_yesterday:null,vs_normal:null,data_freshness_minutes:null,generated_at:'2026-10-13T12:00:00Z',sun_times:null};
        } else if(url.pathname.endsWith('/day-summary')) {
          data={station_id:'KARB',station_name:'Ann Arbor Municipal',timezone:'America/Detroit',local_date:url.searchParams.get('date'),has_observations:false,high_f:null,low_f:null,precip_in:null,precip_is_trace:null,precip_has_trace:null,estimated_sunshine_hours:null,estimated_sunshine_pct:null,cloud_cover_pct:null,avg_wind_mph:null,sources:{prcp_in:null},coverage:{hourly_observation_count:0,completeness:'unknown',calendar_day_hours:24}};
        } else if(url.pathname.endsWith('/records')) {
          return route.fulfill({status:404,contentType:'application/json',body:'{}'});
        } else data=[];
        await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
      });
      await page.goto('http://localhost:5173');
      await page.locator('input').first().fill('Ann Arbor');
      await page.locator('.search-result-item').first().click();
      await page.getByRole('button',{name:'Previous day',exact:true}).waitFor();
      const city=await selected(page);assert.equal(city.station_id,'KARB');assert.equal(city.selected_location.id,'4984247');assert.equal(city.selected_location.lat,42.28);assert.equal(city.lat,42.22);
      await page.getByRole('button',{name:'Previous day',exact:true}).click();
      await page.getByText('DAILY HIGH',{exact:true}).waitFor();
      assert.deepEqual(await selected(page),city);
      await page.getByRole('button',{name:'Next day',exact:true}).click();
      await page.getByRole('button',{name:'Dark Mode',exact:true}).click();
      await page.getByRole('button',{name:'Previous day',exact:true}).click();
      await page.getByText('DAILY HIGH',{exact:true}).waitFor();
      assert.deepEqual(await selected(page),city);
      await page.screenshot({path:path.join(os.tmpdir(),`weather-phase1-${width}-dark.png`),fullPage:true});
      await page.getByRole('button',{name:'Next day',exact:true}).click();
      await page.getByRole('button',{name:'Light Mode',exact:true}).click();
      await page.locator('.station-search-box input').fill('48104');
      await page.locator('.station-search-box .search-result-item').first().click();
      assert.equal((await selected(page)).selected_location.id,'48104');
      await page.locator('.station-search-box input').fill('KARB');
      await page.locator('.station-search-box .search-result-item').first().click();
      assert.equal((await selected(page)).station_id,'KARB');assert.equal((await selected(page)).selected_location,null);
      assert(requests.every(url=>!url.searchParams.has('station') || url.searchParams.get('station')==='KARB'));
      assert(requests.filter(url=>url.pathname.includes('/api/stations/')&&!url.pathname.endsWith('/search')).every(url=>url.pathname.includes('/KARB/')));
      await page.screenshot({path:path.join(os.tmpdir(),`weather-phase1-${width}.png`),fullPage:true});
      console.log(`PASS ${width}px city -> historical -> current -> ZIP -> exact station; no substitution`);
      await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
