# City vs. city: frontend guide (for Codex)

The backend endpoint `GET /api/climate/compare` is live in production. This guide covers **city vs. city only**. Then vs. now (`/api/climate/then-now`) gets its own guide after backend PR #68 is merged.

Follow `AGENTS.md`. Extend the existing components and keep the visual rules. Don't add dependencies without asking.

## Endpoint
`GET {API_URL}/api/climate/compare?a=<place>&b=<place>[&years=YYYY-YYYY]`

- `API_URL` comes from `src/config.ts`: production is `https://weather-api-huq7.onrender.com`; in dev it is `VITE_API_URL` or `http://127.0.0.1:8000`.
- **`a`, `b`** (required): a place key, `kind:id`.
  - `city:<geoname id>`, for example `city:4984247` (Ann Arbor) or `city:5261457` (Madison).
  - `zip:<5-digit ZIP>`, for example `zip:48104`.
  - `station:<station id>`, for example `station:KORD`.
- **Building the key from search:** take it from a search result's `selected_location` (`/api/stations/search?q=…`), as `src/utils/locationResolution.ts` already does.
  - **The search returns `kind: "zipcode"` for ZIPs. Send it as `zip:`.**
  - City results use `kind: "city"` with the geoname id; pass them as they are.
  - A search can list one city twice, once per station (Ann Arbor: `USC00200230` and `KARB`). The comparison uses the city key either way, so dedupe on `selected_location`.
- **`years`** (optional): the averaging window, inclusive.
  - Default: the last 30 complete years, `today.year - 30 .. today.year - 1` (now 1996–2025).
  - Offer the default and, if you add a picker, a few fixed windows such as 1991–2020. Don't offer free text.
- Responses usually take 0.5–1.5 s. Show a loading state, and cancel stale requests when either place changes.

## Response
`years` is the window as text ("1996–2025", with an en dash). `a` and `b` describe the two places, and `elements` always lists four entries in this order: `winter`, `summer`, `rain`, `snow`.

### Place labels (`a`, `b`)
| Field | Use |
|---|---|
| `label` | **The title**: the place the user searched ("Ann Arbor, MI"). |
| `station_name` | **Small print under the title**: "Data: Ann Arbor U Of Mich (USC00200230)". The backend title-cases it; show it as given. |
| `history_station` | The station id in the small print. |
| `now_station` | When set, the place's live "now" station differs from the history station (Ann Arbor: KARB). Not needed on this card; don't present it as the data source. |
| `rule` | Why that station was chosen (`a` pick, `b` official site, `c` long record nearby, `d` nearest decent, `keep`, or `null`). For debugging only; don't show it. |
| `place` | The key you sent. |

Two notes on stations:
- With `CITY_RULES_ENABLED` off, a city uses today's station (Ann Arbor: KARB) and `rule` is `null`. The UI needs no change for that.
- Sentences use the short name ("Ann Arbor"), not the label with its state.

### Elements
Each element has `element`, `label` (heading text), `a` and `b` (one value each), `difference` and `sentence`.

| Field in `a` / `b` | Meaning |
|---|---|
| `value` | The average over the window: °F for winter and summer, inches a year for rain (rain plus melted snow), inches a season for snow. |
| `high`, `low` | Winter and summer only: the average daily high and low, °F. Show them beside the value ("high 35.1 / low 21.0"). Absent for rain and snow. |
| `years_used` / `years_expected` | Complete years behind the value. Show "30 of 30 years" in small print or a tooltip. |
| `status` | `"shown"` or `"hidden"`. **Never display the value of a hidden side.** It may be non-null (LA snow: 0.0 from 3 years) but isn't reliable. |
| `reason` | Why it is hidden, for example "too few complete years (3 of 30; 24 needed)". Show "Not enough data" with the reason in a tooltip. |
| `note` | For example "It almost never snows here" (snow under half an inch a season). Show it instead of a number or under it. |

