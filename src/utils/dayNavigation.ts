// Day navigation: past days are observed history, today is live, and future days
// (up to the last day on the NWS 7-day strip) are forecasts.

export type DayMode = 'history' | 'today' | 'forecast';

export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function dayMode(date: string, today: string): DayMode {
  return date < today ? 'history' : date === today ? 'today' : 'forecast';
}

// The last navigable forecast date: the last date on the strip, never beyond
// today+7, and only if it is after today. Null when the forecast is unknown.
export function lastForecastDate(stripDates: string[], today: string): string | null {
  const latest = [...stripDates].sort().pop();
  if (!latest || latest <= today) return null;
  const cap = shiftDate(today, 7);
  return latest > cap ? cap : latest;
}

// A selected date that is no longer valid (the forecast shrank, or midnight
// passed) falls back to today.
export function resolveDate(selected: string | null, today: string, lastForecast: string | null): string {
  if (!selected) return today;
  if (selected <= today) return selected;
  return lastForecast && selected <= lastForecast ? selected : today;
}

// Next day, or null when "Next day" should be disabled.
export function nextDate(date: string, today: string, lastForecast: string | null): string | null {
  const next = shiftDate(date, 1);
  if (next <= today) return next;
  return lastForecast && next <= lastForecast ? next : null;
}

// Previous day: from a forecast day this walks back toward (and through) today.
export function prevDate(date: string): string {
  return shiftDate(date, -1);
}
