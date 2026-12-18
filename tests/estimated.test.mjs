import test from 'node:test';
import assert from 'node:assert/strict';
import { estimatedSplit, estLabel, isEstimatedTwin, withEstimatedDashes } from '../src/utils/estimated.ts';
import { forecastNarrative } from '../src/utils/historicalConditions.ts';
import { hourCaption, hourSummaries } from '../src/sky/scene.ts';

test('an estimated hour breaks the solid line and is spanned by the dashed one', () => {
  const { solid, dashed, any } = estimatedSplit([28, 30, 30.5, 31, 28], [false, false, true, false, false]);
  assert.deepEqual(solid, [28, 30, null, 31, 28]);
  assert.deepEqual(dashed, [null, 30, 30.5, 31, null]);
  assert.equal(any, true);
});

test('dashed twins are added only for named series, and only when something is estimated', () => {
  const option = { series: [{ name: 'Temperature', type: 'line', data: [1, 2, 3], lineStyle: { width: 2 }, markPoint: {} }, { name: 'Normal High', data: [5, 5, 5] }] };
  withEstimatedDashes(option, [false, true, false], ['Temperature']);
  assert.equal(option.series.length, 3);
  assert.deepEqual(option.series[0].data, [1, null, 3]);
  const twin = option.series[2];
  assert.deepEqual([twin.id, twin.name, twin.data, twin.lineStyle.type, twin.lineStyle.width, twin.markPoint], ['Temperature:est', 'Temperature', [1, 2, 3], 'dashed', 2, undefined]);
  assert.ok(isEstimatedTwin({ seriesId: 'Temperature:est' }) && !isEstimatedTwin({ seriesId: 'x' }));
  const untouched = { series: [{ name: 'Temperature', data: [1, 2] }] };
  withEstimatedDashes(untouched, [false, false], ['Temperature']);
  assert.equal(untouched.series.length, 1);
  assert.equal(estLabel('30°', true), '30° est.');
  assert.equal(estLabel('30°', false), '30°');
});

test('scrubber captions say an hour was estimated; stored feels-like is preferred', () => {
  const [h] = hourSummaries([{ ts_local: '2026-12-16T13:00:00', tmpf: 30.5, feelslike_f: 23, avg_wspd_mph: 8, estimated: true }], 'past');
  assert.equal(h.estimated, true);
  assert.equal(h.feelsLikeF, 23);
  assert.equal(hourCaption(h), 'Estimated for 1 PM');
  assert.equal(hourCaption({ hour: 13, kind: 'observed' }), 'Observed at 1 PM');
  assert.equal(hourCaption({ hour: 13, kind: 'forecast', estimated: true }), 'Forecast for 1 PM');
});

test('forecast narrative is in the future tense', () => {
  const row = (h, sky, wx, t, gust = null, precip = 0) => ({ ts_local: `2026-12-17T${h}:00:00`, tmpf: t, dwpf: null, relh_pct: null,
    skyc1: sky, wxcodes: wx, precip_in: precip, avg_wspd_mph: 10, max_gust_mph: gust, drct_deg: null, vsby_mi: null });
  const text = forecastNarrative([row('08', 'OVC', 'SN', 28, null, 0.05), row('09', 'OVC', 'SN', 30, null, 0.05), row('10', 'BKN', null, 33)]);
  assert.equal(text, 'Expect mostly snow. Temperatures from 28°F to 33°F. About 0.10 inches of precipitation.');
  assert.match(forecastNarrative([row('08', 'CLR', null, 20, 35)]), /Gusts up to 35 mph\./);
  assert.equal(forecastNarrative([]), 'No forecast hours available.');
});
