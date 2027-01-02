import { comparisonChoices } from '../utils/cityComparison';
import SearchMenu from './SearchMenu';
import { useWeatherSearch } from '../utils/useWeatherSearch';
import { locationLabel } from '../utils/locationResults';
import { useLocationSearch } from '../utils/useLocationSearch';
import { selectSearchResult, type SelectedStation as Station, type LocationSearchResult as SearchResult } from '../utils/locationSelection';
// src/components/StationSearch.tsx
import { useState, useRef } from 'react';
import './StationSearch.css';
import { API_URL } from '../config';

interface StationSearchProps {
  comparison?: { readyOnly?: boolean; label: string; exclude: string; name: string; autoFocus?: boolean };
  onSelectStation: (station: Station) => void;
}

export default function StationSearch({ onSelectStation, comparison }: StationSearchProps) {
  const cityInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  const raw = useLocationSearch(API_URL, query, comparison?.exclude);
  const choices = comparison?.readyOnly ? comparisonChoices(raw.results, comparison.exclude) : undefined;
  const request = choices ? { ...raw, results: choices.results } : raw;
  const { results, loading: isLoading } = request;

  const handleSelect = (result: SearchResult) => {
    // Convert SearchResult to Station format for the callback
    const station = selectSearchResult(result);

    onSelectStation(station);
    cityInput.current?.blur();

    // Clear search UI completely
    setQuery('');
    setShowResults(false);
  };

  const open = showResults && query.trim().length >= 2;
  const search = useWeatherSearch(results, open, setShowResults, handleSelect, comparison?.name);

  if (comparison) {
    return <div className="station-search" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) { setShowResults(false); setQuery(''); }
    }}>
      <input ref={cityInput} autoFocus={comparison.autoFocus} {...search.input} className="search-input" value={showResults ? query : comparison.label}
        onFocus={() => setShowResults(true)}
        onChange={e => { setShowResults(true); setQuery(e.target.value); }} />
      <SearchMenu request={request} open={open} list={search.list} guidance={choices?.reason}>
        {results.map((r,i) =>
          <button {...search.option(i)} key={i} type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleSelect(r)}>
            <span>{locationLabel(r)}{i === 0 && choices?.hint && <small>{choices.hint}</small>}</span>
          </button>)}
      </SearchMenu>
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
        {isLoading && <span className="loading-spinner" aria-hidden="true">⏳</span>}
      </div>
      <SearchMenu request={request} open={open} list={search.list}>
        {results.map((result, index) => (
          <button {...search.option(index)} type="button" key={index} className={'search-result-item result-type-' + result.result_type}
            onMouseDown={e => e.preventDefault()} onClick={() => handleSelect(result)}>
            <span className="result-content"><span className="result-primary">{locationLabel(result)}</span></span>
          </button>
        ))}
      </SearchMenu>
    </div>
  );
}
