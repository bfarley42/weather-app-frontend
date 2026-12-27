import { sunshineColor } from './chartDesign.ts';

export function formatSunshineHours(hours: number | null | undefined) {
  return hours == null ? '--' : hours.toFixed(2);
}

export function sunshineBarStyle(factor: number | null) {
  if (factor == null || factor <= 0) return null;
  const background = sunshineColor(factor);
  return { height: factor * 100 + '%', minHeight: 6, background };
}

export function sunshineHeadline(hours: number | null | undefined) {
  if (hours == null) return { value: '--', unit: 'hrs' };
  if (hours < 0.1) return { value: String(Math.round(hours * 60)), unit: 'min' };
  return { value: formatSunshineHours(hours), unit: 'hrs' };
}