- `difference` is `a.value - b.value`, or `null` when either side is hidden.
- `sentence` is the headline, written by the backend: "Winters in Ann Arbor are about 5 °F milder than in Madison." It is `null` when either side is hidden. **Use the backend's sentence. Don't build your own from `difference`.** When it is `null`, show the two values (or "Not enough data") with no sentence.
- Units: show °F with one decimal; show inches with two decimals for rain and one for snow, as the values come.

### Sunshine
`sunshine` holds `a` and `b` (each an object or `null`) and `difference_pct` (`a - b` in percentage points, or `null`).

| Field | Use |
|---|---|
| `sunshine_est_pct` | Main number: "36 % estimated sunshine". |
| `cloud_pct` | The daylight cloud cover behind it, for a tooltip. |
| `label` | "Estimated sunshine, last 12 months": the heading. |
| `months` | The period ("2025-12..2026-11"). Show it as "Dec 2025 – Nov 2026". |
| `source`, `note` | **Always visible** in small print: "Estimated from ERA5 reanalysis cloud cover over daylight hours; not measured" and "One year only, not a climate average." |
| `station_id` | The station whose grid cell was used. It may be the place's "now" station (Ann Arbor uses KARB). |
| `days` | Days with data (365 or 366 when complete). |

- Keep sunshine **visually separate** from the four climate elements: a different section with its own heading. It is not a 30-year average.
- When a side is `null` (no cloud data near that station, for example Los Angeles downtown), show "No sunshine estimate for {label}" on that side, and no difference.

## Sample: Ann Arbor vs. Madison
`GET /api/climate/compare?a=city:4984247&b=city:5261457`, with the city rules on, taken 2026-12-27:

```json
{
  "years": "1996–2025",
  "a": {
    "place": "city:4984247",
    "label": "Ann Arbor, MI",
    "history_station": "USC00200230",
    "station_name": "Ann Arbor U Of Mich",
    "rule": "a",
    "now_station": "KARB"
  },
  "b": {
    "place": "city:5261457",
    "label": "Madison, WI",
    "history_station": "KMSN",
    "station_name": "Madison Dane County Regional Ap",
    "rule": "b",
    "now_station": null
  },
  "elements": [
    {
      "element": "winter",
      "label": "Winter average",
      "a": {
        "element": "winter",
        "label": "Winter average",
        "value": 28.0,
        "years_used": 30,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null,
        "high": 35.1,
        "low": 21.0
      },
      "b": {
        "element": "winter",
        "label": "Winter average",
        "value": 23.0,
        "years_used": 30,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null,
        "high": 30.7,
        "low": 15.3
      },
      "difference": 5.0,
      "sentence": "Winters in Ann Arbor are about 5 °F milder than in Madison."
    },
    {
      "element": "summer",
      "label": "Summer average",
      "a": {
        "element": "summer",
        "label": "Summer average",
        "value": 71.1,
        "years_used": 30,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null,
        "high": 82.1,
        "low": 60.1
      },
      "b": {
        "element": "summer",
        "label": "Summer average",
        "value": 70.2,
        "years_used": 30,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null,
        "high": 80.6,
        "low": 59.8
      },
      "difference": 0.9,
      "sentence": "Summers in Ann Arbor are about 0.9 °F warmer than in Madison."
    },
    {
      "element": "rain",
      "label": "Rain and melted snow, per year",
      "a": {
        "element": "rain",
        "label": "Rain and melted snow, per year",
        "value": 39.0,
        "years_used": 30,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null
      },
      "b": {
        "element": "rain",
        "label": "Rain and melted snow, per year",
        "value": 36.75,
        "years_used": 30,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null
      },
      "difference": 2.25,
      "sentence": "Ann Arbor gets about 2 inches more rain and melted snow a year than Madison."
    },
    {
      "element": "snow",
      "label": "Snowfall, per season",
      "a": {
        "element": "snow",
        "label": "Snowfall, per season",
        "value": 59.8,
        "years_used": 30,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null
      },
      "b": {
        "element": "snow",
        "label": "Snowfall, per season",
        "value": 48.9,
        "years_used": 29,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null
      },
      "difference": 10.9,
      "sentence": "Ann Arbor gets about 11 inches more snow a season than Madison."
    }
  ],
  "sunshine": {
    "a": {
      "months": "2025-12..2026-11",
      "cloud_pct": 64,
      "sunshine_est_pct": 36,
      "days": 365,
      "station_id": "KARB",
      "label": "Estimated sunshine, last 12 months",
      "source": "Estimated from ERA5 reanalysis cloud cover over daylight hours; not measured",
      "note": "One year only, not a climate average."
    },
    "b": {
      "months": "2025-12..2026-11",
      "cloud_pct": 61,
      "sunshine_est_pct": 39,
      "days": 365,
      "station_id": "KMSN",
      "label": "Estimated sunshine, last 12 months",
      "source": "Estimated from ERA5 reanalysis cloud cover over daylight hours; not measured",
      "note": "One year only, not a climate average."
    },
    "difference_pct": -3
  }
}
```

