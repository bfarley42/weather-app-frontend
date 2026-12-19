// The one feels-like formula on the frontend, the same as the backend's (api/hour_gaps.py
// feels_like_f, used by api/hour_rows.py for every hourly row): NWS wind chill at or below 50 F
// with wind above 3 mph, NWS heat index (Rothfusz with its adjustments) at 80 F and above,
// otherwise the temperature. Null only when the temperature is missing.

export function heatIndexF(tempF: number, rh: number): number {
  const simple = 0.5 * (tempF + 61 + (tempF - 68) * 1.2 + rh * 0.094);
  if ((simple + tempF) / 2 < 80) return simple;
  const T = tempF, R = rh;
  let hi = -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R - 0.00683783 * T * T
    - 0.05481717 * R * R + 0.00122874 * T * T * R + 0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
  if (R < 13 && T >= 80 && T <= 112) hi -= ((13 - R) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
  else if (R > 85 && T >= 80 && T <= 87) hi += ((R - 85) / 10) * ((87 - T) / 5);
  return hi;
}

export function feelsLikeF(tempF: number | null | undefined, rh: number | null | undefined,
                           windMph: number | null | undefined): number | null {
  if (tempF == null || !Number.isFinite(tempF)) return null;
  const wind = windMph != null && Number.isFinite(windMph) ? windMph : null;
  if (tempF <= 50 && wind != null && wind > 3) {
    const v = wind ** 0.16;
    return 35.74 + 0.6215 * tempF - 35.75 * v + 0.4275 * tempF * v;
  }
  if (tempF >= 80 && rh != null && Number.isFinite(rh)) return heatIndexF(tempF, rh);
  return tempF;
}
