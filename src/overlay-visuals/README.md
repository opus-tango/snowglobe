# Overlay Canvas Visual Renderers (`src/overlay-visuals/`)

This directory contains the stateless Canvas 2D drawing modules that render each frame of Snowglobe's transparent desktop overlay.

All modules consume immutable frame snapshots defined in [`../overlay-visual-types.ts`](../overlay-visual-types.ts) and produced by `buildOverlayRenderFrames` in [`../overlay-logic.ts`](../overlay-logic.ts). None of these modules manage timers, simulation state, or IPC.

## Layer Draw Order

`renderFrame()` in [`../overlay.ts`](../overlay.ts) clears the canvas to full transparency (`clearRect`) and paints the five layers back-to-front using `source-over` compositing:

1. **Celestial** (`celestial.ts` → `drawCelestialOverlay`) — Sun and Moon positional edge glows and inward light shafts.
2. **Fog** (`clouds-fog.ts` → `drawFogOverlay`) — Full-viewport drifting mist wisps.
3. **Precipitation** (`precipitation-temp.ts` → `drawPrecipitationOverlay`) — Rain streaks or snowflakes.
4. **Clouds** (`clouds-fog.ts` → `drawCloudsOverlay`) — Top-edge drifting cloud band (drawn over celestial rays and precipitation so rain/snow emerges naturally from the upper band).
5. **Temperature & Humidity** (`precipitation-temp.ts` → `drawTemperatureOverlay`) — Bottom-edge thermal glow plus optional dew drops or frost crystals.

Because earlier layers must remain intact on the transparent canvas, renderers avoid destructive composite modes such as `destination-in`.

## Modules

### `celestial.ts`

Renders Sun and Moon atmospheric lighting along the `left`, `top`, or `right` viewport edge.

- **Edge halo**: Draws a unit radial gradient stretched along the viewport edge (`span` widens slightly as `cloudDiffusion` rises so cloud cover softens the halo without dimming its core).
- **Color & brightness**: Solar hues warm toward amber near the horizon (`altitudeDeg` `0°..18°`) and shift to pale gold higher up. Lunar brightness scales with `illumination` and halves during `isDay`.
- **Light shafts (`drawRays`)**: Draws 6 fixed angled shafts scaled relative to `min(width, height)`. Each shaft stacks 5 nested low-opacity wedges instead of using `ctx.filter = "blur(...)"` to keep per-frame rendering fast and avoid filter edge artifacts. Solar layers weight the inner core more heavily (`(6 - layer) / 15`) so faint shafts survive 8-bit alpha rounding.

### `clouds-fog.ts`

Renders both top-edge clouds and full-viewport fog using shared reusable unit radial gradients (`feather`, `r = 1`) placed via affine transforms (`ctx.transform`).

- **Non-destructive band clamping (`puff`)**: Cloud lobes are constrained to `state.bandHeightPx` by squashing each lobe's lower radius and scaling its alpha against `bandBottom` rather than masking with `destination-in`, preserving celestial glow and precipitation underneath.
- **Clouds (`drawCloudsOverlay`)**:
  - Above `50%` cloud density, paints a soft top-to-bottom linear haze to close gaps between scattered clusters as conditions approach overcast.
  - Iterates parallax layers `0 → 2` (far/slow to near/fast), drawing an underside shadow puff plus 7 deterministic crown lobes per `CloudShapeItem` (taller toward center, tapered at the ends). Low sun angles warm the daytime rim color via `state.warmTint`.
- **Fog (`drawFogOverlay`)**:
  - Draws 3 parallax layers of sinuous wisps oriented along `windDirectionSign` (or seeded direction when calm).
  - Each wisp combines a diffuse base ellipse with 5 sheared ellipses (`slope`) aligned tangent to a seeded sine wave, narrowing toward the leading edge.

### `precipitation-temp.ts`

Renders falling precipitation and bottom-edge temperature/humidity accents.

- **Rain (`drawRain`)**: Aligns each droplet along its velocity vector `(vx, vy)` using a single affine transform (`ctx.transform`), scaling streak length with speed while keeping half-width dependent only on particle `depth`.
- **Snow (`drawSnow`)**: Draws a soft radial halo per flake and adds a rotated 6-arm crystal stroke (`drawCrystal`) only to foreground flakes (`depth >= 0.85`).
- **Temperature & Humidity (`drawTemperatureOverlay`)**:
  - Paints a shallow radial ellipse anchored at `(width / 2, height)` extending `4%..11%` of viewport height (`hot` orange or `cold` icy blue) so the glow feathers naturally both upward and toward the bottom corners.
  - When `humidityAccent > 0.01`, reveals deterministic `BottomAccentItem`s whose `seed < humidityAccent` with a smoothstep fade-in: stylized backlit dew drops (`drawDew`) when `hot`, or glowing branched frost crystals (`drawFrost`) when `cold`.
