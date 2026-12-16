// Comfort scale for a feels-like temperature (°F): 12 levels from "Extremely cold" to
// "Extremely hot", one cold -> hot color ramp, the thermometer position and the two
// safety notes. Shared by the Today/past hero, forecast days, the 7-day strip and the
// sky scrubber (hour line and "Feels like" ribbon).
//
// Values are classified after rounding to whole degrees, the same rounding the cards
// use to display them, so the pill always agrees with the number next to it.

export interface ComfortLevel {
  index: number;      // 0 (Extremely cold) .. 11 (Extremely hot)
  label: string;
  min: number;        // lowest rounded °F in the level (-Infinity for the first)
  max: number;        // highest rounded °F in the level (Infinity for the last)
  color: string;      // pill background, thermometer bulb and fill, ribbon
  ink: string;        // pill text, >= 4.5:1 on color
}

const DARK = '#0f172a';
const LIGHT = '#ffffff';

const LEVELS: ComfortLevel[] = ([
  ['Extremely cold', -Infinity, -20, '#4c1d95', LIGHT],
  ['Very cold', -19, -1, '#6d28d9', LIGHT],
  ['Cold', 0, 19, '#2563eb', LIGHT],
  ['Chilly', 20, 39, '#38bdf8', DARK],
  ['Cool', 40, 54, '#2dd4bf', DARK],
  ['Mild', 55, 64, '#86efac', DARK],
  ['Comfortable', 65, 74, '#22c55e', DARK],
  ['Warm', 75, 82, '#fde047', DARK],
  ['Very warm', 83, 89, '#fbbf24', DARK],
  ['Hot', 90, 99, '#f97316', DARK],
  ['Very hot', 100, 109, '#dc2626', LIGHT],
  ['Extremely hot', 110, Infinity, '#7f1d1d', LIGHT],
] as const).map(([label, min, max, color, ink], index) => ({ index, label, min, max, color, ink }));

export const COMFORT_LEVELS: readonly ComfortLevel[] = LEVELS;

const usable = (f: number | null | undefined): f is number => typeof f === 'number' && Number.isFinite(f);

export function comfortLevel(feelsLikeF: number | null | undefined): ComfortLevel | null {
  if (!usable(feelsLikeF)) return null;
  const f = Math.round(feelsLikeF);
  return LEVELS.find(level => f <= level.max) ?? LEVELS[LEVELS.length - 1];
}

// Thermometer fill (0..1): each level gets an equal twelfth of the tube, and the value
// moves through its level linearly. The open-ended levels span 20 °F (-40 to -20 and
// 110 to 130) and clamp beyond that.
const OPEN_SPAN = 20;
export function comfortPosition(feelsLikeF: number | null | undefined): number | null {
  const level = comfortLevel(feelsLikeF);
  if (!level || !usable(feelsLikeF)) return null;
  const lo = Number.isFinite(level.min) ? level.min - 0.5 : level.max + 0.5 - OPEN_SPAN;
  const hi = Number.isFinite(level.max) ? level.max + 0.5 : level.min - 0.5 + OPEN_SPAN;
  const within = Math.min(1, Math.max(0, (feelsLikeF - lo) / (hi - lo)));
  return (level.index + within) / LEVELS.length;
}

// Safety notes at the extremes. NWS: exposed skin can freeze in about 30 minutes at a
// wind chill of -19 °F (its 0 °F / 15 mph example); heat index "Danger" starts at 103 °F.
export const FROSTBITE_AT = -20;
export const HEAT_DANGER_AT = 103;
export function comfortWarning(feelsLikeF: number | null | undefined): 'Frostbite risk' | 'Heat danger' | null {
  if (!usable(feelsLikeF)) return null;
  const f = Math.round(feelsLikeF);
  return f <= FROSTBITE_AT ? 'Frostbite risk' : f >= HEAT_DANGER_AT ? 'Heat danger' : null;
}

// WCAG 2 contrast ratio between two #rrggbb colors (tests check every pill).
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, bl] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
