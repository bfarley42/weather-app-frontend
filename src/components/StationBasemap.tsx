import { useEffect } from 'react';
import { TileLayer, useMap } from 'react-leaflet';
import { tileUrl, type MapStyle } from '../utils/mapTiles';

const credits = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

export default function StationBasemap({ style, className }: { style: MapStyle; className?: string }) {
  const map = useMap();
  const url = tileUrl(style, import.meta.env.VITE_CARTO_KEY);
  // Credits must remain visible even when no layer is mounted.
  useEffect(() => {
    const control = map.attributionControl;
    control.addAttribution(credits);
    return () => { control.removeAttribution(credits); };
  }, [map]);

  useEffect(() => {
    const container = map.getContainer();
    const original = container.style.backgroundColor;
    if (!url) container.style.backgroundColor = style === 'dark' ? '#243348' : '#e8eef4';
    return () => { container.style.backgroundColor = original; };
  }, [map, style, url]);

  return url ? <TileLayer url={url} className={className} /> : null;
}
