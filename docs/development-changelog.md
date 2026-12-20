# Frontend development changelog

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
