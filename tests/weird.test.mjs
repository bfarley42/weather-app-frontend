import test from 'node:test'
import assert from 'node:assert/strict'
import { distribution, seasonDay } from '../src/weird/geometry.ts'
import { readFileSync } from 'node:fs'

test('each frame keeps one point per supplied year, including ties', () => {
  const sample = JSON.parse(readFileSync(new URL('../src/weird/sample.json', import.meta.url)))
  for (const { main, end } of sample.windows) {
    const current = Number(end.slice(0,4))
    const {dots, path} = distribution(main.years, main.axis, current)
    assert.equal(dots.length, main.years.length)
    assert.equal(dots[0].year, current)
    assert.equal(dots[0].offset, 0)
    assert.ok(dots.every(p => p.pos >= 0 && p.pos <= 100 && Math.abs(p.offset) <= 72))
    assert.doesNotMatch(path, /NaN|Infinity/)
  }
})

test('negative highs, gaps and repeated temperatures preserve the actual years', () => {
  const points = [1980, 1983, 2026].map(year => ({year, value:-15}))
  const {dots} = distribution(points, [-20,0], 2026)
  assert.deepEqual(dots.map(p=>p.year), [2026,1980,1983])
  assert.equal(new Set(dots.map(p=>p.offset)).size,3)
})

test('snow aligns month ends and has room for February 29', () => {
  assert.equal(seasonDay('2024-03-01'), seasonDay('2025-03-01'))
  assert.equal(seasonDay('2024-02-29')+1,seasonDay('2024-03-01'))
  assert.equal(seasonDay('2026-10-01'),0)
  assert.equal(seasonDay('2027-05-31'),243)
})
