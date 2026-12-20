# Weather, Astronomy & Custom Conditions

This subsystem turns either a US ZIP code or user-adjusted custom sliders into a unified `WeatherData` structure (`src/types.ts`) consumed by both the dashboard and the desktop overlay.

## Live Weather Pipeline (`src/weather.ts`)

`fetchWeatherByZip(rawZip, options)` orchestrates live lookups and always returns a discriminated `WeatherResult` (`{ ok: true, data } | { ok: false, error }`) rather than throwing, mapping timeouts and network failures to user-facing messages. Both `fetchImpl` and `now` can be injected via `FetchWeatherOptions` for deterministic unit tests.

### 1. ZIP Normalization & Dual-Geocoder Fallback

1. `normalizeZipCode` validates a 5-digit US ZIP or `ZIP+4` and returns the 5-digit prefix.
2. `resolveZipCode` queries **Zippopotam.us** (`api.zippopotam.us/us/<zip>`) first with a 10-second `AbortSignal.timeout`.
3. If Zippopotam returns `404`, unusable coordinates, or throws an HTTP/network error, it falls back to **Open-Meteo Geocoding** (`geocoding-api.open-meteo.com/v1/search`, filtered to `countryCode=US`), converting full state names in `admin1` to 2-letter postal abbreviations via `US_STATE_ABBREVIATIONS`.
4. **Error precedence**: If Zippopotam threw an error and Open-Meteo returns no results, `resolveZipCode` rethrows the Zippopotam error so a service outage isn't misreported to the user as "No US location found".

### 2. Current Conditions Fetch

`fetchOpenMeteoConditions` requests current measurements (`temperature_2m`, `relative_humidity_2m`, `apparent_temperature`, `is_day`, `precipitation`, `weather_code`, `cloud_cover`, `wind_speed_10m`, `wind_direction_10m`, `visibility`) and 1-day daily `temperature_2m_max`/`min` in imperial units (`fahrenheit`, `mph`, `inch`, `timezone=auto`).

It returns both `CurrentConditions` and Open-Meteo's `utc_offset_seconds` so subsequent astronomy calculations align to the queried location's local calendar day.

## Astronomy Calculations (`src/astronomy.ts`)

`computeCelestialData(date, latitude, longitude, options)` wraps `suncalc` to produce `CelestialData`:

- **Timezone offset resolution (`getUtcOffsetMinutes`)**: Prefers an explicit `utcOffsetSeconds` when supplied (from Open-Meteo); otherwise derives the offset for an IANA `timezone` string by formatting `date` via `Intl.DateTimeFormat(..., { hourCycle: "h23" })` and comparing against `date` truncated to whole seconds (avoiding sub-second rounding skew).
- **Positions & rise/set times**: Computes current Sun and Moon azimuth (`[0, 360)`), altitude, above-horizon status, `sunrise`/`sunset`/`solarNoon`, `moonrise`/`moonset`, `alwaysUp`/`alwaysDown` polar flags, lunar `phase`, `illuminationFraction`, `waxing`, and `distanceKm`.
- **24-hour sky paths (`sampleDailyPaths`)**: Starting at local midnight (or `date - 12h` if no offset is known), samples Sun and Moon azimuth/altitude every 30 minutes for 49 points inclusive (`0..48`).

## Formatting & WMO Mapping (`src/format.ts`)

Pure formatting helpers shared between main and renderer:

- `describeWmoCode(code, isDay)` — Maps standard WMO weather codes (0–99) to human-readable labels and one of 10 `WeatherCategory` values used for dashboard icons and background themes.
- `degreesToCompass` — Maps any finite bearing to the nearest 16-point compass string (`N`, `NNE`, …, `NNW`).
- `formatTemp`, `formatWind`, `formatPrecip` — Format values in imperial (`°F`, `mph`, `in`) when `unit === "F"` and metric (`°C`, `km/h`, `mm`) when `unit === "C"`.
- `formatObservationTime` — Parses Open-Meteo's local `YYYY-MM-DDTHH:MM` timestamp directly via regex instead of `new Date(...)` so the host machine's local timezone never shifts the displayed observation hour.
- `describeMoonPhase` & `moonPhaseToIllumination` — Maps normalized lunar phase `[0, 1)` to the 8 standard phase names and approximates disc illumination via `(1 - cos(2π·phase)) / 2`.
- `formatCelestialTime` — Formats UTC ISO rise/set timestamps in the location's IANA timezone, falling back to UTC if the timezone identifier is invalid.

## Dashboard SVG Visuals (`src/sky-visual.ts`)

Pure SVG string generators (tested directly in Node without a DOM):

- **`renderSkyDiagramSvg(astronomy)`** — Renders a `480×172` azimuth (`0°–360°`, N–E–S–W–N) vs. altitude (`-90°..+90°`) plot with horizon line, Sun/Moon markers, dimmed opacity below the horizon, automatic Sun/Moon label collision offset, and dashed 24-hour trajectories.
- **`buildSkyPathData(points)`** — Inserts a new `M` move command whenever consecutive azimuth samples wrap across North (`|Δaz| > 180°`) to prevent horizontal streaks across the chart.
- **`renderMoonPhaseSvg(fraction, waxing, size)`** — Renders a Northern Hemisphere lunar disc using a circular outer limb arc and an elliptical terminator arc (collapsing to a straight line near quarter phase `rx < 0.05`).

## Custom Conditions & Presets (`src/custom.ts`)

Custom mode operates completely offline by synthesizing a `WeatherData` object identical in shape to live data:

- **Bounds & options**: `MEASUREMENT_BOUNDS` defines slider `min`, `max`, and `step` for all 14 numeric inputs; `WMO_CONDITION_OPTIONS` defines the 28 selectable weather codes.
- **Built-in seasonal presets (`DEFAULT_SEASON_PRESETS`)**: 4 immutable presets (`Spring Showers`, `Summer Heatwave`, `Crisp Autumn`, `Winter Blizzard`). `DEFAULT_CUSTOM_CONDITIONS` defaults to `Winter Blizzard`.
- **Sanitization (`sanitizeCustomConditions`)**: Coerces, clamps, and rounds untrusted partial inputs field-by-field against `MEASUREMENT_BOUNDS` and valid WMO codes, substituting `fallback` for missing or `NaN` values.
- **Synthesis & extraction**:
  - `buildCustomWeatherData` turns `CustomConditionsInput` into `WeatherData` (setting `observedAt: "custom"`, empty `path: []`, and `null` rise/set times).
  - `extractCustomConditionsFromWeather` seeds Custom sliders from live weather (**Copy from Live**), synthesizing `±6°F` high/low bounds if daily extremes are `null`.
- **Preset management**:
  - `saveUserPreset` normalizes whitespace, enforces `MAX_PRESET_NAME_LENGTH` (40), rejects collisions with built-in seasonal preset names, and updates in place on case-insensitive name match with an existing user preset.
  - `parseStoredUserPresets` drops malformed entries, built-in name collisions, and duplicate IDs/names while sanitizing every preset's conditions.
