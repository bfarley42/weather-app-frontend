import { locationLabel } from '../utils/locationResults';
import { useLocationSearch } from '../utils/useLocationSearch';
import { selectSearchResult, type SelectedStation as Station, type LocationSearchResult as SearchResult } from '../utils/locationSelection';
// src/components/StationSearch.tsx
import { useState, useRef } from 'react';
import './StationSearch.css';
import { API_URL } from '../config';

interface StationSearchProps {
  comparison?: { label: string; exclude: string; name: string };
  onSelectStation: (station: Station) => void;
}

export default function StationSearch({ onSelectStation, comparison }: StationSearchProps) {
  const cityInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  const { results, loading: isLoading, failed: searchError } = useLocationSearch(API_URL, query, comparison?.exclude);

  const handleSelect = (result: SearchResult) => {
    // Convert SearchResult to Station format for the callback
    const station = selectSearchResult(result);

    onSelectStation(station);
    cityInput.current?.blur();

    // Clear search UI completely
    setQuery('');
    setShowResults(false);
  };

  if (comparison) {
    return <div className="station-search" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) { setShowResults(false); setQuery(''); }
    }} onKeyDown={e => {
      if (e.key === 'Escape') cityInput.current?.blur();
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement && results[0]) handleSelect(results[0]);
    }}>
      <input ref={cityInput} type="search" className="search-input" aria-label={comparison.name} autoComplete="off"
        placeholder={comparison.label || 'City, ZIP or airport code'} value={showResults ? query : comparison.label}
        onFocus={() => setShowResults(true)}
        onChange={e => { setShowResults(true); setQuery(e.target.value); }} />
      {showResults && query.length >= 2 && <div className="search-results">
        {isLoading ? 'Searching...' : searchError ? 'Search failed. Try again.' : !results.length ? 'No matching places' : results.map((r,i) =>
          <button key={i} type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleSelect(r)}>
            {locationLabel(r)}
          </button>)}
      </div>}
    </div>;
  }


  return (
    <div className="station-search" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setShowResults(false);
    }} onKeyDown={e => {
      if (e.key === 'Escape') setShowResults(false);
      if (showResults && e.key === 'Enter' && e.target instanceof HTMLInputElement && results[0]) handleSelect(results[0]);
    }}>
      <div className="search-input-container">
        <input ref={cityInput} type="text" aria-label="Change Location" value={query}
          onChange={e => { setQuery(e.target.value); setShowResults(true); }}
          onFocus={() => setShowResults(true)}
          placeholder="City, ZIP or airport code" className="search-input" />
        {isLoading && <span className="loading-spinner">⏳</span>}
      </div>
      {showResults && query.trim().length >= 2 && !isLoading && (
        <div className="search-results">
          {results.map((result, index) => (
            <button type="button" key={index} className={'search-result-item result-type-' + result.result_type}
              onMouseDown={e => e.preventDefault()} onClick={() => handleSelect(result)}>
              <span className="result-content"><span className="result-primary">{locationLabel(result)}</span></span>
            </button>
          ))}
          {!results.length && <div className="no-results">{searchError ? 'Search failed. Try again.' : 'No locations found'}</div>}
        </div>
      )}
    </div>
  );
}
