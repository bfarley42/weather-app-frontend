// The 8 AM-6 PM day condition (backend api/daytime_condition.py), shared by past
// days, Today so far, and NWS forecast days so their icons agree everywhere.

export interface DaytimeCondition {
  weather_hours?: { snow?: number };
  label: string | null;
  sky_label: string | null;
  sky_code: string | null;
  wx_code: string | null;
  wind_modifier: 'Breezy' | 'Windy' | 'Very windy' | null;
  notes: string[];
  partial: boolean;
  window_end_hour: number;
  hours_observed: number;
  amounts_known: boolean;
  precip_in: number | null;
  precip_hours: number;
  cloud_cover_pct: number | null;
  sunshine_hours: number | null;
  sunshine_pct: number | null;
  sunshine_daylight_hours: number | null;
}

const WIND = new Set(['Breezy', 'Windy', 'Very windy']);
const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

// Lenient: an older or partial payload yields null fields, never a throw.
export function parseDaytimeCondition(value: unknown): DaytimeCondition | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const wind = text(row.wind_modifier);
  return {
    label: text(row.label),
    sky_label: text(row.sky_label),
    sky_code: text(row.sky_code),
    wx_code: text(row.wx_code),
    wind_modifier: wind && WIND.has(wind) ? wind as DaytimeCondition['wind_modifier'] : null,
    notes: Array.isArray(row.notes) ? row.notes.filter((note): note is string => typeof note === 'string' && !!note) : [],
    partial: row.partial === true,
    window_end_hour: num(row.window_end_hour) ?? 18,
    hours_observed: num(row.hours_observed) ?? 0,
    amounts_known: row.amounts_known !== false,
    precip_in: num(row.precip_in),
    precip_hours: num(row.precip_hours) ?? 0,
    cloud_cover_pct: num(row.cloud_cover_pct),
    sunshine_hours: num(row.sunshine_hours),
    sunshine_pct: num(row.sunshine_pct),
    sunshine_daylight_hours: num(row.sunshine_daylight_hours),
  };
}

// "Breezy · Morning fog · Rain until 11 AM": the line under the condition label.
export function daytimeSecondary(condition: DaytimeCondition | null | undefined): string | null {
  if (!condition) return null;
  const parts = [condition.wind_modifier, ...condition.notes].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

// Tooltip wording for the window a value covers.
export function daytimeWindowTitle(condition: DaytimeCondition | null | undefined, what: string): string {
  if (condition?.partial) {
    const end = condition.window_end_hour;
    const clock = `${(end - 1) % 12 + 1} ${end < 12 ? 'AM' : 'PM'}`;
    return `${what}, 8 AM to ${clock} so far`;
  }
  return `${what}, 8 AM to 6 PM`;
}
