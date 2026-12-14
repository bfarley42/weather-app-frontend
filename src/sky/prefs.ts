// Sky preferences remembered in localStorage (wrapped: private mode and blocked
// storage must not break the page), plus the reduced-motion media query.
import { useEffect, useState } from 'react';
import type { SkyStyle } from './scene';

const MOTION_KEY = 'weather.sky.motion';
const STYLE_KEY = 'weather.sky.style';

function read(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* storage unavailable */ }
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(fn => fn());

export function getMotionPref(): boolean { return read(MOTION_KEY) !== 'off'; }
export function setMotionPref(on: boolean) { write(MOTION_KEY, on ? 'on' : 'off'); notify(); }
export function getStylePref(): SkyStyle { return read(STYLE_KEY) === 'papercut' ? 'papercut' : 'soft'; }
export function setStylePref(style: SkyStyle) { write(STYLE_KEY, style); notify(); }

function reducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// { motion: user toggle, reduced: OS setting, animate: both allow it, style }
export function useSkyPrefs() {
  const snapshot = () => ({ motion: getMotionPref(), reduced: reducedMotion(), style: getStylePref() });
  const [state, setState] = useState(snapshot);
  useEffect(() => {
    const update = () => setState(snapshot());
    listeners.add(update);
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    query?.addEventListener?.('change', update);
    return () => { listeners.delete(update); query?.removeEventListener?.('change', update); };
  }, []);
  return { ...state, animate: state.motion && !state.reduced };
}
