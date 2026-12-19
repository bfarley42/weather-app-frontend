export function stationDate(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// The API supplies station-local timestamps. Keep actual rows, including both
// occurrences of a repeated fall-back hour; never synthesize observations.
export function todayObservations<T extends { ts_local: string }>(rows: T[], date: string): T[] {
  return rows.filter(row => row.ts_local.slice(0, 10) === date);
}

interface TemperatureObservation {
  ts_local: string;
  ts_utc?: string;
  tmpf: number | null;
  dwpf?: number | null;
  relh_pct: number | null;
  avg_wspd_mph: number | null;
  feelslike_f?: number | null;
}

// Calendar-day evidence retains UTC identity. The legacy hours endpoint adds
// stored feels-like values; match measurements as well as the local clock so
// repeated fall-back hours cannot swap different observations.
export function withStoredFeelsLike<T extends TemperatureObservation>(day: T[], hours: TemperatureObservation[]) {
  const key = (row: TemperatureObservation) => JSON.stringify([row.ts_local, row.tmpf, row.dwpf, row.relh_pct, row.avg_wspd_mph]);
  const values = new Map<string, (number | null)[]>();
  for (const row of hours) {
    const entries = values.get(key(row)) ?? [];
    entries.push(row.feelslike_f ?? null);
    values.set(key(row), entries);
  }
  // Never blank a value the row already has: stored, else the row's own (the backend computes one).
  return day.map(row => ({ ...row, feelslike_f: values.get(key(row))?.shift() ?? row.feelslike_f ?? null }));
}

export function observationInstant(row: { ts_utc?: string; ts_local: string }, timezone: string, after = -Infinity) {
  if (row.ts_utc) return Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(row.ts_utc) ? row.ts_utc : `${row.ts_utc}Z`);
  return stationInstant(row.ts_local, timezone, after);
}

// Resolve a local clock reading in its IANA zone, independently of the browser.
// Later repeated hours use the later instant, retaining chronological API order.
export function stationInstant(local: string, timezone: string, after = -Infinity): number {
  if (/(Z|[+-]\d{2}:\d{2})$/.test(local)) return Date.parse(local);
  const wall = Date.parse(`${local}Z`);
  const candidates = new Set<number>();
  for (const shift of [-36, 0, 36]) {
    const sample = Math.floor((wall + shift * 3600000) / 1000) * 1000;
    const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(sample);
    const part = (type: string) => parts.find(p => p.type === type)!.value;
    const displayed = Date.parse(`${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}:${part('second')}Z`);
    candidates.add(wall - (displayed - sample));
  }
  const matches = [...candidates].filter(value => {
    const date = new Date(value);
    return stationDate(date, timezone) === local.slice(0, 10) &&
      new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date) === local.slice(11, 19);
  }).sort((a, b) => a - b);
  return matches.find(value => value > after) ?? matches[0] ?? NaN;
}
