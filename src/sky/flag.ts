// ?sky=1 (or ?sky=soft / ?sky=papercut) turns on the animated sky on the day views.
// Tiny on purpose: it ships in the main bundle; everything else in src/sky loads lazily.
export function skyFlag(search = typeof window === 'undefined' ? '' : window.location.search) {
  const value = new URLSearchParams(search).get('sky');
  return {
    on: value != null && value !== '0' && value !== 'off',
    style: value === 'soft' || value === 'papercut' ? value as 'soft' | 'papercut' : null,
  };
}

// Runs `then` once the browser is idle after the first paint, so the sky never delays the hero.
export function afterPaint(then: () => void): () => void {
  let cancelled = false;
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const frame = requestAnimationFrame(() => {
    if (cancelled) return;
    if (idle) idle(() => { if (!cancelled) then(); }, { timeout: 1500 });
    else setTimeout(() => { if (!cancelled) then(); }, 200);
  });
  return () => { cancelled = true; cancelAnimationFrame(frame); };
}
