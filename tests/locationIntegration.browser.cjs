// Simulated browser contracts; source selections use the actual read-only pilot artifact.
const { chromium } = require(process.argv[2] || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const reports = JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/locationPilotSelections.json'),'utf8')).pilots;
const base = process.argv[3] || 'http://127.0.0.1:5174';

(async()=>{
  const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
  try {
    for (const width of [1280,360]) for (const dark of [false,true]) {
      const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(30000);
      await page.clock.install({time:new Date('2026-10-13T17:00:00Z')});
      const requests=[];let chosen=reports[0];let resolverFailures=0;let delay=0;
      await page.route('**/api/**',async route=>{
        const u=new URL(route.request().url());if(!u.pathname.startsWith('/api/'))return route.continue();
        requests.push(u);let data;
        if(u.pathname==='/api/stations/search') {
          const q=u.searchParams.get('q');const exact=q==='KARB';const zip=q==='48104';
          chosen=reports.find(r=>r.location.label.toLowerCase().startsWith(q.toLowerCase()+',')) || reports[0];
          data=[{result_type:exact?'station':zip?'zipcode':'city',display_name:exact?'KARB':zip?'Ann Arbor, MI 48104':chosen.location.label,
            station_id:exact?'KARB':chosen.location.label.startsWith('Ann Arbor')?'KARB':chosen.current_station?.station_id || 'KARB',
            station_name:exact?'Ann Arbor Municipal':'Original mapping',state:'MI',lat:chosen.location.lat,lon:chosen.location.lon,
            selected_location:exact?null:zip?{...chosen.location,kind:'zipcode',id:'48104',label:'Ann Arbor, MI 48104'}:chosen.location}];
        } else if(u.pathname==='/api/locations/resolve') {
          if(delay)await new Promise(r=>setTimeout(r,delay));
          if(resolverFailures-->0)return route.fulfill({status:503,contentType:'application/json',body:'{}'});
          data=structuredClone(chosen);
          if(u.searchParams.get('kind')==='zipcode')data.location={...data.location,kind:'zipcode',id:'48104',label:'Ann Arbor, MI 48104'};
        } else if(u.pathname.endsWith('/current-summary')) {
          const sid=u.pathname.split('/')[3];
          data={station_id:sid,station_name:sid,timezone:chosen.current_station?.timezone || chosen.calendar_station?.timezone || 'America/Detroit',
            current:{temp_f:60,feels_like_f:60,humidity_pct:60,wind_mph:5,wind_gust_mph:null,condition:'Clear',sky_code:'CLR',wx_code:null,observed_at:'2026-10-13T12:00:00',hours_ago:1},
            last_24h:{high_f:65,low_f:49,avg_temp_f:57,precip_in:0,avg_humidity_pct:60,avg_wind_mph:5,max_gust_mph:null,dominant_condition:'Clear',condition_hours:24,observation_count:24,avg_dewpoint_f:45},
            hourly_history:[],daily_history:[],vs_yesterday:null,vs_normal:null,data_freshness_minutes:60,generated_at:'2026-10-13T17:00:00Z',sun_times:null};
        } else if(u.pathname.endsWith('/day-summary')) {
          data={station_id:u.pathname.split('/')[3],station_name:'Source station',timezone:chosen.current_station?.timezone || chosen.calendar_station?.timezone || 'America/Detroit',
            local_date:u.searchParams.get('date'),has_observations:true,high_f:62,low_f:48,precip_in:0,precip_is_trace:false,precip_has_trace:false,
            estimated_sunshine_hours:null,estimated_sunshine_pct:null,cloud_cover_pct:null,avg_wind_mph:5,dominant_condition:'Clear',
            sources:{prcp_in:'hourly_obs',tmax_f:'hourly_obs',tmin_f:'hourly_obs'},coverage:{hourly_observation_count:24,completeness:'unknown',calendar_day_hours:24}};
        } else if(u.pathname.endsWith('/hourly-day')) {
          const date=u.searchParams.get('date');
          data=Array.from({length:24},(_,hour)=>({ts_local:`${date}T${String(hour).padStart(2,'0')}:00:00`,
            tmpf:60,dwpf:45,relh_pct:60,avg_wspd_mph:5,max_gust_mph:null,precip_in:0,skyc1:'CLR',wxcodes:null,
            vsby_mi:10,alti_inhg:30,drct_deg:90,metar:'Fixture observation'}));
        } else if(u.pathname.endsWith('/records'))return route.fulfill({status:404,contentType:'application/json',body:'{}'});
        else data=[];
        await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
      });
      await page.goto(base);
      await page.locator('input').first().fill('Ann Arbor');
      await page.locator('.search-result-item').first().click();
      await page.locator('.station-name').filter({hasText:'Ann Arbor, MI'}).first().waitFor();
      if(dark)await page.getByRole('button',{name:'Dark Mode',exact:true}).click();
      assert(requests.some(u=>u.pathname==='/api/stations/KYIP/current-summary'));
      assert(!requests.some(u=>u.pathname==='/api/stations/KARB/current-summary'));
      const resolveCount=requests.filter(u=>u.pathname==='/api/locations/resolve').length;
      for(let i=0;i<2;i++) {
        await page.getByRole('button',{name:'Previous day',exact:true}).click();
        await page.getByText('HOURLY HIGH / LOW',{exact:true}).waitFor();
      }
      assert(requests.some(u=>u.pathname==='/api/stations/KYIP/day-summary'&&u.searchParams.get('date')==='2026-10-11'));
      await page.getByText('HOURLY HIGH / LOW',{exact:true}).waitFor();
      assert.equal(requests.filter(u=>u.pathname==='/api/locations/resolve').length,resolveCount);
      for (const [selector, overlay] of [
        ['.current-temp', '.hourly-modal'], ['[data-historical-modal="precip"]', '.precip-modal'],
        ['[data-historical-modal="wind"]', '.wind-modal'], ['[data-historical-modal="clouds"]', '.cloudcover-modal'],
        ['[data-historical-modal="sunshine"]', '.sunshine-modal'], ['[data-historical-modal="humidity"]', '.humidity-modal'],
        ['[data-historical-modal="dewpoint"]', '.dewpoint-modal']]) {
        await page.locator(selector).first().click();
        await page.locator(overlay).waitFor();
        if (overlay === '.hourly-modal') await page.getByText('No published daily observation available for 2026-10-11.').waitFor();
        await page.locator(overlay).getByRole('button',{name:'Close',exact:true}).click();
      }
      await page.locator('[data-historical-modal="conditions"]').click();
      await page.locator('.timeline-strip .timeline-hour').first().waitFor();
      await page.locator('.timeline-strip .timeline-hour').first().click();
      await page.locator('.metar-modal').waitFor();
      await page.locator('.metar-modal').getByRole('button',{name:'Close',exact:true}).click();
      await page.locator('.condition-modal').getByRole('button',{name:'Close',exact:true}).click();
      const dateHeading=await page.locator('.station-day-controls h2').textContent();
      const refreshed=page.waitForResponse(r=>r.url().includes('/KYIP/current-summary'));
      await page.clock.fastForward(300001);await refreshed;
      await page.getByText('HOURLY HIGH / LOW',{exact:true}).waitFor();
      assert.equal(await page.locator('.station-day-controls h2').textContent(),dateHeading);
      await page.screenshot({path:path.join(os.tmpdir(),`phase2b-${width}-${dark?'dark':'light'}.png`),fullPage:true});
      for(let i=0;i<2;i++)await page.getByRole('button',{name:'Next day',exact:true}).click();
      await page.locator('.station-search-box input').fill('48104');
      await page.locator('.station-search-box .search-result-item').first().click();
      await page.locator('.station-name').filter({hasText:'Ann Arbor, MI 48104'}).first().waitFor();
      const beforeExact=requests.filter(u=>u.pathname==='/api/locations/resolve').length;
      await page.locator('.station-search-box input').fill('KARB');
      await page.locator('.station-search-box .search-result-item').first().click();
      await page.locator('.station-name').filter({hasText:'Ann Arbor Municipal'}).first().waitFor();
      assert.equal(requests.filter(u=>u.pathname==='/api/locations/resolve').length,beforeExact);
      assert(requests.some(u=>u.pathname==='/api/stations/KARB/current-summary'));
      await page.locator('.station-search-box input').fill('Ann Arbor');
      await page.locator('.station-search-box .search-result-item').first().click();
      await page.locator('.station-name').filter({hasText:'Ann Arbor, MI'}).first().waitFor();
      const afterExpiry=requests.filter(u=>u.pathname==='/api/locations/resolve').length;
      assert(afterExpiry>beforeExact); // Five minutes of clock advancement expired the prior city snapshot.
      await page.locator('.station-search-box input').fill('Ann Arbor');
      await page.locator('.station-search-box .search-result-item').first().click();
      await page.locator('.station-name').filter({hasText:'Ann Arbor, MI'}).first().waitFor();
      assert.equal(requests.filter(u=>u.pathname==='/api/locations/resolve').length,afterExpiry);
      for(const report of reports.slice(1)) {
        await page.locator('.station-search-box input').fill(report.location.label.split(',')[0]);
        await page.locator('.station-search-box .search-result-item').first().click();
        await page.locator('.station-name').filter({hasText:report.location.label}).first().waitFor();
        assert(requests.some(u=>u.pathname===`/api/stations/${report.current_station.station_id}/current-summary`));
      }
      // New key avoids a previous successful cache entry; failure must show retry rather than substitute.
      const errorReport=structuredClone(reports[0]);errorReport.location.id='99887766';errorReport.location.label='Retry Fixture, MI';
      reports.push(errorReport);resolverFailures=Infinity;delay=400;
      await page.locator('.station-search-box input').fill('Retry Fixture');
      await page.locator('.station-search-box .search-result-item').first().click();
      await page.getByRole('status').filter({hasText:'Selecting local weather'}).waitFor();
      await page.getByRole('alert').filter({hasText:'Unable to select local weather: 503'}).waitFor();
      resolverFailures=0;
      await page.getByRole('button',{name:'Retry',exact:true}).click();
      await page.locator('.station-name').filter({hasText:'Retry Fixture, MI'}).first().waitFor();
      reports.pop();
      const separate=structuredClone(reports[0]);separate.location.id='99887768';separate.location.label='Separate Calendar Fixture, MI';
      separate.calendar_station={...separate.calendar_station,station_id:'KDTW'};reports.push(separate);
      await page.locator('.station-search-box input').fill('Separate Calendar Fixture');
      await page.locator('.station-search-box .search-result-item').first().click();
      await page.locator('.station-name').filter({hasText:separate.location.label}).first().waitFor();
      await page.getByRole('button',{name:'Previous day',exact:true}).click();
      await page.getByText('HOURLY HIGH / LOW',{exact:true}).waitFor();
      assert(requests.some(u=>u.pathname==='/api/stations/KDTW/day-summary'));
      await page.getByRole('button',{name:'Next day',exact:true}).click();reports.pop();
      const limited=structuredClone(reports[0]);limited.location.id='99887767';limited.location.label='Limited Fixture, MI';
      limited.current_station=null;reports.push(limited);
      await page.locator('.station-search-box input').fill('Limited Fixture');
      await page.locator('.station-search-box .search-result-item').first().click();
      await page.getByRole('status').filter({hasText:'Recent local weather observations are limited.'}).waitFor();reports.pop();
      console.log(`PASS ${width}px ${dark?'dark':'light'}: pilots, identity/date stability, ZIP, exact bypass, failure/retry`);
      await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
