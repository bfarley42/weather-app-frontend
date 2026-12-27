# Frontend development changelog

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
