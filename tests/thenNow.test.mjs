import test from 'node:test';
import assert from 'node:assert/strict';
import { coverageNote, estimateNote, amount, matchingOriginal, estimatedYears, contextLines, publicNote, stationLine, available, comparable, periodLabel, summary, timeline } from '../src/utils/thenNow.ts';

const record = {
  yearly: [{ year: 1898, value: 1 }, { year: 1901, value: 0 }, { year: 1903, value: 4 }],
  trend_since_1900: { first_year: 1901, last_year: 1903, start_value: 3, end_value: 7 },
  trend: { first_year: 1898, last_year: 1903, start_value: 1, end_value: 6 },
};

test('the slider includes missing years and keeps a measured zero', () => {
  const chart = timeline(record, false);
  assert.deepEqual(chart.years, [1900, 1901, 1902, 1903]);
  assert.deepEqual(chart.values, [null, 0, null, 4]);
  assert.deepEqual(chart.trend, [null, 3, 5, 7]);
  assert.deepEqual(timeline(record, true).trend, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(timeline(record, true).values, [1, null, null, 0, null, 4]);
});

test('a moved station can have a chart without a comparison or trend', () => {
  const moved = { yearly: record.yearly, change: null, trend: null };
  assert.deepEqual(available([moved, { yearly: [] }, { yearly: [{ year: 2000, value: null }] }]), [moved]);
  assert.equal(comparable(moved), false);
  assert.deepEqual(timeline(moved, false).trend, []);
});

test('a zero change is still a comparison and hidden periods stay hidden', () => {
  const shown = { status: 'shown', value: 0 };
  assert.equal(comparable({ then: shown, now: shown, change: 0 }), true);
  assert.equal(comparable({ then: { ...shown, status: 'hidden' }, now: shown, change: 0 }), false);
});

const data = { place: { label: 'Example, MI' }, then: '1977–1986', now: '2017–2026' };
const winter = {
  element: 'winter', direction: 'warmer', change: 3.2, notes: [],
  then: { status: 'shown', value: 20 }, now: { status: 'shown', value: 23.2, years_used: 10 },
  then_off_trend_f: -2, now_off_trend_f: 1.9,
  trend_since_1900: { per_decade: 0.36, first_year: 1900 },
};

test('unusual decades need a flag and timing must amplify the reported change', () => {
  assert.equal(summary(winter, data).context, 'The long-term trend is about 0.4°F warmer each decade.');
  const notes = [{ kind: 'off_trend', text: data.then }, { kind: 'off_trend', text: data.now }];
  const result = summary({ ...winter, notes }, data);
  assert.equal(result.headline, 'Winters are about 3.2°F warmer');
  assert.match(result.context, /^Part of that is timing: 1977–1986 was unusually cold, and the last ten winters were unusually warm/);
  assert.doesNotMatch(summary({ ...winter, notes, change: -3.2, direction: 'colder' }, data).context, /timing/);
});

test('precipitation uses actual years, signed direction and fit start', () => {
  const rain = { ...winter, element: 'rain', direction: 'less', change: -1.26,
    now: { ...winter.now, years: '2017–2025' }, trend_since_1900: { per_decade: -0.23, first_year: 1912 } };
  const result = summary(rain, data);
  assert.equal(result.headline, 'About 1.3 fewer inches of rain and melted snow a year');
  assert.match(result.explanation, /2017–2025/);
  assert.equal(result.context, 'The long-term trend is about 0.2″ less each decade since 1912.');
  assert.equal(periodLabel({}, data.now), data.now);
  assert.equal(amount('winter', 20, true), '20.0°');
});

test('same seasons use the reported range without counting gaps or earlier years', () => {
  const yearly = [{ year: 2016, value: 99 }, { year: 2017, value: 0 }, { year: 2018, value: null }, { year: 2026, value: 55 }];
  const result = summary({ ...winter, element: 'snow', direction: 'same', yearly }, data);
  assert.equal(result.headline, 'Snowfall is about the same');
  assert.equal(result.context, 'The 2 reported seasons ranged from 0.0″ to 55.0″.');
});

test('best available estimates explain nearby differences, replacement station and coverage', () => {
  const sample = {
    ...winter, basis: 'own',
    notes: [{ kind: 'nearby', text: 'Nearby stations warmed less.' }],
    station: { role: 'nearby', name: 'North Field', station_id: 'TEST', distance_mi: 4.5 },
    now: { ...winter.now, years: '2018–2026', years_used: 7, years_expected: 10 },
  };
  const result = summary(sample, data);
  assert.match(result.context, /^Nearby stations warmed less\./);
  assert.match(result.explanation, /2018–2026 \(based on 7 of 10 years\)/);
  assert.equal(stationLine(sample, data.place), 'Measured at North Field (TEST), 4.5 mi away.');
  assert.doesNotMatch(summary(winter, data).explanation, /based on/);
});

test('empty measures hide diagnostics and retain real zero readings and usable averages', () => {
  const diagnostic = 'too few complete years (3 of 10; 8 needed)';
  const empty = { ...winter, change: null, yearly: [], then: { reason: diagnostic }, now: { reason: diagnostic } };
  const zero = { ...empty, yearly: [{year: 2020, value: 0}] };
  const averages = { ...winter, yearly: [] };
  assert.equal(publicNote(diagnostic), '');
  assert.doesNotMatch(summary(empty, data).explanation, /needed|too few/);
  assert.deepEqual(available([empty, zero, averages]), [zero, averages]);
  assert.deepEqual(available([empty]), []);
});

test('NOAA originals must use the same station and exact years, including interior gaps', () => {
  const then = { ...winter.then, used_years: [1977, 1979, 1986] };
  const now = { ...winter.now, used_years: [2017, 2025] };
  const original = { then, now, change: 3, station_id: 'A' };
  const m = { ...winter, then, now, original, station: { station_id: 'A' }, basis: 'noaa_corrected' };
  assert.equal(matchingOriginal(m), original);
  assert.equal(matchingOriginal({ ...m, station: { station_id: 'B' } }), undefined);
  assert.equal(matchingOriginal({ ...m, then: { ...then, used_years: [1977, 1980, 1986] } }), undefined);
});

test('joined station distances, low coverage and estimated year flags remain distinct', () => {
  const station = { name: 'East', station_id: 'E', distance_mi: 0,
    then_station: { name: 'North', station_id: 'N', distance_mi: 5.4 } };
  assert.equal(stationLine({ station }, data.place), 'Then: North (N), 5.4 mi away. Now: East (E), 0 mi away.');
  assert.deepEqual([...estimatedYears({ yearly: [{year: 1980, estimated: true}], then: {}, now: {estimated_years: [2026]} })], [1980, 2026]);
  assert.equal(available([{ basis: 'no_data', yearly: record.yearly, change: null }]).length, 0);
  assert.deepEqual(contextLines('One. Two. About 1.5 degrees. Four.'), {lead:'One. Two. About 1.5 degrees.',extra:'Four.'});
});

test('recent records start at their first reading and preserve internal gaps', () => {
  const recent = { yearly: [{ year: 1946, value: null }, { year: 1948, value: 0 }, { year: 1950, value: 4 }] };
  const chart = timeline(recent, false);
  assert.deepEqual(chart.years, [1948, 1949, 1950]);
  assert.deepEqual(chart.values, [0, null, 4]);
  assert.equal(chart.earlier, false);
  assert.deepEqual(timeline(recent, true), chart);
  assert.equal(timeline(record, false).earlier, true);
  assert.equal(timeline(record, false).years[0], 1900);
  assert.equal(timeline(record, true).years[0], 1898);
});

test('coverage names one or two gaps and counts estimates as used', () => {
  const span = '2017–2026';
  const p = { used_years: [2017,2018,2019,2020,2021,2023,2024,2025,2026] };
  assert.equal(coverageNote(p, span), '2022 is missing.');
  assert.equal(coverageNote({...p, estimated_years: [2022]}, span), '');
  assert.equal(coverageNote({used_years: p.used_years.slice(1)}, span), '2017 and 2022 are missing.');
  assert.match(coverageNote({used_years: p.used_years.slice(2)}, span), /^Years used/);
});

test('one station explanation and consistent temperature units', () => {
  const station = { name: 'East', station_id: 'E', distance_mi: 6.3, reason: 'This uses East, 6 miles away.' };
  assert.equal(stationLine({station}, {}), 'This uses East (E), 6 miles away.');
  assert.equal(publicNote('1.2 °F or -2 °F'), '1.2°F or -2°F');
});

test('NOAA rain estimates are labelled, never shown as a station', () => {
  const label = 'Estimated by NOAA for this area.';
  const station = { role: 'noaa', name: "NOAA's estimate for this area", station_id: 'NOAA', distance_mi: 0 };
  assert.equal(stationLine({ station }, data.place), label);
  const reason = "The rain gauge at Eugene changed, so its totals can't be compared, so this uses NOAA's own estimate.";
  assert.equal(stationLine({ station: { ...station, reason } }, data.place), label + ' ' + reason);
  const filled = { kind: 'missing_years', text: 'Oakland has 9 of 10 years in 1977–1986. 1981: ' + label };
  assert.equal(estimateNote([filled], new Set([1981])), 'Diamonds mark years estimated by NOAA for this area.');
});

test('one legend note distinguishes nearby estimates from NOAA corrections', () => {
  const nearby = {kind: 'missing_years'}, carried = {kind: 'carried'};
  const years = new Set([1983,1984,1985,1986]);
  assert.equal(estimateNote([nearby, nearby], years), 'Diamonds mark years estimated from nearby stations.');
  assert.match(estimateNote([nearby, carried], years), /nearby stations or NOAA/);
  assert.doesNotMatch(estimateNote([carried], years), /nearby/);
});

test('rain shows the API percentage below the headline only when supplied', () => {
  const rain = { ...winter, element: 'rain', direction: 'less', change: -3.95,
    then: {status: 'shown', value: 21.16}, now: {status: 'shown', value: 17.21},
    sentence: 'Rain decreased (-19 %).' };
  const result = summary(rain, data);
  assert.match(result.explanation, /\(-19%\)\.$/);
  assert.doesNotMatch(result.headline, /%/);
  assert.doesNotMatch(summary({...rain, sentence: null}, data).explanation, /%/);
});
