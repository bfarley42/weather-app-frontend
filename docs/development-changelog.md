# Frontend development changelog

## 2026-12-23 - Precipitation verification and gauge notes

- Branch `codex/precip-evidence` from f06bd01. The historical tile and modal retain the API's unverified label even with full evidence. Only partial coverage adds an hour count. Totals and missing-data rules are unchanged.
- Shared precipitationContext in historicalTileDetails.ts explains snow undercatch on unverified snow or retained low-ratio days. A low gauge_status with a valid since date adds a separate station warning and clarifies when it began after the viewed date.
- Browser checks at 390 and 1366 px with live summaries for KBIX 2026-06-19 (6.89 in unverified), KDCY 2025-12-11 (0.01 in unverified, snow) and KARB 2026-06-15 (verified zero). Verified the low-gauge warning in both layouts on the tile card and modal using production KBQK 2026-09-01 (low since Aug 29, 2026).
- 304 tests passed including precipitationContext.test.mjs. Build passed. Lint remains at 113 errors and 19 warnings. Frontend only. To reverse, revert this branch's presentation, types, tests and log entry together.

## 2026-12-23 - Place-first weather headings

Codex | PR #20 | codex/place-first | rebased on frontend main 81ebf39

City and ZIP selections keep their place label and search distance. Nearby
selection uses the supplied place label or "My location" when the endpoint
returns only station details. Direct station searches retain their heading.
Today names the hourly station and uses only its place-relative distance.
History, records, snow and forecasts identify their own station. Snowfall
near a station may include nearby observers and analysis.

Verified in Edge using Washington, DC and ZIP 22201 (same KDCA, different
distances), direct KDCA, DeKalb (KDKB live and USC00112223 history/records),
and Ann Arbor's December 14, 2026 snowfall tile and modal (KARB). Phone
and desktop checks, 296 Node tests and build passed. Lint matched baseline
at 113 errors and 19 warnings. No new requests or weather calculation changes.
Revert this display change together with its selection metadata and tests.
After PR #19, threaded records retain the area attribution and calendar
range. Station-only records keep the specific station attribution.

## 2026-12-22 - Threaded station records

Codex | local review | codex/record-source | base 3148aeb

StationSummaryCard labels the combined records from /records and uses only
the selected day-summary source for historical badges. The calendar can
reach the threaded start year (January 1 when only a year is supplied)
when the records and calendar stations match. Existing earlier dates and
forecast limits remain available. No extra requests or backend changes.

For Claude: KDEN /records returns since 1872 and own_since 2025-10-23.
The station_threads mapping exposes the use_before cutoff as own_since.
The UI therefore shows 2025. If the station-history label should say 1994,
please supply the intended year separately from the cutoff or correct
own_since as appropriate. The current availability endpoint starts at
2025-09-01 despite threaded day summaries being accessible back to 1872.

Edge 390 and 1366 px: selected KDEN July 4, 1950 via the calendar and
confirmed the badge. KDEN Dec 21, 2026 has no badge. KARB has neither
thread label nor badge. 297 tests passed, build passed, lint unchanged.
Revert this frontend diff together to remove the labels and calendar extension.

## 2026-12-22 - Historical station reporting and precipitation evidence

Codex | local review | codex/station-reporting | base a6be199

The historical card follows not_reporting for maintenance and missing sensors.
When other sensors reported but temperatures are missing, the message now
specifies temperature. Maintenance flag hours alone never imply an outage.
The precipitation tile and modal use the supplied total and precip_unverified.
The unverified note uses precip_hours_with_evidence and expected_hours.
PR #18 review fix after backend #40: preserve verified published totals
without hourly evidence. Show "No hourly data for this day" in the modal.
Suppress unverified totals with zero evidence and leave missing inputs unknown.
No Today or backend changes.

Checked KARB production responses in Edge at 390 and 1366 px. June 21,
2024 shows 0.00" without hourly data. June 20, 2026 has no sensor data.
June 21, 2026 is now 0.00" unverified with 1 of 24 hours of evidence.
December 21, 2026 shows verified 0.00". All 293 tests and the build passed.
Revert the review fix to restore the original PR behavior.

