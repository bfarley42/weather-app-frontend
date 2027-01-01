import test from 'node:test';
import assert from 'node:assert/strict';
import { startSearch } from '../src/utils/searchRequest.ts';

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const requests = [];
  t.mock.method(globalThis, 'fetch', (url, {signal}) =>
    new Promise((resolve, reject) => requests.push({url, signal, resolve, reject})));
  const events = [];
  const start = query => startSearch('', query, 10, event => events.push(event));
  return { requests, events, start, tick: ms => t.mock.timers.tick(ms) };
}

const flush = () => new Promise(resolve => setImmediate(resolve));
const match = { station_id:'KARB', display_name:'Ann Arbor, MI' };

test('search waits for typing, announces a slow request, and accepts a 13-second response', async t => {
  const { requests, events, start, tick } = setup(t);
  start('Ann Arbor');
  tick(299);
  assert.equal(requests.length, 0);
  tick(2700);
  assert.equal(events.length, 0);
  tick(1);
  assert.deepEqual(events, [{phase:'slow'}]);
  tick(10000);
  requests[0].resolve(Response.json([match]));
  await flush();
  tick(20000);
  assert.deepEqual(events.slice(1), [{phase:'ready', results:[match]}]);
});

test('a timed-out request cannot overwrite a retry of the same query', async t => {
  const { requests, events, start, tick } = setup(t);
  start('Ann Arbor');
  tick(20000);
  assert.equal(events.at(-1).phase, 'timeout');
  assert.equal(requests[0].signal.aborted, true);
  start('Ann Arbor');
  tick(300);
  requests[1].resolve(Response.json([match]));
  await flush();
  requests[0].resolve(Response.json([]));
  await flush();
  assert.equal(requests[1].url, requests[0].url);
  assert.deepEqual(events.at(-1), {phase:'ready',results:[match]});
});

test('clearing or changing the query cancels pending work, including an old response ignoring abort', async t => {
  const { requests, events, start, tick } = setup(t);
  start('An')();
  const cancel = start('Ann');
  tick(300);
  cancel();
  start('Madison');
  tick(300);
  requests[1].resolve(Response.json([]));
  await flush();
  requests[0].resolve(Response.json([match]));
  await flush();
  tick(30000);
  assert.deepEqual(events, [{phase:'ready',results:[]}]);
});

test('network, HTTP and malformed responses all offer recovery instead of empty matches', async t => {
  const { requests, events, start, tick } = setup(t);
  for (const value of [null, new Response('', {status:503}), Response.json({}), Response.json([null])]) {
    start('KARB');
    tick(300);
    if (value) requests.at(-1).resolve(value);
    else requests.at(-1).reject(new Error('offline'));
    await flush();
  }
  tick(30000);
  assert.deepEqual(events.map(e=>e.phase), Array(4).fill('failed'));
});
