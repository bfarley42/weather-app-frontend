export function formatSunshineHours(hours: number | null | undefined) {
  return hours == null ? '--' : hours.toFixed(2);
}
