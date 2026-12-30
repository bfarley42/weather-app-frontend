import { useWeatherSearch } from '../utils/useWeatherSearch';
import { locationLabel } from '../utils/locationResults';
import { useLocationSearch } from '../utils/useLocationSearch';
import { selectSearchResult, type SelectedStation as Station, type LocationSearchResult as SearchResult } from '../utils/locationSelection';
// src/components/StationSearch.tsx
import { useState, useRef } from 'react';
import './StationSearch.css';
import { API_URL } from '../config';

interface StationSearchProps {
  comparison?: { label: string; exclude: string; name: string; autoFocus?: boolean };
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

  const open = showResults && query.trim().length >= 2 && (!!comparison || !isLoading);
  const search = useWeatherSearch(results, open, setShowResults, handleSelect, comparison?.name);

  if (comparison) {
    return <div className="station-search" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) { setShowResults(false); setQuery(''); }
    }}>
      <input ref={cityInput} autoFocus={comparison.autoFocus} {...search.input} className="search-input" value={showResults ? query : comparison.label}
        onFocus={() => setShowResults(true)}
        onChange={e => { setShowResults(true); setQuery(e.target.value); }} />
      {open && <div className="search-results" {...search.list}>
        {isLoading ? 'Searching...' : searchError ? 'Search failed. Try again.' : !results.length ? 'No matching places' : results.map((r,i) =>
          <button {...search.option(i)} key={i} type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleSelect(r)}>
            {locationLabel(r)}
          </button>)}
      </div>}
    </div>;
  }


  return (
    <div className="station-search" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setShowResults(false);
    }}>
      <div className="search-input-container">
        <input ref={cityInput} {...search.input} value={query}
          onChange={e => { setQuery(e.target.value); setShowResults(true); }}
          onFocus={() => setShowResults(true)}
          className="search-input" />
        {isLoading && <span className="loading-spinner">⏳</span>}
      </div>
      {open && (
        <div className="search-results" {...search.list}>
          {results.map((result, index) => (
            <button {...search.option(index)} type="button" key={index} className={'search-result-item result-type-' + result.result_type}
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
