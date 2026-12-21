// ts_local already carries the station's calendar date.
export function rowsForStationDate<T extends { ts_local: string }>(rows: T[], date?: string | null) {
  return date ? rows.filter(row => row.ts_local.slice(0, 10) === date) : [];
}
