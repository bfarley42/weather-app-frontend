// Our hourly rows are labelled with their hour bucket (an 18:53Z METAR is stored
// as 18:00). The METAR itself carries the real time as DDHHMMZ; recover it.

// Returns the UTC instant of the METAR's DDHHMMZ group: the latest such time
// that is not more than an hour after `now` (handles month boundaries).
export function metarObservedAt(metar: string | null | undefined, now: number): number | null {
  const match = metar?.match(/\b(\d{2})(\d{2})(\d{2})Z\b/);
  if (!match) return null;
  const [day, hour, minute] = match.slice(1).map(Number);
  if (day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const reference = new Date(now);
  for (let back = 0; back <= 2; back++) {
    const year = reference.getUTCFullYear();
    const month = reference.getUTCMonth() - back;
    const candidate = Date.UTC(year, month, day, hour, minute);
    if (new Date(candidate).getUTCDate() !== day) continue; // e.g. day 31 in a 30-day month
    if (candidate <= now + 3600000) return candidate;
  }
  return null;
}

export function formatStationClock(instant: number, timezone: string | null | undefined): string {
  const options: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', hour12: true };
  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: timezone || undefined }).format(instant);
  } catch {
    return new Intl.DateTimeFormat('en-US', options).format(instant);
  }
}
