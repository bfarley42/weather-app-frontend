// Run against the existing Vite and API servers. No application test route is added.
// PLAYWRIGHT_MODULE may point to a temporary npm-cache installation.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
console.log('Browser launched');
const screenshots = join(tmpdir(), 'weather-condition-modal-review');
await mkdir(screenshots, { recursive: true });
const cases = [['PASI','2026-10-11'], ['KORD','2026-10-11'], ['KORD','2026-10-12']];
try {
  for (const [station,date] of cases) {
    console.log('Loading '+station+' '+date);
    const response = await fetch(`http://127.0.0.1:8000/api/stations/${station}/day-summary?date=${date}`, {signal:AbortSignal.timeout(20000)});
    assert.equal(response.status,200);
    const day = await response.json();
    for (const width of [1280,360]) for (const darkMode of [false,true]) {
      const page = await browser.newPage({ viewport: { width,height:900 } });
      const errors=[];
      page.on('pageerror',error=>{errors.push(error.message);console.log('Page error: '+error.message);});
      page.on('response',response=>{if(response.status()>=400)console.log('HTTP '+response.status()+' '+new URL(response.url()).pathname);});
      page.on('requestfailed',request=>console.log('Request failed: '+new URL(request.url()).pathname+' '+request.failure()?.errorText));
      // Route the live response through Playwright to avoid headless Edge's
      // local-network permission prompt. Values still come from the actual API.
      await page.route('http://localhost:8000/**',async route=>{
        const response=await route.fetch({url:route.request().url().replace('localhost','127.0.0.1')});
        await route.fulfill({response});
      });
      await page.addInitScript(props=>{window.reviewProps=props;}, {
        stationId:station,stationName:day.station_name,timezone:day.timezone,historicalDay:day,darkMode,
      });
      await page.route('**/__condition-review',route=>route.fulfill({contentType:'text/html',body:`
        <html><body><div id="root"></div><script type="module">
        import RefreshRuntime from '/@react-refresh';
        RefreshRuntime.injectIntoGlobalHook(window);
        window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
        window.__vite_plugin_react_preamble_installed__=true;
        import React from '/node_modules/.vite/deps/react.js';
        import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
        import '/src/App.css';
        import '/src/components/StationSummaryCard.css';
        const {default:Modal}=await import('/src/components/ConditionSummary24HModal.tsx');
        function Review(){const [open,setOpen]=React.useState(true);return React.createElement(Modal,{...window.reviewProps,isOpen:open,onClose:()=>setOpen(false)});}
        ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Review));
        </script></body></html>`}));
      await page.goto('http://localhost:5173/__condition-review');
      console.log('Opened '+station+' '+width+' '+darkMode);
      await page.locator('.narrative-text').waitFor().catch(async error=>{
        console.log('Rendered body: '+(await page.locator('body').innerText()).slice(0,500));
        throw error;
      });
      assert.equal(await page.locator('.timeline-hour').count(),24);
      const brief=await page.locator('.narrative-text').innerText();
      assert.ok(brief.split(/\s+/).length>=20 && brief.split(/\s+/).length<=30,brief);
      assert.ok(!(await page.locator('.condition-modal').innerText()).includes('samples'));
      assert.match(await page.locator('.stats-grid').innerText(),/hourly high \/ low/i);
      const metrics=await page.evaluate(()=>{
        const strip=document.querySelector('.timeline-strip');
        const before=strip.scrollLeft;
        strip.scrollLeft=strip.scrollWidth;
        const last=strip.lastElementChild.getBoundingClientRect(),box=strip.getBoundingClientRect();
        const root=document.querySelector('.condition-modal');
        return {before,after:strip.scrollLeft,lastVisible:last.right<=box.right+1,
          documentOverflow:document.documentElement.scrollWidth>innerWidth,
          modalOverflow:root.scrollWidth>root.clientWidth,
          overflowing:Array.from(root.querySelectorAll('*')).filter(node=>!node.closest('.timeline-strip')&&node.getBoundingClientRect().right>root.getBoundingClientRect().right+1).map(node=>({className:node.className,width:node.getBoundingClientRect().width,right:node.getBoundingClientRect().right})).slice(0,12)};
      });
      assert.ok(metrics.after>metrics.before);
      assert.ok(metrics.lastVisible);
      assert.ok(!metrics.documentOverflow && !metrics.modalOverflow,JSON.stringify(metrics));
      const contrast=await page.evaluate(()=>{
        const luminance=color=>{const values=color.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>{n/=255;return n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4;});return values[0]*.2126+values[1]*.7152+values[2]*.0722;};
        return ['.timeline-label','.timeline-hint','.duration-pct','.stat-label','.narrative-text'].map(selector=>{
          const node=document.querySelector(selector);let parent=node;
          while(getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)')parent=parent.parentElement;
          const a=luminance(getComputedStyle(node).color),b=luminance(getComputedStyle(parent).backgroundColor);
          return {selector,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
        });
      });
      for (const item of contrast) assert.ok(item.ratio>=4.5,JSON.stringify(item));
      const nightBars=await page.evaluate(async()=>{
        const {conditionIsDay,historicalCondition}=await import('/src/utils/historicalConditions.ts');
        const {timelineConditionColor,getConditionStyle}=await import('/src/utils/conditionPresentation.ts');
        const props=window.reviewProps,day=props.historicalDay;
        const rows=await (await fetch(`http://localhost:8000/api/weather/hourly-day?station=${props.stationId}&date=${day.local_date}`)).json();
        const bars=Array.from(document.querySelectorAll('.timeline-hour:not([aria-disabled]) .timeline-bar'));
        const luminance=color=>{const values=color.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});return values[0]*.2126+values[1]*.7152+values[2]*.0722;};
        return rows.flatMap((row,index)=>{
          const condition=historicalCondition(row.skyc1,row.wxcodes);
          if(!['Clear','Mostly Clear'].includes(condition)||conditionIsDay(row.ts_local,day.timezone,day.sunrise,day.sunset)!==false)return [];
          const style=getConditionStyle(row.skyc1,row.wxcodes,props.darkMode);
          const expected=timelineConditionColor(condition,props.darkMode?style.colorDark:style.color,props.darkMode,false);
          const actual=getComputedStyle(bars[index]).backgroundColor;
          const probe=document.createElement('span');probe.style.color=expected;document.body.append(probe);
          const expectedRgb=getComputedStyle(probe).color;probe.remove();
          const a=luminance(actual),b=luminance(getComputedStyle(document.querySelector('.condition-modal')).backgroundColor);
          return [{condition,matches:actual===expectedRgb,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)}];
        });
      });
      for(const bar of nightBars){assert.ok(bar.matches);assert.ok(bar.ratio>=3,JSON.stringify(bar));}
      await page.screenshot({path:join(screenshots,`${station}-${date}-${width}-${darkMode?'dark':'light'}.png`)});
      await page.locator('.timeline-strip').evaluate(strip=>{strip.scrollLeft=0;});
      await page.screenshot({path:join(screenshots,`${station}-${date}-${width}-${darkMode?'dark':'light'}-start.png`)});
      const missing=await page.locator('.timeline-hour[aria-disabled="true"]').count();
      if (date==='2026-10-12') assert.ok(missing>0);
      await page.locator('.timeline-hour:not([aria-disabled])').first().click();
      await page.locator('.metar-modal').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.metar-modal').waitFor({state:'detached'});
      assert.equal(await page.locator('.condition-modal').count(),1);
      assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
      await page.keyboard.press('Escape');
      await page.locator('.condition-modal').waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({station,date,width,darkMode,missing,nightBars:nightBars.length,words:brief.split(/\s+/).length,minTextContrast:Math.min(...contrast.map(item=>item.ratio)).toFixed(2)}));
      await page.close();
    }
  }
  console.log('Screenshots: '+screenshots);
} finally { await browser.close(); }
