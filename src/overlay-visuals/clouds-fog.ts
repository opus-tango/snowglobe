import type {
  CloudFrameState,
  FogFrameState,
  ViewportSize,
} from "../overlay-visual-types.js";

/** Builds a unit-radius feathered radial gradient (`r = 1`) reused across puffs via transforms. */
function feather(
  ctx: CanvasRenderingContext2D,
  color: string,
  rim = color,
  contrast = 0,
): CanvasGradient {
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, `rgba(${color}, 1)`);
  gradient.addColorStop(0.24, `rgba(${color}, ${0.78 + contrast * 0.16})`);
  gradient.addColorStop(0.55, `rgba(${rim}, ${0.32 + contrast * 0.34})`);
  gradient.addColorStop(0.82, `rgba(${rim}, ${0.05 + contrast * 0.07})`);
  gradient.addColorStop(1, `rgba(${rim}, 0)`);
  return gradient;
}

/**
 * Draws a feathered elliptical lobe in the current coordinate space, optionally sheared by
 * `slope` and vertically squashed/faded against `bandBottom` so clouds stay within the top
 * band without a `destination-in` mask (which would erase earlier overlay layers).
 */
function puff(
  ctx: CanvasRenderingContext2D,
  fill: CanvasGradient,
  opacity: number,
  x: number,
  y: number,
  rx: number,
  ry: number,
  bandBottom = Infinity,
  slope = 0,
): void {
  const top = y - ry;
  const radius = (Math.min(y + ry, bandBottom) - top) / 2;
  if (radius <= 0) return;

  ctx.save();
  ctx.transform(rx, slope * rx, 0, radius, x, top + radius);
  ctx.globalAlpha *= opacity * (radius / ry);
  ctx.fillStyle = fill;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

/**
 * Renders the top-edge cloud band across three parallax layers: an overcast base haze
 * above 50% cover plus deterministic multi-lobe cloud crowns warmed by `state.warmTint`.
 */
export function drawCloudsOverlay(
  ctx: CanvasRenderingContext2D,
  viewport: ViewportSize,
  state: CloudFrameState,
): void {
  const { density, shapes, isDay } = state;
  if (density <= 0.002 || shapes.length === 0) return;
  const band = Math.min(viewport.height, state.bandHeightPx);
  if (band <= 0) return;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  const light = isDay ? "251, 253, 255" : "169, 186, 217";
  const silver = isDay ? "183, 205, 231" : "92, 108, 153";
  const rim = isDay
    ? `255, ${249 - 44 * state.warmTint}, ${244 - 87 * state.warmTint}`
    : "127, 144, 186";

  if (density > 0.5) {
    // Fill gaps between the drifting layers as scattered clouds become overcast.
    const haze = ctx.createLinearGradient(0, 0, 0, band);
    const strength = (2 * density - 1) ** 2 * (isDay ? 0.22 : 0.15);
    haze.addColorStop(0, `rgba(${light}, ${strength})`);
    haze.addColorStop(0.45, `rgba(${silver}, ${strength * 0.75})`);
    haze.addColorStop(1, `rgba(${silver}, 0)`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, viewport.width, band);
  }

  const underside = feather(ctx, silver);
  const fullness = 0.86 + 0.34 * density;
  for (let layer = 0; layer < 3; layer++) {
    const highlight = feather(ctx, light, rim, layer / 2);
    const opacity = density * (isDay ? 1 : 0.68) * (0.15 + 0.06 * layer);
    for (const shape of shapes) {
      if (shape.layer !== layer) continue;
      const width = shape.width * (0.9 + 0.3 * density);
      const height = shape.height * fullness;
      if (height <= 0 || width <= 0 || shape.x + width / 2 < 0 || shape.x - width / 2 > viewport.width) continue;

      const y = band * (shape.bandY - (2 - layer) * 0.045);
      const bottom = (band - y) / height;
      ctx.save();
      ctx.translate(shape.x, y);
      ctx.scale(width, height);
      ctx.globalAlpha *= opacity * shape.alpha;
      puff(ctx, underside, 0.32 + 0.11 * layer, 0, 0.15, 0.5, 0.35, bottom);

      // Stable, uneven crowns: taller toward the middle, with tapered ends.
      const phase = shape.seed * Math.PI * 2;
      for (let i = -3; i <= 3; i++) {
        const wave = Math.sin(phase + i * 2.4);
        const crown = 1 - Math.abs(i) / 3;
        const x = i * 0.115 + 0.018 * wave;
        const lift = 0.16 * crown + 0.055 * Math.cos(phase * 3 + i * 1.7);
        const rx = 0.13 + 0.055 * crown + 0.02 * wave;
        const ry = 0.21 + 0.17 * crown + 0.04 * Math.sin(phase * 2 + i * 3.7);
        puff(ctx, highlight, 0.78 + 0.16 * wave, x, 0.08 - lift, rx, ry, bottom);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Renders three parallax layers of sinuous fog wisps across `viewport`, aligning each wisp
 * with wind direction via overlapping ellipses tangent to a seeded wave.
 */
export function drawFogOverlay(
  ctx: CanvasRenderingContext2D,
  viewport: ViewportSize,
  state: FogFrameState,
): void {
  const { density, wisps, isDay, windDirectionSign } = state;
  if (density <= 0.002 || wisps.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  const mist = feather(ctx, isDay ? "226, 236, 246" : "165, 182, 208");
  for (let layer = 0; layer < 3; layer++) {
    for (const wisp of wisps) {
      if (wisp.layer !== layer) continue;
      const { x, y, width, height } = wisp;
      if (width <= 0 || height <= 0 || x + width / 2 < 0 || x - width / 2 > viewport.width ||
          y + height < 0 || y - height > viewport.height) continue;

      const phase = wisp.seed * Math.PI * 2;
      const direction = windDirectionSign || (wisp.seed < 0.5 ? -1 : 1);
      const rise = 0.12 * Math.sin(phase) - 0.08 * Math.abs(windDirectionSign);
      ctx.save();
      ctx.transform(direction * width, rise * height, 0, height, x, y);
      ctx.globalAlpha *= density * wisp.alpha * (0.55 + 0.225 * layer);
      puff(ctx, mist, 0.085, 0, 0, 0.5, 0.5);

      // Follow a shallow wave with overlapping ellipses tangent to its curve.
      // Narrow the leading tip and leave the trailing end more diffuse.
      const bend = 0.09 + 0.045 * Math.cos(phase * 3);
      for (let i = -2; i <= 2; i++) {
        const t = i * 0.14;
        const angle = phase + 6 * t;
        const offset = bend * Math.sin(angle);
        const slope = 6 * bend * Math.cos(angle);
        puff(ctx, mist, 0.09, t, offset, 0.22, 0.18 - 0.03 * i, Infinity, slope);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
