// Sky preferences remembered in localStorage (wrapped: private mode and blocked
// storage must not break the page), plus the reduced-motion media query.
import { useEffect, useState } from 'react';
import type { RibbonMode, SkyStyle } from './scene';

const MOTION_KEY = 'weather.sky.motion';
const STYLE_KEY = 'weather.sky.style';
const RIBBON_KEY = 'weather.sky.ribbon';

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
// Scrubber track colors: daylight (default), the hour's conditions, or its feels-like comfort level.
export function getRibbonPref(): RibbonMode {
  const value = read(RIBBON_KEY);
  return value === 'conditions' || value === 'feels' ? value : 'daylight';
}
export function setRibbonPref(mode: RibbonMode) { write(RIBBON_KEY, mode); notify(); }

function reducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// { motion: user toggle, reduced: OS setting, animate: both allow it, style, ribbon }
export function useSkyPrefs() {
  const snapshot = () => ({ motion: getMotionPref(), reduced: reducedMotion(), style: getStylePref(), ribbon: getRibbonPref() });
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
