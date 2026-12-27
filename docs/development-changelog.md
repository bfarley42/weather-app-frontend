# Frontend development changelog

## 2026-12-20 - Station-specific calendar bounds

Codex | codex/calendar | uncommitted refinement to the calendar below

The historical station passed to StationDayNavigation supplies the lower
bound through GET /api/stations/{station_id}/availability. See the backend
codex/station-availability branch and docs/station-availability.md.
The year list, month controls, grid and Previous day respect the first
record. Invalid selections fall back to Today. The forecast cutoff is
unchanged. Missing or failed coverage keeps the original unrestricted
history. Requests share a 128-entry cache with 15-minute success and
one-minute fallback lifetimes. Stale station responses are ignored.

271 Node tests passed. Build passed with the known chunk warning and
132 unchanged lint findings. Chrome verified station changes, first-day
loading and repeat opens at 1366x768, 390x844 and 320x568. A KARB card
with USC00200228 history used the latter's 2003 limit. Simulated Feb 15
and failed responses verified partial-month disabling and fallback.
Local preview 5176 proxies to the isolated read-only backend on 8016.

To undo only this refinement, remove the availability client and tests,
and reverse the lower-bound changes in StationDayNavigation, DayCalendar,
dayNavigation and its tests. Preserve the initial calendar and playback.

## 2026-12-20 - Calendar date selector

Codex | local review | codex/calendar | base 49030c1 (approved daily modals)

StationDayNavigation opens DayCalendar from the icon or date heading.
The native dialog uses existing Lucide icons and HTML selects. The calendar
uses station Today, the same last forecast day as Next day and the existing
historical loader. No station-specific earliest observation is advertised,
so dates without records retain the existing empty state. Calendar month
layout uses UTC date arithmetic in dayNavigation.ts.

268 tests passed including leap centuries, forecast bounds and January
rollover. Build passed with the known chunk warning. ESLint matched all
132 baseline findings. In Chrome with Tokyo browser time, KARB loaded
February 29, 2000, stepped into March and back, and returned to Today.
The heading, focus return and six-week layout passed at 1366x768, 390x844
and 320x568. These are browser viewports, not physical devices.

Keep the three playback preview copies listed below out of the calendar
commit. To reverse, revert only the dedicated calendar commit after approval.

## 2026-12-20 - Weather details for one station day

Codex | local review | codex/day-modals | base 4cb5009 (approved Sunshine)

Wind, Humidity, Dew Point, Cloud Cover and Precipitation open on the
selected station date without a range toggle. Conditions also uses that
date for Today. The shared stationDayRows helper matches ts_local against
the station's local_date, keeping both occurrences of repeated hours.
The chart sizes adapt to viewport height. Cumulative precipitation remains
available. Existing observation sources and weather formulas are unchanged.

Preview on 5176 includes the three playback files from 5c883e3 as
unstaged copies. Exclude src/sky/SkyLayer.tsx, src/sky/scene.ts and
tests/skyMoon.test.mjs from the modal commit. Revert the dedicated modal
commit to return to Sunshine behavior. The playback branch is independent.

265 Node tests passed, build passed with the known chunk warning, and
ESLint matched all 132 baseline findings. Chrome checked KARB Today and
Dec 19 at 1366x768, 390x844, 375x667 and 320x568 with the browser set to
Tokyo. The six charts fit, the Conditions panel scrolls vertically, and
Cumulative toggled in both modes. Physical phone access was not tested.

## 2026-12-20 - Sunshine for the selected day

Codex | local review | codex/sunshine-modal | base 0d5bc17

StationSummaryCard and SunshineModal share the same two-decimal hours
formatter and daytime total. sunshineDisplay.ts filters existing hourly
rows by station-local date. SunshineChart and SunshineModal.css replace
the range toggle and midnight divider with responsive chart space and
keep the tooltip within the modal. Data sources and calculations are unchanged.

All 262 tests passed, including sunshineDisplay.test.mjs. Build passed
with the existing chunk warning. ESLint matched all 132 baseline findings.
Chrome showed both modes without overflow at 1366x768, 390x844, 375x667
and 320x568 using fixture totals and read-only historical data.

To reverse, revert the dedicated Sunshine commit once committed. The
playback entry lives on the separate branch at 5c883e3. Retain both
entries when integrating the two independently created changelogs.
