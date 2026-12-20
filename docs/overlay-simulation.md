# Desktop Overlay Runtime & Simulation

The ambient desktop overlay is split into three layers:

1. **Runtime host (`src/overlay.ts`)** — Owns the full-screen `<canvas>`, DPR scaling, IPC + `localStorage` hydration, refresh timers, and the `requestAnimationFrame` loop.
2. **Pure simulation (`src/overlay-logic.ts`)** — Derives normalized visual targets from `WeatherData`, eases values smoothly over time, steps drifting layers and particles, and decides when the animation loop can safely stop.
3. **Canvas renderers (`src/overlay-visuals/`)** — Stateless draw functions documented in [`src/overlay-visuals/README.md`](../src/overlay-visuals/README.md).

Keeping all simulation state and math pure in `overlay-logic.ts` allows comprehensive headless testing in `src/overlay-logic.test.ts`.

## Coordinate Model (Ostensibly South-Facing View)

The overlay treats the user's display as a window facing **South (`180°`)**:

- **Celestial edge projection (`mapCelestialToEdge`)**:
  - `Δ = wrapAngle180(azimuth - 180)` maps East (`90°`) to `-90°`, South (`180°`) to `0°`, and West (`270°`) to `+90°`.
  - `Δ ∈ [-60°, +60°]` sits along the **top edge** (`x` linearly across viewport width).
  - `Δ < -60°` sits along the **left edge** (`y` down to `72%` of viewport height).
  - `Δ > +60°` sits along the **right edge** (`y` down to `72%` of viewport height).
  - Bodies at or below `0°` altitude are hidden. Above the horizon, altitude controls the inward ray tilt (shallow near `0°`, steep downward near `90°`) and a `0°..8°` horizon fade-in.
- **Wind projection (`computeWindHorizontalVelocity`)**:
  - Meteorological wind direction is the bearing the wind blows **from**. Facing South, wind from East (`90°`) blows left-to-right (`+x`), and wind from West (`270°`) blows right-to-left (`-x`).
  - Speed is capped at `70 mph` and scaled by `0.38 + 0.62 * |sin(dir)|`, keeping a `38%` horizontal floor so pure North/South winds still convey wind speed visually.

## Condition Derivation (`deriveOverlayTarget`)

| Signal | Source | Behavior |
| --- | --- | --- |
| **Cloud density** | `cloudCoverPercent / 100` | Clamped to `[0, 1]` |
| **Fog density** | `computeFogDensity` | `max` of WMO fog (`45` → `0.72`, `48` → `0.92`) and Open-Meteo `visibilityMeters` (`≤ 250m` → `1.0`, `< 1200m` → `0.45..1.0`, `< 4000m` → `0..0.45`) |
| **Precipitation** | `computePrecipitationTarget` | Classifies WMO rain/snow codes (or measured `precipitationInches > 0.005`, splitting at `≤ 33°F` for snow). Modest particle caps: rain `16..76`, snow `14..67` |
| **Temperature glow** | `computeTemperatureTarget` | Strictly **off** for `38°F..68°F` inclusive. Scales `hot` intensity from `68°F → 105°F` and `cold` intensity from `38°F → 0°F` |
| **Humidity accents** | `computeTemperatureTarget` | Active only outside the neutral temp zone; ramps `0 → 1` across `60%..95%` humidity (water drops when hot, frost crystals when cold) |

### Intermittent Sun Breaks

Under partial cloud cover (`0.3 < cloudDensity < 1`), solar rays periodically break through clouds instead of disappearing abruptly:

- `cloudDensity ≤ 0.3` (`STEADY_SUN_COVER`): steady rays (`rayVisibility = 1`), no animation required.
- `cloudDensity = 1.0`: rays off (`rayVisibility = 0`), positional edge glow remains softened and visible.
- `0.3 < cloudDensity < 1`: `sim.sunRayPhase` integrates continuously with period `10..40s` (slower as cover rises) so changing cloud cover never causes sudden phase jumps; each break becomes narrower, dimmer, and less frequent as cover approaches overcast.

## Exponential Easing & Zero-CPU Idle Halting

Weather changes (switching presets, moving sliders, periodic refreshes) ease smoothly via `easeTowards` (`1 - exp(-rate * dt)`), snapping cleanly to target within `EASE_EPSILON` (`0.0015`, or `0.15 px/s` for wind).

`shouldContinueAnimating(sim)` returns `true` **only** when at least one of the following holds:
1. Any eased value is still converging toward its target (`hasPendingEasing`).
2. Precipitation is active (`activePrecipKind !== "none"` and `precipIntensity > 0.005`).
3. Clouds or fog are visible and wind speed exceeds `0.15 px/s`.
4. The Sun is visible under intermittent partial cloud cover (`0.3 < cloudDensity < 1`).

When `shouldContinueAnimating` returns `false`, `tick()` in `src/overlay.ts` stops scheduling `requestAnimationFrame` completely—leaving the settled frame on canvas at **0% animation CPU** until a resize, IPC update, storage change, or timer triggers `scheduleRender()`.

## Runtime Lifecycle (`src/overlay.ts`)

- **Backing-store scaling**: Caps `devicePixelRatio` at `2` (`Math.min(dpr, 2)`) to bound full-screen fill rate on ultra-high-DPI monitors.
- **Deterministic geometry**: Clouds (3 parallax layers, spaced across `viewport.width + 2 * 260px` wrap span), fog wisps (3 parallax layers), and 42 bottom-edge accents use Mulberry32 (`createSeededRandom`) with fixed seeds so shapes stay stable across redraws and resizes. On resize, clouds and fog regenerate to match the new viewport while active precipitation particles rescale proportionally.
- **Precipitation transitions**: Switching directly between rain and snow clears the particle pool immediately; transitioning to `"none"` keeps `activePrecipKind` alive while `eased.precipIntensity` fades to `0`, then clears the pool.
- **Independent refresh timers**:
  - Live weather refreshes every **12 minutes** (`WEATHER_REFRESH_INTERVAL_MS`).
  - Live Sun/Moon positions refresh every **1 minute** (`CELESTIAL_REFRESH_INTERVAL_MS`).
  - Both timers run independently of `requestAnimationFrame` and work even when the dashboard window is hidden or not launched (`--overlay` mode).
- **Cross-window sync**: Listens to both IPC (`window.snowglobe.onOverlayWeather`) and `window`'s `storage` event for `snowglobe:mode`, `snowglobe:lastZip`, and `snowglobe:customConditions`.
