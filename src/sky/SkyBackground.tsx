// Animated sky: a CSS gradient, one <canvas> for everything that moves, and a
// dark veil for readability. Drive it with a full `scene` (day replay) or with
// plain props (condition label, cover, precipitation, wind, time, sun times).
import { useEffect, useMemo, useRef } from 'react';
import { css, overlayAlpha, sceneFromProps, skyColors, veilBackground, type SceneProps, type SkyStyle } from './scene';
import { SkyRenderer } from './renderer';
import './sky.css';

export interface SkyBackgroundProps extends SceneProps {
  style?: SkyStyle;
  animate?: boolean;                    // false: one still frame
  faded?: boolean;                      // forecast days: softened
  fixed?: boolean;                      // full-viewport background (default) or fill the parent
  onStats?: (renderer: SkyRenderer) => void;
}

const MOBILE = '(max-width: 768px), (pointer: coarse)';

export default function SkyBackground(props: SkyBackgroundProps) {
  const { style = 'soft', animate = true, faded = false, fixed = true, onStats } = props;
  const scene = sceneFromProps(props);
  const sceneKey = JSON.stringify(scene);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => scene, [sceneKey]);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<SkyRenderer | null>(null);
  const loop = useRef<{ start: () => void; stop: () => void; resize: () => void } | null>(null);
  const live = useRef({ scene: stable, style, animate });
  live.current = { scene: stable, style, animate };

  // Renderer, sizing, and the frame loop (paused when hidden or offscreen).
  useEffect(() => {
    const el = box.current, cv = canvas.current;
    if (!el || !cv) return;
    const sky = new SkyRenderer(cv);
    renderer.current = sky;
    onStats?.(sky);
    const mobile = window.matchMedia?.(MOBILE).matches ?? false;
    const minFrame = mobile ? 1000 / 30 - 1 : 0;
    let frame = 0, last = 0, onscreen = true;

    const size = () => {
      const r = el.getBoundingClientRect();
      const { scene: s, style: st } = live.current;
      // Soft skies are blurry by design: on phones, render them at 1x (about half the pixels of 1.5x).
      sky.resize(r.width, r.height, Math.min(window.devicePixelRatio || 1, mobile ? (st === 'soft' ? 1 : 1.5) : 2));
      sky.draw(s, st, 0, false);
    };
    const tick = (now: number) => {
      frame = 0;
      if (!live.current.animate || document.hidden || !onscreen) return;
      frame = requestAnimationFrame(tick);
      if (now - last < minFrame) return;
      if (last) sky.adapt(now - last, Math.max(minFrame + 1, 1000 / 60));   // slow device: fewer particles
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      sky.draw(live.current.scene, live.current.style, dt, true);
    };
    const start = () => { if (!frame && live.current.animate && !document.hidden && onscreen) { last = 0; frame = requestAnimationFrame(tick); } };
    const stop = () => { if (frame) cancelAnimationFrame(frame); frame = 0; };

    const resize = new ResizeObserver(size);
    resize.observe(el);
    const seen = new IntersectionObserver(([entry]) => { onscreen = entry.isIntersecting; if (onscreen) start(); else stop(); });
    seen.observe(el);
    const visibility = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', visibility);
    size();
    start();
    loop.current = { start, stop, resize: size };
    return () => {
      stop(); resize.disconnect(); seen.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      renderer.current = null;
      loop.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The canvas resolution depends on the style on phones.
  useEffect(() => { loop.current?.resize(); }, [style]);

  // Still frames when not animating; restart the loop when motion comes back.
  useEffect(() => {
    if (animate) loop.current?.start();
    else { loop.current?.stop(); renderer.current?.draw(stable, style, 0, false); }
  }, [animate, stable, style]);

  const colors = skyColors(stable, style);
  const veil = overlayAlpha(stable, style);
  return (
    <div ref={box} className={`sky-background ${fixed ? 'sky-fixed' : ''} sky-${style} ${faded ? 'sky-faded' : ''}`}
      style={{ background: `linear-gradient(180deg, ${css(colors.top)} 0%, ${css(colors.bottom)} 100%)` }} aria-hidden="true">
      <canvas ref={canvas} className="sky-canvas" />
      <div className="sky-veil" style={{ background: veilBackground(stable, veil) }} />
    </div>
  );
}
