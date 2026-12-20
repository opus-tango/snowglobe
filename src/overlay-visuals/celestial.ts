import type {
  CelestialBodyVisual,
  CelestialFrameState,
  ViewportSize,
} from "../overlay-visual-types.js";

// Angle offset (radians), length relative to the short side, half-width/length, intensity.
const shafts = [
  [-0.31, 0.39, 0.068, 0.55],
  [-0.19, 0.57, 0.045, 0.82],
  [-0.08, 0.48, 0.08, 0.68],
  [0.025, 0.68, 0.055, 1],
  [0.16, 0.54, 0.085, 0.76],
  [0.29, 0.42, 0.04, 0.58],
] as const;

/**
 * Draws the fan of light shafts radiating from a celestial body's edge origin.
 * Feathers shaft edges by stacking 5 nested wedges at low alpha instead of using canvas blur.
 */
function drawRays(
  ctx: CanvasRenderingContext2D,
  body: CelestialBodyVisual,
  size: number,
  color: string,
  intensity: number,
): void {
  // Reuse one longitudinal fade in each shaft's local coordinate system.
  const fade = ctx.createLinearGradient(0, 0, 1, 0);
  fade.addColorStop(0, `rgba(${color}, 1)`);
  fade.addColorStop(0.32, `rgba(${color}, 0.65)`);
  fade.addColorStop(0.72, `rgba(${color}, 0.14)`);
  fade.addColorStop(1, `rgba(${color}, 0)`);
  ctx.fillStyle = fade;

  const opacity = ctx.globalAlpha * intensity * body.rayVisibility;
  for (const [angle, reach, spread, weight] of shafts) {
    ctx.save();
    ctx.rotate(body.rayAngleRad + angle);
    const length = size * reach;
    ctx.scale(length, length * spread);

    // Nest low-opacity wedges to feather both sides without a blur pass.
    for (let layer = 1; layer <= 5; layer++) {
      // Weight the sunlit core more heavily so faint shafts survive alpha rounding.
      const fraction = body.kind === "sun" ? (6 - layer) / 15 : 0.2;
      ctx.globalAlpha = opacity * weight * fraction;
      const width = layer / 5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(1, -width);
      ctx.lineTo(1, width);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Draws one celestial body's elongated edge glow and optional light shafts.
 * Warms solar hues near the horizon (0°..18°) and attenuates lunar brightness by phase and daylight.
 */
function drawBody(ctx: CanvasRenderingContext2D, body: CelestialBodyVisual, size: number): void {
  if (!body.visible || (body.glowStrength <= 0.002 && body.rayVisibility <= 0.002)) return;

  const sun = body.kind === "sun";
  const elevation = Math.min(1, Math.max(0, body.altitudeDeg / 18));
  const core = sun ? `255, ${199 + 48 * elevation}, ${149 + 73 * elevation}` : "222, 236, 255";
  const halo = sun ? `255, ${142 + 65 * elevation}, ${79 + 34 * elevation}` : "137, 160, 240";
  const brightness = sun ? 1 : (0.48 + 0.52 * body.illumination) * (body.isDay ? 0.5 : 1);

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.translate(body.x, body.y);

  if (body.glowStrength > 0) {
    // Broaden the halo along the edge under cloud cover without dimming its core.
    const depth = size * (sun ? 0.33 : 0.27);
    const span = depth * (1.35 + 0.22 * body.cloudDiffusion);
    ctx.save();
    if (body.edge === "top") ctx.scale(span, depth);
    else ctx.scale(depth, span);
    ctx.globalAlpha *= body.glowStrength * brightness * (sun ? 0.3 : 0.2);

    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, `rgba(${core}, 1)`);
    glow.addColorStop(0.12, `rgba(${core}, 0.88)`);
    glow.addColorStop(0.32, `rgba(${halo}, 0.54)`);
    glow.addColorStop(0.56, `rgba(${halo}, 0.22)`);
    glow.addColorStop(0.8, `rgba(${halo}, 0.045)`);
    glow.addColorStop(1, `rgba(${halo}, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  if (body.rayVisibility > 0) {
    drawRays(ctx, body, size, core, brightness * (sun ? 0.13 : 0.042));
  }
  ctx.restore();
}

/** Renders Sun and Moon positional edge glows and inward light rays onto `ctx`. */
export function drawCelestialOverlay(
  ctx: CanvasRenderingContext2D,
  viewport: ViewportSize,
  state: CelestialFrameState,
): void {
  const size = Math.min(viewport.width, viewport.height);
  if (size <= 0) return;
  drawBody(ctx, state.sun, size);
  drawBody(ctx, state.moon, size);
}
