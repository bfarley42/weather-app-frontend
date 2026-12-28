import { uniquePlaces } from '../utils/cityComparison';
import { selectSearchResult, type SelectedStation as Station, type NowStation, type SelectedLocation } from '../utils/locationSelection';
// src/components/StationSearch.tsx
import { useState, useEffect, useRef } from 'react';
import './StationSearch.css';
import { API_URL } from '../config';

// New interface matching the API response
interface SearchResult {
  selected_location?: SelectedLocation | null;
  now_station?: NowStation | null;
  result_type: 'city' | 'zipcode' | 'station';
  display_name: string;
  station_id: string;
  station_name: string | null;
  lat: number;
  lon: number;
  state: string | null;
  population: number | null;
  distance_mi: number | null;
}

interface StationSearchProps {
  comparison?: { label: string; exclude: string; name: string };
  onSelectStation: (station: Station) => void;
}

export default function StationSearch({ onSelectStation, comparison }: StationSearchProps) {
  const cityInput = useRef<HTMLInputElement>(null);
  const [searchError, setSearchError] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showResults, setShowResults] = useState(false);

  const exclude = comparison?.exclude;
  useEffect(() => {
    const controller = new AbortController();
    setSearchError(false);
    if (query.length < 2) {
      setIsLoading(false);
      setResults([]);
      return;
    }

    const searchStations = async () => {
      setIsLoading(true);
      try {
        const response = await fetch(`${API_URL}/api/stations/search?q=${encodeURIComponent(query)}&limit=10`, { signal: controller.signal });
        if (!response.ok) throw Error("Search failed");
        const data = await response.json();
        if (controller.signal.aborted) return;
        setResults(exclude == null ? data : uniquePlaces(data, exclude));
        if (exclude == null) setShowResults(true);
      } catch (error) {
        if (controller.signal.aborted) return;
        setSearchError(true);
        console.error('Error searching stations:', error);
        setResults([]);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };

    const debounce = setTimeout(searchStations, 300);
    return () => { controller.abort(); clearTimeout(debounce); };
  }, [query, exclude]);

  const handleSelect = (result: SearchResult) => {
    // Convert SearchResult to Station format for the callback
    const station = selectSearchResult(result);

    onSelectStation(station);
    cityInput.current?.blur();

    // Clear search UI completely
    setQuery('');
    setResults([]);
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
        placeholder={comparison.label || 'City, ZIP or station'} value={showResults ? query : comparison.label}
        onFocus={() => setShowResults(true)}
        onChange={e => { setShowResults(true); setQuery(e.target.value); setResults([]); setIsLoading(e.target.value.length >= 2); }} />
      {showResults && query.length >= 2 && <div className="search-results">
        {isLoading ? 'Searching...' : searchError ? 'Search failed. Try again.' : !results.length ? 'No matching places' : results.map((r,i) =>
          <button key={i} type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleSelect(r)}>
            {r.selected_location?.label || r.display_name}
          </button>)}
      </div>}
    </div>;
  }

  // Get icon based on result type
  // const getResultIcon = (type: string) => {
  //   switch (type) {
  //     case 'city':
  //       return '🏙️';
  //     case 'zipcode':
  //       return '📍';
  //     case 'station':
  //       return '📡';
  //     default:
  //       return '📍';
  //   }
  // };

  // Get CSS class based on result type
  const getResultClass = (type: string) => {
    return `search-result-item result-type-${type}`;
  };

  return (
    <div className="station-search">
      <div className="search-input-container">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setShowResults(true)}
          placeholder="Search city, zip code, or station..."
          className="search-input"
        />
        {isLoading && <div className="loading-spinner">⏳</div>}
      </div>
{/* 
      {showResults && results.length > 0 && (
        <div className="search-results">
          {results.map((result, index) => (
            <div
              key={`${result.station_id}-${index}`}
              className={getResultClass(result.result_type)}
              onClick={() => handleSelect(result)}
            >
              <div className="result-content">
                {result.result_type === 'city' || result.result_type === 'zipcode' ? (
                  <>
                    <div className="result-primary">
                      {result.result_type === 'city' 
                        ? `${result.state ? result.display_name.split(',')[0] : result.display_name}, ${result.state}`
                        : `${result.display_name.split('—')[0].trim()}`
                      }
                    </div>
                    <div className="result-secondary">
                      Pop. {result.population?.toLocaleString() || 'N/A'}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="result-primary">
                      {result.station_name || result.station_id} ({result.station_id})
                      {result.distance_mi ? ` (${result.distance_mi.toFixed(1)} mi)` : ''}
                    </div>
                    <div className="result-secondary">
                      Weather Station
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )} */}

      {showResults && results.length > 0 && (
  <div className="search-results">
    {results.map((result, index) => (
      <div
        key={`${result.station_id}-${index}`}
        className={getResultClass(result.result_type)}
        onClick={() => handleSelect(result)}
      >
        <div className="result-content">
          {result.result_type === 'city' || result.result_type === 'zipcode' ? (
            <>
              <div className="result-primary">
                {result.result_type === 'city' 
                  ? `${result.display_name.split(',')[0]}, ${result.state} `
                  : `${result.display_name.split('—')[0].trim()}`
                }
                    {result.population ? (
                <span className="result-secondary result-pop-inline">
                  {` • Pop. ${result.population.toLocaleString()}`}
                </span>
              ) : null}
              </div>
              <div className="result-secondary">
                {result.station_name || result.station_id} ({result.station_id})
                {result.distance_mi ? ` • ${result.distance_mi.toFixed(1)} mi` : ''}
                {/* {result.population ? ` • Pop. ${result.population.toLocaleString()}` : ''} */}
              </div>
            </>
          ) : (
            <>
              <div className="result-primary">
                {result.station_name || result.station_id} ({result.station_id})
              </div>
              <div className="result-secondary">
                Weather Station
                {result.distance_mi ? ` • ${result.distance_mi.toFixed(1)} mi` : ''}
              </div>
            </>
          )}
        </div>
      </div>
    ))}
  </div>
)}

      {showResults && query.trim().length >= 2 && !isLoading && results.length === 0 && (
        <div className="search-results">
          <div className="no-results">No stations found</div>
        </div>
      )}
    </div>
  );
}