`&years=1991-2020` gives the same shape with `"years": "1991–2020"`.

## Missing data: Chicago vs. Los Angeles (snow and sunshine)
`GET /api/climate/compare?a=city:4887398&b=city:5368361`, showing only the snow element and sunshine:

```json
{
  "elements": [
    {
      "element": "snow",
      "label": "Snowfall, per season",
      "a": {
        "element": "snow",
        "label": "Snowfall, per season",
        "value": 38.2,
        "years_used": 27,
        "years_expected": 30,
        "status": "shown",
        "reason": null,
        "note": null
      },
      "b": {
        "element": "snow",
        "label": "Snowfall, per season",
        "value": 0.0,
        "years_used": 3,
        "years_expected": 30,
        "status": "hidden",
        "reason": "too few complete years (3 of 30; 24 needed)",
        "note": null
      },
      "difference": null,
      "sentence": null
    }
  ],
  "sunshine": {
    "a": {
      "months": "2025-12..2026-11",
      "cloud_pct": 63,
      "sunshine_est_pct": 37,
      "days": 365,
      "station_id": "KORD",
      "label": "Estimated sunshine, last 12 months",
      "source": "Estimated from ERA5 reanalysis cloud cover over daylight hours; not measured",
      "note": "One year only, not a climate average."
    },
    "b": null,
    "difference_pct": null
  }
}
```

Render this as: Chicago 38.2 in (27 of 30 years); Los Angeles "Not enough data" (tooltip: the reason); no sentence; and in the sunshine section, "No sunshine estimate for Los Angeles, CA".

## Errors
Every error body is `{"detail": …}`. Show a short message on the card and keep the last good result off-screen.

| Status | When | Example `detail` | UI |
|---|---|---|---|
| 404 | Unknown city or ZIP, or no station for the place | `"Unknown city"`, `"Unknown ZIP"`, `"No station for this place"` | "We don't have climate data for {place}." |
| 422 | Bad place key | `"a place is city:<id>, zip:<zip> or station:<id>"`, `"city:<id> needs a numeric id"` | Treat as a bug: log it, show "Something went wrong". |
| 422 | Bad `years` | `"years must be YYYY-YYYY"` | Same; the picker should prevent it. |
| 422 | `a` or `b` missing | FastAPI list: `[{"type":"missing","loc":["query","b"],…}]` | Don't send until both places are chosen. |
| 503 | Summaries not built (only during a rebuild) | `"Climate summaries are not built yet"` | "Climate comparisons are being updated; try again later." |
| network / 5xx | — | — | "Couldn't load the comparison" with a retry. |

Comparing a place with itself is allowed: every difference is 0 and every sentence says "about the same". Disable that pairing in the picker.

## Checklist
- Unit tests in `tests/*.test.mjs` (Node test runner) for:
  - the key builder (`zipcode` → `zip`);
  - hidden sides with no value and no sentence;
  - a `null` sunshine side;
  - the `months` formatting.
- `npm run build` and `npm run lint` (compare lint counts against `origin/main`).
- Screenshots on phone and desktop, light and dark, for Ann Arbor vs. Madison and Chicago vs. Los Angeles (per `AGENTS.md`).
