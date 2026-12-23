import test from 'node:test';
import assert from 'node:assert/strict';
import { dayRecordBadge, firstRecordDate, threadedRecord } from '../src/utils/recordSource.ts';

const source = { kind: 'threaded', label: 'Denver area', since: 1872, own_since: '1994-01-01' };

test('record heading and official-site explanation come from the payload', () => {
  const record = threadedRecord(source);
  assert.equal(record.title, 'Denver area record since 1872');
  assert.equal(record.info, "Combines the area's official sites over time (NWS threaded record). This station since 1994.");
  assert.equal(dayRecordBadge(source, '1950-07-04'), 'Denver area record');
  assert.equal(dayRecordBadge(null, '2026-12-21'), null);
});

test('uses the exact station boundary including changes within a year', () => {
  const other = { ...source, label: 'River City area', since: 1905, own_since: '2025-10-23' };
  assert.equal(threadedRecord(other).title, 'River City area record since 1905');
  assert.match(threadedRecord(other).info, /since 2025\.$/);
  assert.equal(dayRecordBadge(other, '2025-10-22'), 'River City area record');
  assert.equal(dayRecordBadge(other, '2025-10-23'), null);
  assert.equal(dayRecordBadge(other, '2026-12-21'), null);
});

test('unthreaded and incomplete metadata never invent station history', () => {
  for (const value of [null, undefined, {}, { ...source, kind: 'station' }, { ...source, label: ' ' }]) {
    assert.equal(threadedRecord(value), null);
    assert.equal(dayRecordBadge(value, '1950-07-04'), null);
  }
  const partial = threadedRecord({kind:'threaded', label:'Other area'});
  assert.equal(partial.title, 'Other area record');
  assert.doesNotMatch(partial.info, /This station/);
});

test('calendar reaches the combined history and preserves earlier station dates', () => {
  const today = '2026-12-22';
  const start = threadedRecord(source).start;
  assert.equal(firstRecordDate('2025-09-01', start, today), '1872-01-01');
  assert.equal(firstRecordDate(null, start, today), '1872-01-01');
  assert.equal(firstRecordDate('1869-04-01', start, today), '1869-04-01');
  assert.equal(firstRecordDate('1940-04-01', null, today), '1940-04-01');
  assert.equal(firstRecordDate(null, null, today), '0001-01-01');
});
