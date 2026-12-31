import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { Estimate } from '../utils/estimates';
import './EstimateLabel.css';

export function EstimateLabel({ source, missing = false }: { source?: Estimate | string | null; missing?: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const text = typeof source === 'string' ? source : source?.text;
  if (!text) return null;
  if (missing || (typeof source === 'object' && source?.method === 'low_gauge')) {
    return <small className="reading-reason">{text}</small>;
  }
  return <>
    <button type="button" className="reading-est" aria-label={text} aria-expanded={!!anchor}
      onMouseEnter={e => setAnchor(e.currentTarget.getBoundingClientRect())}
      onMouseLeave={() => setAnchor(null)}
      onFocus={e => setAnchor(e.currentTarget.getBoundingClientRect())}
      onBlur={() => setAnchor(null)}
      onClick={e => { e.stopPropagation(); setAnchor(e.currentTarget.getBoundingClientRect()); }}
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
