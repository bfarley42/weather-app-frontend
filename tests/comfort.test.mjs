import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COMFORT_LEVELS, comfortLevel, comfortPosition, comfortWarning, contrastRatio, FROSTBITE_AT, HEAT_DANGER_AT,
} from '../src/utils/comfort.ts';

const label = f => comfortLevel(f)?.label ?? null;

test('every boundary of the 12-level scale', () => {
  const cases = [
    [-60, 'Extremely cold'], [-20, 'Extremely cold'], [-19, 'Very cold'], [-1, 'Very cold'],
    [0, 'Cold'], [19, 'Cold'], [20, 'Chilly'], [39, 'Chilly'], [40, 'Cool'], [54, 'Cool'],
    [55, 'Mild'], [64, 'Mild'], [65, 'Comfortable'], [74, 'Comfortable'], [75, 'Warm'], [82, 'Warm'],
    [83, 'Very warm'], [89, 'Very warm'], [90, 'Hot'], [99, 'Hot'], [100, 'Very hot'], [109, 'Very hot'],
    [110, 'Extremely hot'], [135, 'Extremely hot'],
  ];
  for (const [f, expected] of cases) assert.equal(label(f), expected, `${f}°F`);
  assert.equal(COMFORT_LEVELS.length, 12);
  assert.deepEqual(COMFORT_LEVELS.map(l => l.index), [...Array(12).keys()]);
});

test('the levels tile the whole range with no gaps or overlaps', () => {
  for (let i = 1; i < COMFORT_LEVELS.length; i++) assert.equal(COMFORT_LEVELS[i].min, COMFORT_LEVELS[i - 1].max + 1);
  for (let f = -40; f <= 130; f++) {
    const level = comfortLevel(f);
    assert.ok(f >= level.min && f <= level.max, `${f}°F in ${level.label}`);
  }
});

test('classification uses the displayed (rounded) degree', () => {
  assert.equal(label(19.4), 'Cold');
  assert.equal(label(19.5), 'Chilly', 'displays as 20°');
  assert.equal(label(74.49), 'Comfortable');
  assert.equal(label(74.5), 'Warm', 'displays as 75°');
  assert.equal(label(-19.5), 'Very cold', 'Math.round(-19.5) is -19, shown as -19°');
  assert.equal(label(-19.6), 'Extremely cold');
  assert.equal(label(null), null);
  assert.equal(label(undefined), null);
  assert.equal(label(Number.NaN), null);
});

test('pill text reads at 4.5:1 or better on every level color', () => {
  for (const level of COMFORT_LEVELS) {
    const ratio = contrastRatio(level.color, level.ink);
    assert.ok(ratio >= 4.5, `${level.label}: ${level.ink} on ${level.color} is ${ratio.toFixed(2)}:1`);
  }
  assert.equal(contrastRatio('#000000', '#ffffff').toFixed(1), '21.0');
  assert.equal(new Set(COMFORT_LEVELS.map(l => l.color)).size, 12, 'twelve distinct colors');
});

test('the ramp runs cold to hot: blue/purple hues first, red hues last', () => {
  const hue = hex => {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  const hues = COMFORT_LEVELS.map(l => hue(l.color));
  // purple (~260) -> blue (~220) -> cyan/teal (~170-200) -> green (~140) -> yellow (~50) -> orange (~25) -> red (~0)
  for (let i = 1; i < hues.length; i++) assert.ok(hues[i] <= hues[i - 1] + 1, `${COMFORT_LEVELS[i].label} hue ${hues[i].toFixed(0)} after ${hues[i - 1].toFixed(0)}`);
  assert.ok(hues[0] > 240 && hues[11] < 10);
});

test('thermometer position: a twelfth per level, increasing, clamped at the ends', () => {
  assert.equal(comfortPosition(null), null);
  assert.equal(comfortPosition(-100), 0);
  assert.equal(comfortPosition(200), 1);
  assert.equal(comfortPosition(-19.5), 1 / 12, 'the Very cold level starts at 1/12');
  assert.equal(comfortPosition(64.5), 6 / 12, 'Comfortable starts half way');
  assert.ok(Math.abs(comfortPosition(70) - 6.55 / 12) < 1e-9, 'within Comfortable: (70 - 64.5) / 10');
  let last = -1;
  for (let f = -45; f <= 135; f += 0.25) {
    const p = comfortPosition(f);
    assert.ok(p >= last - 1e-12, `non-decreasing at ${f}`);
    last = p;
  }
});

test('safety notes only at the extremes (NWS frostbite / heat-index Danger)', () => {
  assert.equal(FROSTBITE_AT, -20);
  assert.equal(HEAT_DANGER_AT, 103);
  assert.equal(comfortWarning(-20), 'Frostbite risk');
  assert.equal(comfortWarning(-35), 'Frostbite risk');
  assert.equal(comfortWarning(-19), null);
  assert.equal(comfortWarning(-19.6), 'Frostbite risk', 'shown as -20°');
  assert.equal(comfortWarning(102), null);
  assert.equal(comfortWarning(102.5), 'Heat danger', 'shown as 103°');
  assert.equal(comfortWarning(103), 'Heat danger');
  assert.equal(comfortWarning(120), 'Heat danger');
  assert.equal(comfortWarning(60), null);
  assert.equal(comfortWarning(null), null);
});
