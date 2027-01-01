import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

for (const [zone, offset] of [['America/New_York', 5], ['America/Los_Angeles', 8], ['Pacific/Honolulu', 10]]) {
  test(zone + ' keeps weather dates on the same calendar day', () => {
    // Start Node with the zone set before any Date objects are constructed.
    const module = new URL('../src/utils/calendarDate.ts', import.meta.url).href;
    const source = `
      import { calendarDate, localDay } from '${module}';
      import assert from 'node:assert/strict';
      const evening = new Date('2027-01-01T03:30:00Z');
      assert.equal(evening.getTimezoneOffset(), ${offset} * 60);
      assert.equal(localDay(evening), '2026-12-31');
      for (const iso of ['2024-02-29','2026-03-08','2026-11-01','2026-12-16','2027-01-01']) {
        const date = calendarDate(iso);
        assert.deepEqual([date.getFullYear(), date.getMonth()+1, date.getDate()], iso.split('-').map(Number));
        assert.equal(localDay(date), iso);
      }
      const end = calendarDate('2026-03-15');
      end.setDate(end.getDate() - 14);
      assert.equal(localDay(end), '2026-03-01');
    `;
    execFileSync(process.execPath, ['--input-type=module', '-e', source], { env: { ...process.env, TZ: zone } });
  });
}
