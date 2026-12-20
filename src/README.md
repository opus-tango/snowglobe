# Core Application & Electron Shell (`src/`)

This document covers the Electron process architecture, IPC contract, window/tray lifecycle, and shared build/persistence conventions for Snowglobe.

For domain details, see:
- [Weather, Astronomy & Custom Conditions](../docs/weather-and-astronomy.md)
- [Overlay Runtime & Simulation](../docs/overlay-simulation.md)
- [Overlay Canvas Visual Renderers](overlay-visuals/README.md)

## Process Architecture

Snowglobe runs three Electron contexts communicating over a minimal, sandboxed IPC bridge:

```text
┌───────────────────────────────────────────────────────────────────┐
│ Main Process (src/main.ts)                                        │
│  • Manages BrowserWindows, System Tray, single-instance lock      │
│  • Executes network weather lookups (weather.ts) & suncalc math   │
│  • Caches latestOverlayWeather for newly opened overlays          │
└──────────────▲──────────────────────────────────▲─────────────────┘
               │ preload.cts (window.snowglobe)   │ preload.cts
┌──────────────┴──────────────┐    ┌──────────────┴─────────────────┐
│ Dashboard (index.html)      │    │ Overlay (overlay.html)         │
│  • src/renderer.ts          │    │  • src/overlay.ts              │
│  • Live ZIP & Custom UI     │    │  • Full-screen 2D canvas       │
│  • Pushes updates to overlay│    │  • Independent refresh timers  │
└─────────────────────────────┘    └────────────────────────────────┘
```

### Security & Preload Bridge (`src/preload.cts`)

Both windows load with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and strict `default-src 'self'; script-src 'self'` CSP headers in `index.html` and `overlay.html`.

`src/preload.cts` uses `.cts` so TypeScript emits CommonJS (`dist/preload.cjs`) even though `package.json` sets `"type": "module"`, as Electron sandboxed preloads require CommonJS. It exposes only the typed `SnowglobeApi` on `window.snowglobe`.

## IPC Channels

| Channel | Direction | Pattern | Purpose |
| --- | --- | --- | --- |
| `weather:getByZip` | Renderer → Main | `invoke` | Validates ZIP string and runs `fetchWeatherByZip` |
| `celestial:getPosition` | Renderer → Main | `invoke` | Clamps coordinates and computes `CelestialData` via `suncalc` |
| `overlay:toggle` | Dashboard → Main | `invoke` | Opens or closes the overlay window; returns new open state |
| `overlay:getState` | Dashboard → Main | `invoke` | Returns whether the overlay window is currently open |
| `overlay:pushWeather` | Dashboard → Main | `send` | Updates `latestOverlayWeather` and forwards to the overlay |
| `overlay:weatherUpdated` | Main → Overlay | `send` | Delivers `OverlayWeatherMessage` (also replayed on `did-finish-load`) |
| `overlay:stateChanged` | Main → Dashboard | `send` | Keeps the **Overlay On/Off** button synchronized |
| `app:quit` | Dashboard → Main | `send` | Sets `isQuitting = true`, tears down overlay + tray, and exits |

## Window & System Tray Lifecycle (`src/main.ts`, `src/tray-icon.ts`)

- **Single-instance lock**: `app.requestSingleInstanceLock()` prevents duplicate instances; launching a second instance focuses the existing dashboard window.
- **Startup modes**: Launches both dashboard and overlay by default, or only the overlay when started with `--overlay`.
- **Hide-on-close**: Closing the dashboard window prevents destruction and hides it while `isQuitting` is `false`. Clicking or double-clicking the system tray icon restores and focuses it. Clicking **Quit** (or OS quit via `before-quit`) sets `isQuitting = true` and exits cleanly.
- **Overlay window behavior**: Non-focusable, frameless, transparent, `skipTaskbar: true`, `setIgnoreMouseEvents(true, { forward: true })`, `"screen-saver"` always-on-top level, and visible on all workspaces/full-screen spaces. Display `display-metrics-changed`, `display-added`, and `display-removed` events keep its bounds synced to `screen.getPrimaryDisplay().bounds`.
- **Procedural icons (`src/tray-icon.ts`)**: Generates 16px/32px (1x/2x HiDPI tray) and 64px (window) PNG icons at runtime using a 4×4 supersampled vector rasterizer and a minimal zero-dependency RGBA PNG encoder (`node:zlib` deflate), avoiding committed binary image assets.

## Dashboard Renderer (`src/renderer.ts`)

`src/renderer.ts` manages DOM state for `index.html`:

- **Stale-request protection**: `loadWeather` increments `activeRequestId` per request and ignores responses if a newer ZIP search started or the user switched to Custom mode.
- **Live celestial updates**: A 60-second interval refreshes Sun/Moon positions via `getCelestialPosition` without re-querying Open-Meteo.
- **Theme classes**: Applies `weather-bg-<category>` classes defined in `src/styles.css` to `#app-body` based on the active `WeatherCategory`.
- **Preset tracking**: Highlights the active seasonal or user preset whenever `customConditions` matches a preset by value (`conditionsEqual`), clearing the highlight as soon as any slider diverges.

## Shared `localStorage` Keys

Both `index.html` and `overlay.html` load from `file://` in the same Electron origin and share `localStorage`:

| Key | Format | Consumers |
| --- | --- | --- |
| `snowglobe:lastZip` | 5-digit ZIP string | Dashboard, Overlay |
| `snowglobe:unit` | `"F"` or `"C"` | Dashboard |
| `snowglobe:mode` | `"live"` or `"custom"` | Dashboard, Overlay |
| `snowglobe:customConditions` | JSON `CustomConditionsInput` | Dashboard, Overlay |
| `snowglobe:customPresets` | JSON `ConditionPreset[]` | Dashboard |

All storage reads are wrapped in `try/catch` and validated/sanitized on load so corrupt or restricted storage falls back cleanly to defaults.

## Build & Test Layout

- TypeScript compiles with `module: "NodeNext"` and `verbatimModuleSyntax: true`, so internal imports use `.js` extensions (e.g., `./format.js`).
- Unit tests sit beside the modules they cover (`src/*.test.ts`) and run against compiled output via Node's built-in test runner (`pnpm test`).
- CSS is compiled with `@tailwindcss/cli` v4 from `src/styles.css` into `dist/styles.css`.
