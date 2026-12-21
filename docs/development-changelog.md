# Frontend development changelog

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
