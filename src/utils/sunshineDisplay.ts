export function formatSunshineHours(hours: number | null | undefined) {
  return hours == null ? '--' : hours.toFixed(2);
}

// ts_local already carries the station's calendar date.
export function sunshineRowsForDate<T extends { ts_local: string }>(rows: T[], date?: string | null) {
  return date ? rows.filter(row => row.ts_local.slice(0, 10) === date) : [];
}
