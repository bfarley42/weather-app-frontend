// Original modal timings, in milliseconds. ECharts cubicOut is 1 - (1 - t)^3.
export const chartDuration = { temperature: 800, wind: 600, precipitation: 800, snow: 600, sunshine: 600 };
export const cubicOut = 'cubic-bezier(0.333333, 1, 0.666667, 1)';
export const motionQuery = '(prefers-reduced-motion: reduce)';

export function revealDelay(fraction: number, duration: number) {
  return duration * (1 - Math.cbrt(1 - Math.min(1, Math.max(0, fraction))));
}

export function openingDuration(duration: number, reduced: boolean, firstRender: boolean) {
  return reduced || !firstRender ? 0 : duration;
}
