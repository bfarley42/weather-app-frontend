import test from 'node:test';
import assert from 'node:assert/strict';
import {
  placeKey, placeFor, uniquePlaces, comparisonLink, climateText, climateValue, headline,
  monthRange, sunshineValue, loadComparison,
} from '../src/utils/cityComparison.ts';

const ann = { selected_location: { kind:'city', id:'4984247', label:'Ann Arbor, MI' }, station_id:'KARB' };
const msn = { selected_location: { kind:'city', id:'5261457' }, station_id:'KMSN' };
const shown = { status:'shown', value:38.2 };

test('city and ZIP selections keep the searched place, stations keep their own ID', () => {
  assert.deepEqual(placeFor(ann), { key:'city:4984247', label:'Ann Arbor, MI' });
  assert.equal(placeKey({ selected_location:{ kind:'zipcode', id:'02110' } }), 'zip:02110');
  assert.equal(placeKey({ station_id:'KORD' }), 'station:KORD');
});

test('exclude the other city and collapse duplicates even with different history stations', () => {
  const list = [ann, { ...ann, station_id:'USC00200230' }, msn];
  assert.deepEqual(uniquePlaces(list, placeKey(msn)), [ann]);
  assert.deepEqual(uniquePlaces(list, placeKey(ann)), [msn]);
});

test('hidden LA snowfall cannot appear as zero or contribute to either headline', () => {
  const hidden = { value:0, status:'hidden', years_used:3 };
  assert.equal(climateValue(hidden), null);
  assert.equal(climateValue({ ...shown, value:null }), null);
  assert.equal(climateValue({ ...shown, value:0 }), 0);
  for (const [a,b] of [[shown, hidden],[hidden, shown]])
    assert.equal(headline({ a, b, sentence:'unreliable' }), null);
  assert.equal(headline({ a:shown, b:shown, sentence:'Same climate' }), 'Same climate');
  assert.equal(headline({ a:shown, b:shown, sentence:null }), null);
});

test('sunshine keeps a true zero and never fills in missing or invalid estimates', () => {
  assert.equal(sunshineValue(null), null);
  assert.equal(sunshineValue({ sunshine_est_pct:101 }), null);
  assert.equal(sunshineValue({ sunshine_est_pct:0 }), 0);
  assert.equal(sunshineValue({ sunshine_est_pct:36 }), 36);
});

test('sunshine months are calendar months even west of UTC', () => {
  assert.equal(monthRange('2025-12..2026-11'), 'Dec 2025 – Nov 2026');
  assert.equal(monthRange('2025-13..2026-11'), '');
  assert.equal(monthRange(), '');
});

test('climate display precision follows the element, including freezing winters', () => {
  assert.equal(climateText('winter',-2), '-2.0°F');
  assert.equal(climateText('rain',39), '39.00″');
  assert.equal(climateText('snow',59.8), '59.8″');
});

test('share links preserve both places after swapping, without relying on browser state', () => {
  const initial = comparisonLink('https://example.org/', placeKey(ann), placeKey(msn));
  const swapped = new URL(comparisonLink(initial, placeKey(msn), placeKey(ann)));
  assert.equal(swapped.searchParams.get('a'), 'city:5261457');
  assert.equal(swapped.searchParams.get('b'), 'city:4984247');
  assert.equal(swapped.searchParams.get('compare'), '1');
});

test('comparison requests forward cancellation and distinguish unavailable and rebuilding', async t => {
  const controller = new AbortController();
  let code = 404;
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    assert.equal(signal, controller.signal);
    assert.equal(new URL(url).searchParams.get('a'), 'city:4984247');
    return new Response(null, {status:code});
  });
  const fetchPair = () => loadComparison('https://example.org', placeKey(ann), placeKey(msn), controller.signal);
  await assert.rejects(fetchPair, /climate data/);
  code = 503;
  await assert.rejects(fetchPair, /being updated/);
  code = 500;
  await assert.rejects(fetchPair, /load the comparison/);
});
