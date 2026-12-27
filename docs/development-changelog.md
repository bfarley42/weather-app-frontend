# Frontend development changelog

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

## 2026-12-21 - Hourly delays and current wind

Codex | local review | codex/hourly-freshness | base 0d5bc17

StationSummaryCard uses the hero wind selection for current speed, direction
and matching gust. AVG WIND stays a daily average. The maximum gust remains
a rolling 24-hour statistic. Hourly report and live times are distinct.
Only explicit sky counts establish missing daytime hours. Rain totals with
missing inputs show --. Backend-supplied zeroes cannot be disambiguated.

KIAH regression and missing-data checks in tests/hourlyNotice.test.mjs.
27 focused tests on the feature branch, 278 cumulative tests and the preview
build passed. Changed-file lint retains the existing explicit any in the card.
Review on port 5176. Backend docs in docs/hourly-freshness-review on
codex/sunshine-docs. Roll back the card changes and the new helper and test
together. No backend or stored data changes.
