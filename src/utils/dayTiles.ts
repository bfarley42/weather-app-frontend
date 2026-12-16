// Day-view tiles cover the shown calendar day only: Today from midnight to now,
// a past day in full. These helpers derive Today's averages from the summary's
// hourly rows (the last 24 hours, which always include all of today so far).

export interface TodayHourRow {
  ts_local: string | null;
  wind_speed_mph: number | null;
  humidity_pct: number | null;
  dewpoint_f: number | null;
}

export interface DayAverages {
  windMph: number | null;
  humidityPct: number | null;
  dewpointF: number | null;
}

const mean = (values: (number | null)[]): number | null => {
  const known = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return known.length ? known.reduce((sum, v) => sum + v, 0) / known.length : null;
};

/** Averages over the rows whose local timestamp falls on `localDate` (YYYY-MM-DD). */
export function calendarDayAverages(rows: TodayHourRow[] | null | undefined, localDate: string | null | undefined): DayAverages {
  const day = localDate ? (rows ?? []).filter(row => row.ts_local?.slice(0, 10) === localDate) : [];
  return {
    windMph: mean(day.map(row => row.wind_speed_mph)),
    humidityPct: mean(day.map(row => row.humidity_pct)),
    dewpointF: mean(day.map(row => row.dewpoint_f)),
  };
}

/** Forecast-day precipitation tile: the expected amount when NWS gives one, else the chance. */
export function forecastPrecipTile(precipIn: number | null, chancePct: number | null): { value: string; label: string } {
  const chance = chancePct != null ? `${Math.round(chancePct)}%` : null;
  if (precipIn != null) return { value: `${precipIn.toFixed(2)}"`, label: chance ? `PRECIP · ${chance}` : 'PRECIP' };
  return { value: chance ?? '--', label: 'PRECIP CHANCE' };
}

/** "2026-12-14" -> "Mon, Dec 14, 2026" for modal subtitles (the date is already station-local). */
export function formatDayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
