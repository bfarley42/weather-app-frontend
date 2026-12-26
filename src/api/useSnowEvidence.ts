import { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { fetchSnowfall } from './snowfall';
import { addDays, type SnowfallResponse } from '../utils/snowfall';
import { precipFromCodes } from '../utils/nowConditions';
import { isTracePrecipitation } from '../utils/historicalPrecipitation';

interface Hour { ts_local: string; wxcodes: string | null; precip_in: number | null; estimated?: boolean }
interface Evidence {
  key: string;
  snowfall?: SnowfallResponse;
  seen: Set<string>;
  precipTraces: Set<string>;
}

export function useSnowEvidence(station: string, hourlyStation: string, start?: string, end?: string, live = false) {
  const key = [station, hourlyStation, start, end].join('|');
  const [result, setResult] = useState<Evidence>();
  useEffect(() => {
    if (!station || !start || !end || start > end) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      const data: Evidence = { key, seen: new Set(), precipTraces: new Set() };
      // Keep the hourly requests within the range limit. A failed source cannot erase another.
      for (let from = start; from <= end && !signal.aborted; from = addDays(from, 31)) {
        const last = addDays(from, 30);
        const to = last < end ? last : end;
        const query = new URLSearchParams({station: hourlyStation, start: from, end: to});
        const [snow, hours] = await Promise.allSettled([
          fetchSnowfall(station, from, to).catch(error => {
            if (signal.aborted) throw error;
            return fetchSnowfall(station, from, to);
          }),
          fetch(API_URL + '/api/weather/hourly?' + query, { signal }).then(async r => r.ok ? await r.json() as Hour[] : []),
        ]);
        if (signal.aborted) return;
        if (snow.status === 'fulfilled' && snow.value.station_id === station) {
          data.snowfall = { ...snow.value, days: [...(data.snowfall?.days ?? []), ...snow.value.days] };
        }
        if (hours.status === 'fulfilled' && Array.isArray(hours.value)) for (const h of hours.value) {
          const date = h.ts_local.slice(0, 10);
          if (h.estimated || date < from || date > to) continue;
          if (precipFromCodes(h.wxcodes).flags.snow) data.seen.add(date);
          if (isTracePrecipitation(h.precip_in)) data.precipTraces.add(date);
        }
      }
      if (!signal.aborted) setResult(data);
    };
    void load();
    const timer = live ? setInterval(load, 10 * 60 * 1000) : undefined;
    return () => { controller.abort(); clearInterval(timer); };
  }, [key, station, hourlyStation, start, end, live]);
  return result?.key === key ? result : undefined;
}
