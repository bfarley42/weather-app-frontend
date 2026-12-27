import test from 'node:test';
import assert from 'node:assert/strict';
import { chartDesign, cumulativeStyle, lineArea, nowRule, sunshineColor, totalBadge, traceBars } from '../src/utils/chartDesign.ts';

for (const dark of [true, false]) {
  test('preserve chart colors and a lighter forecast fill in ' + (dark ? 'dark' : 'light') + ' mode', () => {
    const theme = chartDesign(dark);
    assert.equal(theme.temperature.x2, 1);
    assert.equal(theme.comparison.x2, 1);
    assert.equal(theme.wind, dark ? '#22d3ee' : '#0891b2');
    assert.equal(theme.fades.wind.colorStops[0].color, dark ? 'rgba(34, 211, 238, 0.3)' : 'rgba(8, 145, 178, 0.2)');
    assert.equal(theme.fades.wind.colorStops[1].color, dark ? 'rgba(34, 211, 238, 0.05)' : 'rgba(8, 145, 178, 0.02)');
    for (const key of ['temperature','feels','wind','chance']) {
      const measured = lineArea(key, dark);
      const forecast = lineArea(key, dark, true);
      assert.equal(measured.color.y2, 1);
      assert.deepEqual(forecast.color, measured.color);
      assert.equal(forecast.opacity, measured.opacity / 2);
    }
    assert.equal(nowRule(13, dark).data[0].xAxis, 13);
    assert.equal(nowRule(13, dark).label.formatter, 'Now');
  });

  test('the cumulative stroke, fade and endpoint badge share their original green', () => {
    const style = cumulativeStyle(dark);
    const badge = totalBadge(.14, 12, true, dark).data[0];
    assert.equal(style.lineStyle.width, 2.5);
    assert.equal(style.smooth, true);
    assert.equal(style.lineStyle.color, badge.label.backgroundColor);
    assert.match(style.areaStyle.color.colorStops[0].color, /20, 174, 130/);
    assert.equal(badge.label.formatter, '0.14"');
    assert.deepEqual(totalBadge(.002, 12, true, dark).data, []);
  });
}

test('only explicit traces get a minimum-height overlay and no invented amounts', () => {
  assert.deepEqual(traceBars('Snow', [false], '60%', 'blue'), []);
  const [overlay] = traceBars('Snow', [false, true, false, true], '60%', 'blue', 'white');
  assert.equal(overlay.barMinHeight, 4);
  assert.deepEqual(overlay.data.slice(0,3), [null,0,null]);
  assert.equal(overlay.data[3].value, 0);
  assert.equal(overlay.data[3].itemStyle.borderColor, 'white');
  assert.equal(overlay.tooltip.show, false);
  assert.equal(sunshineColor(.005), '#ffeb99');
  assert.equal(sunshineColor(.55), '#fbbf24');
});
