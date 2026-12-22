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
export function resolveDate(selected: string | null, today: string, lastForecast: string | null, earliest = '0001-01-01'): string {
  if (!selected || selected < earliest) return today;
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

// Calendar months use the same ISO dates as navigation. UTC avoids browser
// timezone offsets and daylight-saving transitions when laying out the grid.
export function calendarMonth(month: string, latest: string, earliest = '0001-01-01') {
  const first = month + '-01';
  const firstWeekday = new Date(first + 'T12:00:00Z').getUTCDay();
  const next = shiftDate(first, 31).slice(0, 7);
  const count = Number(shiftDate(next + '-01', -1).slice(-2));
  return {
    firstWeekday,
    previous: month <= earliest.slice(0, 7) ? null : shiftDate(first, -1).slice(0, 7),
    next: next > latest.slice(0, 7) ? null : next,
    days: Array.from({ length: count }, (_, i) => {
      const date = month + '-' + String(i + 1).padStart(2, '0');
      return { date, disabled: date < earliest || date > latest };
    }),
  };
}
