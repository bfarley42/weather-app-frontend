import { useLayoutEffect, type RefObject } from 'react';
import { cubicOut, motionQuery, revealDelay } from '../utils/chartMotion';

// The daylight DOM bars follow the same timing as the native ECharts bars.
export function useChartReveal(root: RefObject<HTMLElement | null>, day: string, duration: number) {
  useLayoutEffect(() => {
    const node = root.current;
    const media = window.matchMedia(motionQuery);
    if (!node || media.matches || !node.animate) return;
    const animations: Animation[] = [];
    const timing = { duration, easing: cubicOut };
    node.querySelectorAll('.daylight-bar').forEach(el => {
      animations.push(el.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], timing));
    });
    node.querySelectorAll('[data-reveal]').forEach(el => {
      const delay = revealDelay(Number(el.getAttribute('data-reveal')), duration);
      animations.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { delay, duration: 110, fill: 'backwards' }));
    });
    const cancel = () => animations.forEach(a => a.cancel());
    media.addEventListener('change', cancel);
    return () => { media.removeEventListener('change', cancel); cancel(); };
  }, [root, day, duration]);
}
