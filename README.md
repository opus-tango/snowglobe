# Snowglobe

Snowglobe is an Electron desktop weather app with two synchronized views:

1. **Weather Dashboard** — Displays current US local weather by ZIP code, real-time Sun & Moon sky tracking, and a Custom mode for simulating any weather or celestial scenario.
2. **Ambient Desktop Overlay** — A full-screen, transparent, click-through overlay that subtly reflects current conditions along the edges of your selected monitor(s) (sun/moon glow and light shafts, drifting parallax clouds and fog, rain/snow particles, and warm/cold bottom-edge accents) without blocking desktop input.

Live weather requires **no API key** (powered by [Open-Meteo](https://open-meteo.com/) and [Zippopotam.us](https://www.zippopotam.us/)).

## Features

- **Live US ZIP Weather** — Accepts 5-digit US ZIP codes (or `ZIP+4`), with automatic geocoder fallback and unit switching between imperial (`°F`, `mph`, `in`) and metric (`°C`, `km/h`, `mm`).
- **Real-Time Astronomy** — Computes Sun and Moon azimuth, altitude, rise/set times, lunar phase & illumination, and 24-hour sky trajectories locally via `suncalc`, updated every minute.
- **Custom Simulated Conditions** — Switch to Custom mode to adjust 14 measurements (temperature, feels-like, high/low, humidity, cloud cover, wind speed/direction, precipitation, Sun/Moon positions, lunar phase), WMO weather code, and day/night state with live dashboard and overlay preview. Includes 4 built-in seasonal presets (**Spring Showers**, **Summer Heatwave**, **Crisp Autumn**, **Winter Blizzard**), **Copy from Live**, and persistent user presets.
- **Low-Overhead Ambient Overlay** — Smoothly eases between condition updates and automatically halts its `requestAnimationFrame` loop when the scene is calm and settled.
- **System Tray Background Mode** — Closing the dashboard hides it to the system tray while keeping the desktop overlay active.

## Requirements & Setup

Snowglobe uses `pnpm` (configured in `package.json`).

```bash
pnpm install
pnpm start
```

`pnpm start` compiles TypeScript (`src/` → `dist/`), builds the Tailwind CSS bundle (`src/styles.css` → `dist/styles.css`), and launches Electron.

### Launch Overlay Only

To launch directly into the ambient desktop overlay without opening the dashboard window (using the last saved mode/ZIP from `localStorage`):

```bash
pnpm build
npx electron . --overlay
```

Click the Snowglobe system tray icon at any time to open the dashboard window.

### Building Windows Installers

To build per-user (no-admin) Windows installers (both `.exe` via NSIS and `.msi` via WiX):

```bash
pnpm dist:win
```

Output installers are written to `release/`:
- `release/Snowglobe Setup <version>.exe` — Per-user NSIS installer
- `release/Snowglobe <version>.msi` — Per-user MSI installer

## Using the App

- **Live Mode**: Enter any 5-digit US ZIP code (or click a sample ZIP) and press **Check**. Use **Refresh** to fetch updated conditions immediately; the overlay also refreshes live weather automatically every 12 minutes and celestial positions every minute.
- **Custom Mode**: Toggle **Custom** in the header to simulate conditions locally with zero network requests. Pick a seasonal preset, click **Copy from Live** to seed sliders from your current live location, or save/update/delete your own named presets.
- **Units (`°F` / `°C`)**: Switches temperature, wind speed, and precipitation units across both the dashboard and custom slider readouts.
- **Overlay Toggle & Screens Menu (`Overlay on` / `Overlay off` · screens menu)**: Opens or closes the transparent desktop overlay independently of the dashboard, and lets you choose which display(s) show the overlay (**All Screens**, **Primary Only**, or any custom combination of connected monitors). You can also switch overlay screens from the system tray's right-click menu.
- **Closing vs. Quitting**: Clicking the window's close button hides the dashboard to the system tray. Click the tray icon to bring it back, or click **Quit** in the dashboard header to exit the app and close the overlay completely.

## Scripts

| Script | Description |
| --- | --- |
| `pnpm start` | Build TypeScript + CSS and launch Electron |
| `pnpm build` | Compile TypeScript (`build:ts`) and Tailwind CSS (`build:css`) |
| `pnpm watch:ts` | Run TypeScript compiler in watch mode |
| `pnpm watch:css` | Run Tailwind CSS CLI in watch mode |
| `pnpm typecheck` | Run `tsc --noEmit` without emitting files |
| `pnpm test` | Compile TypeScript and run all `node:test` unit suites (`dist/**/*.test.js`) |
| `pnpm build:icon` | Generate multi-size `build/icon.ico` from the procedural Snowglobe icon |
| `pnpm dist:win` | Build app + icon and package per-user Windows `.exe` (NSIS) and `.msi` installers into `release/` |
| `pnpm dist` | Alias for `pnpm dist:win` |

## Project Layout & System Documentation

Each part of Snowglobe has its own focused documentation:

| Subsystem | Guide | Key Files |
| --- | --- | --- |
| **Electron Shell, IPC & Dashboard** | [`src/README.md`](src/README.md) | `src/main.ts`, `src/preload.cts`, `src/renderer.ts`, `src/tray-icon.ts`, `src/types.ts` |
| **Weather, Astronomy & Custom Presets** | [`docs/weather-and-astronomy.md`](docs/weather-and-astronomy.md) | `src/weather.ts`, `src/astronomy.ts`, `src/custom.ts`, `src/format.ts`, `src/sky-visual.ts` |
| **Overlay Runtime & Simulation** | [`docs/overlay-simulation.md`](docs/overlay-simulation.md) | `src/overlay.ts`, `src/overlay-logic.ts`, `src/overlay-visual-types.ts` |
| **Overlay Canvas Visuals** | [`src/overlay-visuals/README.md`](src/overlay-visuals/README.md) | `src/overlay-visuals/celestial.ts`, `clouds-fog.ts`, `precipitation-temp.ts` |

## AI Disclosure

This is an AI assisted project, but toes the line of vibe coding. Except for a few manual tweaks, all the code was generated with AI. Most of the logic and infrastructure was Gemini Neon, the overlay graphics were GPT6.3 Astra, and the gui styling was Opus 5.5 with Anthropic's frontend design skill. The idea was purely me, and started because I've been working in a dark office with no windows for five months, and I wanted a little 3d rendered scene in the bottom right of my screen to show current outdoor conditions. That was too ambitious for a side project right now, so I scaled it back to a screen overlay.
