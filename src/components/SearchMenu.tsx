import type { HTMLAttributes, ReactNode } from 'react';
import type { useStationRequest } from '../utils/useLocationSearch';
import './SearchMenu.css';

type Props = {
  request: ReturnType<typeof useStationRequest>;
  open: boolean;
  list?: HTMLAttributes<HTMLDivElement>;
  children: ReactNode;
  guidance?: string;
};

export default function SearchMenu({ request, open, list, children, guidance }: Props) {
  const { phase, results, retry } = request;
  const failed = phase === 'failed' || phase === 'timeout';
  const visible = open && phase !== 'idle';
  const message = phase === 'slow' ? 'Still looking. The first search can take a few seconds.'
    : phase === 'loading' ? 'Searching…'
    : phase === 'failed' ? 'Search failed. Please try again.'
    : phase === 'timeout' ? 'Search took too long. Please try again.'
    : results.length ? results.length + (results.length === 1 ? ' match found.' : ' matches found.')
    : guidance || 'No matching places. Check the spelling or try another name.';

  return <>
    <span className="search-announcement" role="status" aria-live="polite" aria-atomic="true">
      {visible ? (guidance && results.length ? guidance + ' ' : '') + message : ''}
    </span>
    {visible && <div className={list ? 'search-results' : 'search-dropdown'}
      {...(results.length ? list : { id: list?.id })}>
      {guidance && results.length > 0 && <div role="presentation" className="search-feedback">{guidance}</div>}
      {results.length ? children : <div className="search-feedback">
        <span aria-hidden="true">{message}</span>
        {failed && <button type="button" className="search-retry"
          onMouseDown={e => e.preventDefault()}
          onClick={e => {
            e.currentTarget.closest('.search-container, .station-search')?.querySelector('input')?.focus();
            retry();
          }}>Retry</button>}
      </div>}
    </div>}
  </>;
}
