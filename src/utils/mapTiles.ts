const paths = {
  light: 'light_all',
  gray: 'light_nolabels',
  voyager: 'voyager',
  dark: 'dark_all',
} as const;

export type MapStyle = keyof typeof paths;

export function tileUrl(style: MapStyle, key?: string) {
  if (!key?.trim()) return null;
  return 'https://basemaps.cartocdn.com/rastertiles/' + paths[style] +
    '/{z}/{x}/{y}{r}.png?key=' + encodeURIComponent(key.trim());
}
