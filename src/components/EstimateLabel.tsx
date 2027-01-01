import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Estimate } from '../utils/estimates';
import './EstimateLabel.css';

export function EstimateLabel({ source, missing = false }: { source?: Estimate | string | null; missing?: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const touch = useRef(false);
  useEffect(() => {
    if (!anchor) return;
    const close = () => setAnchor(null);
    const outside = (event: Event) => {
      if (!button.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', close, true);
    };
  }, [anchor]);
  const text = typeof source === 'string' ? source : source?.text;
  if (!text) return null;
  if (missing || (typeof source === 'object' && source?.method === 'low_gauge')) {
    return <small className="reading-reason">{text}</small>;
  }
  return <>
    <button ref={button} type="button" className="reading-est" aria-label={text} aria-expanded={!!anchor}
      onPointerDown={e => { touch.current = e.pointerType === 'touch'; }}
      onPointerEnter={e => {
        touch.current = e.pointerType === 'touch';
        if (!touch.current) setAnchor(e.currentTarget.getBoundingClientRect());
      }}
      onPointerLeave={e => { if (e.pointerType !== 'touch') setAnchor(null); }}
      onFocus={e => { if (!touch.current || e.currentTarget.matches(':focus-visible')) setAnchor(e.currentTarget.getBoundingClientRect()); }}
      onBlur={() => setAnchor(null)}
      onClick={e => { e.stopPropagation(); setAnchor(touch.current && anchor ? null : e.currentTarget.getBoundingClientRect()); }}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setAnchor(null); }}>
      est.
    </button>
    {anchor && createPortal(<span role="tooltip" className="reading-source" style={{
      left: Math.max(8,Math.min(anchor.left,window.innerWidth-272)),
      top: anchor.top < 90 ? anchor.bottom + 4 : undefined,
      bottom: anchor.top >= 90 ? window.innerHeight-anchor.top + 4 : undefined,
    }}>{text}</span>, document.body)}
  </>;
}
