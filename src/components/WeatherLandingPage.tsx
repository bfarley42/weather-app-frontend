import { useWeatherSearch } from '../utils/useWeatherSearch';
import { locationLabel } from '../utils/locationResults';
import { useLocationSearch } from '../utils/useLocationSearch';
import { selectSearchResult, type SelectedStation as Station, type LocationSearchResult as SearchResult } from '../utils/locationSelection';
// src/components/WeatherLandingPage.tsx
// Simple video intro splash page - user selects station, then views historical data
import { useState, useEffect, useRef } from 'react';
import './WeatherLandingPage.css';

interface WeatherLandingPageProps {
  onStationSelect: (station: Station) => void;
  apiBaseUrl: string;
}

const WeatherLandingPage: React.FC<WeatherLandingPageProps> = ({
  onStationSelect,
  apiBaseUrl,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const { results: searchResults, loading: isSearching, failed } = useLocationSearch(apiBaseUrl, searchQuery);
  const [showResults, setShowResults] = useState(false);
  const [isLocating, setIsLocating] = useState(() => !!navigator.geolocation);
  const [nearbyStation, setNearbyStation] = useState<SearchResult | null>(null);
  const [videoLoaded, setVideoLoaded] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowResults(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-detect location on mount
  useEffect(() => {
    if (!navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const response = await fetch(
            `${apiBaseUrl}/api/locations/nearby?lat=${position.coords.latitude}&lon=${position.coords.longitude}`
          );
          if (response.ok) {
            const data = await response.json();
            // Build display name, handling missing state
            const displayName = data.state 
              ? `${data.name}, ${data.state}`
              : data.name;
            setNearbyStation({
              result_type: 'station',
              selected_location: data.selected_location,
              station_id: data.station_id,
              station_name: data.name,
              state: data.state || null,
              lat: data.lat,
              lon: data.lon,
              display_name: displayName,
              distance_mi: data.distance_mi,
            });
          }
        } catch (err) {
          console.error('Location detection failed:', err);
        } finally {
          setIsLocating(false);
        }
      },
      () => setIsLocating(false),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }, [apiBaseUrl]);

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    setShowResults(query.trim().length >= 2);
  };

  const handleSelectStation = (result: SearchResult) => {
    onStationSelect(selectSearchResult(result));
  };

  const handleUseMyLocation = () => {
    if (nearbyStation) {
      onStationSelect(selectSearchResult(nearbyStation, true));
    }
  };

  const search = useWeatherSearch(searchResults, showResults, setShowResults, handleSelectStation);

  return (
    <div className="video-landing">
      {/* Video Background */}
      <div className="video-bg-container">
        <video
          autoPlay
          muted
          loop
          playsInline
          className={`video-bg ${videoLoaded ? 'loaded' : ''}`}
          onLoadedData={() => setVideoLoaded(true)}
          poster="/clouds-poster.jpg"
        >
          {/* Add your video file to public folder */}
          <source src="/clouds.mp4" type="video/mp4" />
        </video>
        <div className="video-overlay" />
      </div>

      {/* Content */}
      <div className="landing-content">
        <div className="landing-header">
          <h1 className="landing-title">
            <span className="title-icon">☁️</span>
            Weather History
          </h1>
          <p className="landing-subtitle">
            Explore historical weather data for any location
          </p>
        </div>

        {/* Search Box */}
        <div className="search-container" ref={searchRef}>
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input
              {...search.input}
              className="search-input"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              onFocus={() => searchQuery.length >= 2 && setShowResults(true)}
              onBlur={() => { search.input.onBlur(); setShowResults(false); }}
            />
            {isSearching && <span className="search-spinner" />}
          </div>

          {/* Search Results Dropdown */}
          {showResults && (
            <div className="search-results" {...search.list}>
              {isSearching ? (
                <div className="search-loading">Searching...</div>
              ) : searchResults.length > 0 ? (
                searchResults.map((result, index) => (
              <button
                key={`${result.station_id}-${index}`}
                {...search.option(index)}
                onMouseDown={e => e.preventDefault()}
                className="search-result-item"
                onClick={() => handleSelectStation(result)}
              >
                <div className="result-text">
                  <div className="result-name">{locationLabel(result)}</div>
                </div>
              </button>
                ))
              ) : searchQuery.length >= 2 ? (
                <div className="search-no-results">{failed ? 'Search failed. Try again.' : 'No locations found'}</div>
              ) : null}
            </div>
          )}
        </div>

        {/* Use My Location Button */}
        <button
          className="location-button"
          onClick={handleUseMyLocation}
          disabled={isLocating || !nearbyStation}
        >
          {isLocating ? (
            <>
              <span className="location-spinner" />
              Finding your location...
            </>
          ) : nearbyStation ? (
            <>
              <span className="location-icon">📍</span>
              Use my location: {nearbyStation.display_name}
              {nearbyStation.distance_mi && (
                <span className="location-distance">
                  ({nearbyStation.distance_mi.toFixed(1)} mi)
                </span>
              )}
            </>
          ) : (
            <>
              <span className="location-icon">📍</span>
              Use my location
            </>
          )}
        </button>

        {/* Footer */}
        <div className="landing-footer">
          <p>Data from NOAA, ACIS, Iowa Environmental Mesonet, and Copernicus (ERA5)</p>
          <p>Contains modified Copernicus Climate Change Service information</p>
        </div>
      </div>
    </div>
  );
};

export default WeatherLandingPage;