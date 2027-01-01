import test from 'node:test';
import assert from 'node:assert/strict';
import { tileUrl } from '../src/utils/mapTiles.ts';

for (const [style, path] of Object.entries({ light:'light_all', gray:'light_nolabels', voyager:'voyager', dark:'dark_all' })) {
  test(style + ' renders no tiles without a configured key', () => {
    for (const absent of [undefined, '', '  ']) assert.equal(tileUrl(style, absent), null);
  });
  test(style + ' uses the CARTO raster path and encodes query characters', () => {
    const input = String.fromCharCode(38, 43);
    assert.equal(tileUrl(style, input),
      'https://basemaps.cartocdn.com/rastertiles/' + path + '/{z}/{x}/{y}{r}.png?key=%26%2B');
  });
}
