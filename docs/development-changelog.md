# Frontend development changelog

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
