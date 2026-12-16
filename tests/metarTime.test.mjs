import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metarObservedAt, formatStationClock } from '../src/utils/metarTime.ts';

test('real observation time comes from the METAR, not the hour bucket', () => {
  const now = Date.parse('2026-12-13T19:30:00Z');
  const t = metarObservedAt('KDTW 131853Z 23008KT 10SM FEW040 B', now);
  assert.equal(new Date(t).toISOString(), '2026-12-13T18:53:00.000Z');
  assert.equal(formatStationClock(t, 'America/Detroit'), '1:53 PM');
});

test('month boundaries and missing groups', () => {
  const now = Date.parse('2027-01-01T00:20:00Z');
  assert.equal(new Date(metarObservedAt('KORD 312351Z AUTO', now)).toISOString(), '2026-12-31T23:51:00.000Z');
  assert.equal(metarObservedAt('no time group here', now), null);
  assert.equal(metarObservedAt(null, now), null);
  assert.equal(metarObservedAt('KXYZ 329999Z', now), null);
});
