import test from 'node:test';
import assert from 'node:assert/strict';
import { chartDuration, openingDuration, revealDelay } from '../src/utils/chartMotion.ts';

test('modal opens at the original speed and refreshes without replaying', () => {
  assert.deepEqual(chartDuration, { temperature: 800, precipitation: 800, wind: 600, snow: 600, sunshine: 600 });
  for (const duration of Object.values(chartDuration)) {
    assert.equal(openingDuration(duration, false, true), duration);
    assert.equal(openingDuration(duration, false, false), 0);
    assert.equal(openingDuration(duration, true, true), 0);
    assert.equal(openingDuration(duration, true, false), 0);
  }
});

test('labels follow one cubic-out sweep across observations, Now and forecast', () => {
  for (const duration of [600, 800]) {
    const fractions = [0, 1/24, .45, .5, .875, 1];
    const delays = fractions.map(f => revealDelay(f, duration));
    assert.equal(delays[0], 0);
    assert.equal(delays.at(-1), duration);
    assert.equal(delays.at(-2), duration / 2);
    for (let i = 1; i < delays.length; i++) {
      assert.ok(delays[i] > delays[i-1]);
      assert.ok(Math.abs(1 - (1 - delays[i] / duration) ** 3 - fractions[i]) < 1e-10);
    }
    assert.equal(revealDelay(-.1, duration), 0);
    assert.equal(revealDelay(1.1, duration), duration);
  }
});
