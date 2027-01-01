import { stationInstant } from './todayTemperature.ts';
export interface ConditionObservation {
  ts_local: string; ts_utc?: string; tmpf: number | null; dwpf: number | null; relh_pct: number | null;
  skyc1: string | null; wxcodes: string | null; precip_in: number | null;
  avg_wspd_mph: number | null; max_gust_mph: number | null; drct_deg: number | null; vsby_mi: number | null;
}
// Specific phenomena precede generic rain; unknown codes are not clear weather.
export function historicalCondition(sky: string | null, wx: string | null) {
  const code = wx?.trim().toUpperCase() ?? '';
  const phenomena: [string, string][] = [['TS','Thunderstorm'],['FZRA','Freezing Rain'],['FZDZ','Freezing Drizzle'],['PL','Ice Pellets'],['SG','Snow Grains'],['+SN','Heavy Snow'],['-SN','Light Snow'],['SN','Snow'],['GR','Hail'],['GS','Small Hail'],['+RA','Heavy Rain'],['-RA','Light Rain'],['RA','Rain'],['DZ','Drizzle'],['UP','Unknown Precipitation'],['FG','Fog'],['BR','Mist'],['HZ','Haze']];
  for (const [token, label] of phenomena) if (code.includes(token)) return label;
  if (code) return 'Unknown';
  return ({CLR:'Clear',SKC:'Clear',FEW:'Mostly Clear',SCT:'Partly Cloudy',BKN:'Mostly Cloudy',OVC:'Overcast',VV:'Overcast'} as Record<string,string>)[sky?.trim().toUpperCase() ?? ''] ?? 'Unknown';
}
export function parseConditions(data: unknown, date: string): ConditionObservation[] {
  if (!Array.isArray(data)) throw new Error('Invalid historical observations');
  return data.map(value => {
    if (!value || typeof value !== 'object') throw new Error('Invalid historical observation');
    const row = value as Record<string,unknown>;
    if (typeof row.ts_local !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?$/.test(row.ts_local) || row.ts_local.slice(0,10) !== date) throw new Error('Observations do not match selected local date');
    const number = (field: string) => { const v=row[field]; if(v==null)return null; if(typeof v!=='number'||!Number.isFinite(v))throw new Error('Invalid '+field); return v; };
    const text = (field: string) => { const v=row[field];if(v==null)return null;if(typeof v!=='string')throw new Error('Invalid '+field);return v; };
    const result = {...(typeof row.precip_from === 'string' ? {precip_from:row.precip_from} : {}),ts_local:row.ts_local,...(typeof row.ts_utc==='string'?{ts_utc:row.ts_utc}:{}),tmpf:number('tmpf'),dwpf:number('dwpf'),relh_pct:number('relh_pct'),skyc1:text('skyc1'),wxcodes:text('wxcodes'),precip_in:number('precip_in'),avg_wspd_mph:number('avg_wspd_mph'),max_gust_mph:number('max_gust_mph'),drct_deg:number('drct_deg'),vsby_mi:number('vsby_mi')};
    if(result.relh_pct!=null&&(result.relh_pct<0||result.relh_pct>100))throw new Error('Invalid humidity');
    if(result.precip_in!=null&&result.precip_in<0)throw new Error('Invalid precipitation');
    return result;
  }).sort((a,b)=>a.ts_local.localeCompare(b.ts_local)||(a.ts_utc&&b.ts_utc?utcInstant(a.ts_utc)-utcInstant(b.ts_utc):0));
}
export interface DayClockOptions { timezone?: string | null; calendarDayHours?: number | null }
export interface DayHourSlot { clock: string; start: number | null }
const nextDate = (date: string) => new Date(Date.parse(date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const utcInstant = (value: string) => Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + 'Z');
// A station-local calendar day has 23, 24 or 25 hourly slots. With the station's
// zone each slot is a real UTC hour, so a repeated fall-back clock hour gets two
// slots and a skipped spring-forward hour gets none. Without a zone, the backend's
// calendar_day_hours picks the US transition shape (02:00 skipped, 01:00 repeated).
export function dayHourSlots(date: string, {timezone, calendarDayHours}: DayClockOptions = {}): DayHourSlot[] {
  if (timezone) {
    const start = stationInstant(date + 'T00:00:00', timezone);
    const end = stationInstant(nextDate(date) + 'T00:00:00', timezone);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const clock = new Intl.DateTimeFormat('en-GB', {timeZone: timezone, hour: '2-digit', hourCycle: 'h23'});
      return Array.from({length: Math.round((end - start) / 3600000)}, (_, i) => ({clock: clock.format(start + i * 3600000).padStart(2, '0'), start: start + i * 3600000}));
    }
  }
  const hours = Array.from({length: 24}, (_, hour) => String(hour).padStart(2, '0'));
  if (calendarDayHours === 23) hours.splice(2, 1);
  if (calendarDayHours === 25) hours.splice(1, 0, '01');
  return hours.map(clock => ({clock, start: null}));
}
// Assign each observation to one slot: by UTC hour when ts_utc and the zone are
// known, otherwise by clock hour (first occurrence). Observations are never dropped.
function slotObservations(rows: ConditionObservation[], date: string, options: DayClockOptions) {
  const slots = dayHourSlots(date, options);
  const buckets = slots.map(() => [] as ConditionObservation[]);
  for (const row of rows) {
    const instant = row.ts_utc ? utcInstant(row.ts_utc) : NaN;
    let index = Number.isFinite(instant) ? slots.findIndex(slot => slot.start != null && instant >= slot.start && instant < slot.start + 3600000) : -1;
    if (index < 0) index = slots.findIndex(slot => slot.clock === row.ts_local.slice(11, 13));
    // A clock hour the day skips (02:xx on a spring-forward day) joins the slot before it.
    if (index < 0) { index = 0; slots.forEach((slot, i) => { if (slot.clock < row.ts_local.slice(11, 13)) index = i; }); }
    buckets[index].push(row);
  }
  return {slots, buckets};
}
// A clock hour that occurs twice (fall-back) is labelled with its zone
// abbreviation, e.g. "EDT" then "EST"; other slots get no suffix.
export function conditionTimeline(rows: ConditionObservation[], date: string, options: DayClockOptions = {}) {
  const {slots, buckets} = slotObservations(rows, date, options);
  const repeated = (clock: string) => slots.filter(slot => slot.clock === clock).length > 1;
  const zoneName = options.timezone ? new Intl.DateTimeFormat('en-US', {timeZone: options.timezone, timeZoneName: 'short'}) : null;
  const clockZone = (slot: DayHourSlot) => zoneName && slot.start != null && repeated(slot.clock) ? zoneName.formatToParts(slot.start).find(part => part.type === 'timeZoneName')?.value : undefined;
  return slots.map((slot, i) => {
    const zone = clockZone(slot);
    const tag: {clockZone?: string} = zone ? {clockZone: zone} : {};
    return buckets[i].length ? buckets[i].map(row => ({...row, ...tag})) : [{ts_local: date + 'T' + slot.clock + ':00:00', missing: true as const, slot: i, ...tag}];
  }).flat();
}
export function conditionHourCoverage(rows: ConditionObservation[], date: string, options: DayClockOptions = {}) {
  const {slots, buckets} = slotObservations(rows, date, options);
  const observed = buckets.filter(bucket => bucket.length).length;
  return {observed, total: slots.length, missing: slots.length - observed};
}
export function conditionBreakdown(rows: ConditionObservation[]) {
  const counts=new Map<string,number>();
  for(const row of rows){const label=historicalCondition(row.skyc1,row.wxcodes);if(label!=='Unknown')counts.set(label,(counts.get(label)??0)+1);}
  const total=Array.from(counts.values()).reduce((a,b)=>a+b,0);
  return Array.from(counts,([condition,count])=>({condition,count,percentage:Math.round(count/total*100)})).sort((a,b)=>b.count-a.count);
}
export function conditionPrecipitation(rows: ConditionObservation[]) {
  const values=rows.map(r=>r.precip_in).filter((v):v is number=>v!=null);
  const measured=values.filter(v=>v!==0.0001).reduce((a,b)=>a+b,0);
  return {amount:values.length?measured:null,trace:values.includes(0.0001),count:values.length};
}
export function historicalNarrative(rows: ConditionObservation[]) {
  if (!rows.length) return 'No observations available.';
  const breakdown = conditionBreakdown(rows);
  const dominant = breakdown.filter(item => item.count === breakdown[0]?.count).map(item => item.condition.toLowerCase()).slice(0, 2);
  const temps = rows.map(row => row.tmpf).filter((value): value is number => value != null);
  const gusts = rows.map(row => row.max_gust_mph).filter((value): value is number => value != null);
  const winds = rows.map(row => row.avg_wspd_mph).filter((value): value is number => value != null);
  const precip = conditionPrecipitation(rows);
  const parts = [dominant.length ? `Conditions were mostly ${dominant.join(' and ')}.` : 'Conditions were not reported.'];
  parts.push(temps.length ? `Temperatures ranged from ${Math.round(Math.min(...temps))}\u00b0F to ${Math.round(Math.max(...temps))}\u00b0F.` : 'Temperatures were not reported.');
  if (gusts.length && Math.max(...gusts) >= 25) {
    parts.push(`Gusts reached ${Math.round(Math.max(...gusts))} mph.`);
  } else if (precip.amount != null && (precip.amount > 0 || precip.trace)) {
    parts.push(precip.amount > 0 ? `Precipitation totaled ${precip.amount.toFixed(2)} inches${precip.trace ? ', plus a trace' : ''}.` : 'A trace of precipitation fell.');
  } else if (winds.length && Math.max(...winds) >= 15) {
    parts.push(`Winds reached ${Math.round(Math.max(...winds))} mph.`);
  }
  return parts.join(' ');
}
// The same summary for a forecast day, in the future tense.
export function forecastNarrative(rows: ConditionObservation[]) {
  if (!rows.length) return 'No forecast hours available.';
  const breakdown = conditionBreakdown(rows);
  const dominant = breakdown.filter(item => item.count === breakdown[0]?.count).map(item => item.condition.toLowerCase()).slice(0, 2);
  const temps = rows.map(row => row.tmpf).filter((value): value is number => value != null);
  const gusts = rows.map(row => row.max_gust_mph).filter((value): value is number => value != null);
  const winds = rows.map(row => row.avg_wspd_mph).filter((value): value is number => value != null);
  const precip = conditionPrecipitation(rows);
  const parts = [dominant.length ? `Expect mostly ${dominant.join(' and ')}.` : 'Conditions are not forecast.'];
  if (temps.length) parts.push(`Temperatures from ${Math.round(Math.min(...temps))}\u00b0F to ${Math.round(Math.max(...temps))}\u00b0F.`);
  if (gusts.length && Math.max(...gusts) >= 25) parts.push(`Gusts up to ${Math.round(Math.max(...gusts))} mph.`);
  else if (precip.amount != null && precip.amount >= 0.01) parts.push(`About ${precip.amount.toFixed(2)} inches of precipitation.`);
  else if (winds.length && Math.max(...winds) >= 15) parts.push(`Winds up to ${Math.round(Math.max(...winds))} mph.`);
  return parts.join(' ');
}
export function conditionIsDay(timestamp: string, timezone: string, sunrise?: string | null, sunset?: string | null): boolean | null {
  if (!sunrise || !sunset) return null;
  const seconds = (value: string) => {
    if (/T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)) {
      const [hour, minute, second] = value.slice(11).split(':').map(Number);
      return hour * 3600 + minute * 60 + second;
    }
    const parts = new Intl.DateTimeFormat('en-US', {timeZone: timezone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit'}).formatToParts(new Date(value));
    const number = (type: string) => Number(parts.find(part => part.type === type)?.value);
    return number('hour') * 3600 + number('minute') * 60 + number('second');
  };
  return seconds(timestamp) >= seconds(sunrise) && seconds(timestamp) < seconds(sunset);
}