## 2026-12-22 - Sunshine over actual daylight

Codex | local review | codex/sunshine-daylight | frontend base d287567 | API 07e9382

StationSummaryCard selects daylight_v1 for the reported station and date.
SunshineModal and SunshineChart use that same summary, including the cutoff,
intervals, coverage and individual UTC contributions. No hourly request for
this method. Only older responses use the separate 8 AM to 6 PM view and
shared legacy factors. The cloud tile retains its existing window. The old
sky-count warning now describes cloud data alone when daylight_v1 is present.

Sparse historical days use the explicit temperature and wind counts. With
no temperatures, the card shows the empty-day message. Wind coverage uses
calendar_day_hours (including DST). Missing or partial precipitation is
withheld. The chart highlights only the latest observed daylight bar by
default and never outlines an empty hour.

For Claude: KARB 2026-06-20, 06-21 and 07-04 return 24 precipitation
entries and a published zero, even with zero temperature reports and
zero or one wind and sky reports. api/day_summary.py sets zero_evidence
to provider_reported unconditionally. The reporting window is verified
on the published observation, but accumulation_period_verified is false.
The frontend conservatively withholds unverified zeros on temperature-empty
days. This can hide a real dry day. Please distinguish measured zero from
filled or absent precipitation in the API. KARB June 15 is a full-coverage
dry control. Verified all four dates at 390 and 1366 px in Edge.

Review with PANC 2026-06-21, KARB 2026-06-21, PABR summer and winter,
and Today. See tests/daylight.test.mjs for the status and DST cases.
Revert this frontend change as a unit to restore the legacy presentation.
No backend, database or scheduled work.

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

## 2026-12-21 - Freezing fog in current observations

Codex | codex/freezing-fog | base 0d5bc17 | approved locally

At KARB on Dec 21 at 06:11 EST, NWS reported Freezing Fog and FZFG CLR.
The text fallback incorrectly added FZRA. nowConditions.ts now requires
explicit freezing rain or drizzle, keeps fog dry and retains the separate
drizzle/rain flags on coded reports. scene.ts and weatherIcons.tsx also
require explicit precipitation for their freezing fallbacks. Radar and
freshness rules are unchanged.

Three new tests in tests/nowConditions.test.mjs failed before the patch.
263 branch tests and 274 cumulative tests passed. Build passed with the
known chunk warning. Lint matched all 132 base findings. Chrome replay
on 5176 showed FZFG, fog icons, no precipitation and zero rain animation.
Use the fixture to reproduce the report after live weather changes.

The detached fe-codex-fog-preview combines the patch with the prior
preview. Keep that worktree out of commits. Retain other branches' log
entries at integration. To reverse, revert only the fog
commit, preserving the calendar and earlier changes.

## 2026-12-20 - Station-specific calendar bounds

Codex | codex/calendar | refinement to the calendar below

The historical station passed to StationDayNavigation supplies the lower
bound through GET /api/stations/{station_id}/availability. Backend: bfarley42/Weather #31
(merged 2026-12-22) and docs/station-availability.md.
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

To reverse, revert only the dedicated calendar commit after approval.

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
## 2026-12-20 - Today playback starts at Now

Codex | approved locally | codex/today-playback-now | base 0d5bc17

SkyLayer starts fresh playback and replay at the displayed Now minute. The
playbackStart helper in scene.ts keeps the 8 AM default on past and forecast
dates. The Today Play label now reflects the start time. Pause, resume,
scrubbing, animation speed and weather calculations are unchanged.

All 262 Node tests passed, including two new skyMoon tests. Build passed
with the existing chunk warning. ESLint matched the base at 113 errors and
19 warnings. Chrome with mocked data and a Tokyo browser clock confirmed
New York playback at 2:37 PM, pause and resume at 3:02 PM, and Los Angeles
playback from 11:57 PM to midnight.

To reverse, revert the dedicated playback commit.
