import { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { fetchSnowfall } from './snowfall';
import { addDays, type SnowfallResponse } from '../utils/snowfall';
import { isTracePrecipitation } from '../utils/historicalPrecipitation';

interface Hour { ts_local: string; precip_in: number | null; estimated?: boolean }
interface Evidence {
  key: string;
  snowfall?: SnowfallResponse;
  precipTraces: Set<string>;
}

export function useSnowEvidence(station: string, hourlyStation: string, start?: string, end?: string, live = false, rainHistory = false) {
  const key = [station, hourlyStation, start, end, rainHistory, live].join('|');
  const [result, setResult] = useState<Evidence>();
  useEffect(() => {
    if (!station || !start || !end || start > end) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      const data: Evidence = { key, precipTraces: new Set() };
      // Keep the hourly requests within the range limit. A failed source cannot erase another.
      for (let from = start; from <= end && !signal.aborted; from = addDays(from, 31)) {
        const last = addDays(from, 30);
        const to = last < end ? last : end;
        // Daily ACIS rows can encode traces as zero. Check station hours for history.
        const week = addDays(end, -6);
        const query = new URLSearchParams({station: hourlyStation, start: live && from < week ? week : from, end: to});
        const [snow, hours] = await Promise.allSettled([
          rainHistory ? undefined : fetchSnowfall(station, from, to).catch(error => {
            if (signal.aborted || live) throw error;
            return fetchSnowfall(station, from, to);
          }).then(report => {
            // Snow is independent of the optional hourly trace check.
            if (live && !signal.aborted && report.station_id === station)
              setResult({ key, snowfall: report, precipTraces: new Set() });
            return report;
          }),
          live || rainHistory ? fetch(API_URL + '/api/weather/hourly?' + query, { signal: live ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : signal }).then(async r => r.ok ? await r.json() as Hour[] : []) : [],
        ]);
        if (signal.aborted) return;
        if (snow.status === 'fulfilled' && snow.value?.station_id === station) {
          data.snowfall = { ...snow.value, days: [...(data.snowfall?.days ?? []), ...snow.value.days] };
        }
        if (hours.status === 'fulfilled' && Array.isArray(hours.value)) for (const h of hours.value) {
          const date = h.ts_local.slice(0, 10);
          if (h.estimated || date < from || date > to) continue;
          if (isTracePrecipitation(h.precip_in)) data.precipTraces.add(date);
        }
      }
      if (!signal.aborted) setResult(data);
    };
    void load();
    const timer = live ? setInterval(load, 10 * 60 * 1000) : undefined;
    return () => { controller.abort(); clearInterval(timer); };
  }, [key, station, hourlyStation, start, end, live, rainHistory]);
  return result?.key === key ? result : undefined;
}
