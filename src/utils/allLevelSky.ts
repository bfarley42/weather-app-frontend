// All-level sky for Today's current hour. An ASOS ceilometer sees only below 12,000 ft, so a report
// of CLR, FEW or SCT can miss a higher deck. KARB on 2026-12-19: 11:53 OVC047, 12:53 CLR, 13:53 FEW120,
// under a mostly cloudy sky. For reports whose sky is only the ceilometer's (see
// metarSkySensorLimited) the NWS gridpoint skyCover (all levels) for the current hour raises the sky
// when it shows more cloud. It never lowers what the station saw, and precipitation is untouched
// (reports and radar decide that). Not keyed on AUTO: KARB's staffed-tower reports (191753Z 19011KT
// 10SM CLR, no AUTO) carry the same ceilometer sky, and NWS's 5-minute records have no raw text.
// Pure functions; tested in tests/allLevelSky.test.mjs.

export const SKY_ANALYSIS_NOTE = 'Sky: NWS analysis — station sensor sees only below 12,000 ft';
export const ERA5_SKY_NOTE = 'Sky: ERA5 reanalysis (Copernicus) — station sensor sees only below 12,000 ft';

/** Note for an hour whose sky the backend raised (sky_source 'nws_grid' or 'era5'); null when it wasn't. */
export function skyNoteFor(source: string | null | undefined): string | null {
  return source === 'era5' ? ERA5_SKY_NOTE : source === 'nws_grid' ? SKY_ANALYSIS_NOTE : null;
}

const RANK: Record<string, number> = { CLR: 0, FEW: 1, SCT: 2, BKN: 3, OVC: 4 };
const BLENDABLE = new Set(['CLR', 'FEW', 'SCT']);
const NORMAL: Record<string, string> = { NCD: 'CLR', VV: 'OVC' };   // SKC / NSC: an observer's sky, kept

/** Grid cover (%) -> sky code, with the NWS ranges the backend uses (api/daytime_condition.py
 *  SKY_LABELS): 0-6 CLR, 7-31 FEW, 32-69 SCT, 70-94 BKN, 95-100 OVC. */
export function coverCode(pct: number): string {
  const whole = Math.round(pct);
  return whole <= 6 ? 'CLR' : whole <= 31 ? 'FEW' : whole <= 69 ? 'SCT' : whole <= 94 ? 'BKN' : 'OVC';
}

/** The grid's sky cover for the UTC hour containing `now`, from the live observation's hourly context. */
export function gridCoverAt(context: { time: string; sky_cover_pct?: number | null }[] | null | undefined,
                            now: number): number | null {
  const hour = Math.floor(now / 3600000) * 3600000;
  for (const point of context ?? []) {
    if (Date.parse(point.time) === hour) {
      const pct = point.sky_cover_pct;
      return typeof pct === 'number' && Number.isFinite(pct) ? pct : null;
    }
  }
  return null;
}

const SKY_GROUP = /^(CLR|SKC|NCD|NSC|FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)?(CB|TCU|\/\/\/)?$/;

/** The METAR's sky is only what a ceilometer sees: CLR (the sensor's "nothing below 12,000 ft") or
 *  layers all at or below 12,000 ft (FEW120 and lower). False when it reports SKC/NSC (an observer's
 *  sky) or any layer above 12,000 ft; null when there is no METAR, no sky group, or a layer height is missing. */
export function metarSkySensorLimited(metar: string | null | undefined): boolean | null {
  const tokens = String(metar ?? '').trim().split(/\s+/);
  if (tokens.length < 3 || !tokens.some(t => /^\d{6}Z$/.test(t))) return null;
  const body = tokens.slice(1, tokens.includes('RMK') ? tokens.indexOf('RMK') : undefined);
  const groups = body.map(t => t.match(SKY_GROUP)).filter((m): m is RegExpMatchArray => m != null);
  if (!groups.length) return null;
  let known = true;
  for (const [, amount, height] of groups) {
    if (amount === 'SKC' || amount === 'NSC') return false;
    if (amount === 'CLR' || amount === 'NCD') continue;
    if (!height || height === '///') { known = false; continue; }
    if (Number(height) > 120) return false;
  }
  return known ? true : null;
}

/** The report's sky, raised to the grid's when the sky is only the ceilometer's (`sensorLimited`),
 *  says CLR/FEW/SCT, and the grid shows more cloud. `applied` is true only when the grid changed it. */
export function allLevelSky(skyCode: string | null | undefined, sensorLimited: boolean | null | undefined,
                            gridPct: number | null | undefined): { skyCode: string | null; applied: boolean } {
  const upper = (skyCode ?? '').toUpperCase();
  const sky = NORMAL[upper] ?? upper;
  if (sensorLimited !== true || gridPct == null || !Number.isFinite(gridPct) || !BLENDABLE.has(sky)) {
    return { skyCode: skyCode ?? null, applied: false };
  }
  const grid = coverCode(gridPct);
  return RANK[grid] > RANK[sky] ? { skyCode: grid, applied: true } : { skyCode: skyCode ?? null, applied: false };
}

// A condition label that only names the sky (NWS text or ours), so it can follow the new sky.
// Labels naming weather ("Fog/Mist", "Haze", "Light Snow") are kept.
const SKY_ONLY_LABEL = /^(clear|fair|sunny|mostly (clear|sunny|cloudy)|partly (cloudy|sunny)|a few clouds|cloudy|overcast)$/i;

/** Apply the all-level sky to one described report (codes, label, precipitation). The label follows
 *  the new sky only when nothing is falling and the label named only the sky. */
export function withAllLevelSky<T extends { skyCode: string | null; label: string | null; precip: unknown }>(
  report: T, sensorLimited: boolean | null | undefined, gridPct: number | null | undefined,
  skyLabel: (sky: string | null) => string | null,
): T & { skyAnalysis: boolean } {
  const sky = allLevelSky(report.skyCode, sensorLimited, gridPct);
  if (!sky.applied) return { ...report, skyAnalysis: false };
  const relabel = report.precip == null && (report.label == null || SKY_ONLY_LABEL.test(report.label.trim()));
  return { ...report, skyCode: sky.skyCode, label: relabel ? skyLabel(sky.skyCode) : report.label, skyAnalysis: true };
}
