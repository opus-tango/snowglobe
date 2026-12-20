import type {
  PrecipitationFrameState,
  TemperatureFrameState,
  ViewportSize,
} from "../overlay-visual-types.js";

/** Draws velocity-aligned tapered rain streaks whose length scales with speed while width stays constant. */
function drawRain(ctx: CanvasRenderingContext2D, state: PrecipitationFrameState): void {
  // The local x-axis runs from the trailing end (-1) to the droplet (0).
  const streak = ctx.createLinearGradient(-1, 0, 0, 0);
  const tint = state.isDay ? "199, 225, 245" : "148, 183, 219";
  streak.addColorStop(0, `rgba(${tint}, 0)`);
  streak.addColorStop(0.8, `rgba(${tint}, 0.52)`);
  streak.addColorStop(1, state.isDay ? "rgba(244, 251, 255, 0.88)" : "rgba(201, 224, 249, 0.76)");
  ctx.fillStyle = streak;

  for (const p of state.particles) {
    const speed = Math.hypot(p.vx, p.vy);
    if (!speed || p.size <= 0) continue;

    // Use velocity for both slant and exposure, keeping width independent of speed.
    const length = p.size * (0.55 + speed / 1100);
    const halfWidth = 0.22 + 0.25 * p.depth;
    const dx = p.vx / speed;
    const dy = p.vy / speed;
    ctx.save();
    ctx.globalAlpha *= p.alpha;
    ctx.transform(dx * length, dy * length, -dy * halfWidth, dx * halfWidth, p.x, p.y);
    ctx.beginPath();
    ctx.moveTo(-1, 0);
    ctx.lineTo(-0.04, -1);
    ctx.quadraticCurveTo(0.04, 0, -0.04, 1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawCrystal(ctx: CanvasRenderingContext2D, radius: number, branched: boolean): void {
  ctx.beginPath();
  for (let arm = 0; arm < 6; arm++) {
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -radius);
    if (branched) {
      ctx.moveTo(-0.26 * radius, -0.8 * radius);
      ctx.lineTo(0, -0.51 * radius);
      ctx.lineTo(0.26 * radius, -0.8 * radius);
    }
    ctx.rotate(Math.PI / 3);
  }
  ctx.stroke();
}

/** Draws glowing snow flakes, adding a 6-arm crystal core only to foreground (`depth >= 0.85`) flakes. */
function drawSnow(ctx: CanvasRenderingContext2D, state: PrecipitationFrameState): void {
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.65);
  halo.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  halo.addColorStop(0.28, "rgba(234, 247, 255, 0.69)");
  halo.addColorStop(0.62, "rgba(205, 231, 255, 0.16)");
  halo.addColorStop(1, "rgba(205, 231, 255, 0)");
  ctx.fillStyle = halo;
  ctx.strokeStyle = "rgba(246, 252, 255, 0.86)";
  ctx.lineCap = "round";

  for (const p of state.particles) {
    if (p.size <= 0) continue;
    ctx.save();
    ctx.globalAlpha *= p.alpha;
    ctx.translate(p.x, p.y);
    ctx.scale(p.size, p.size);
    ctx.fillRect(-1.65, -1.65, 3.3, 3.3);
    if (p.depth >= 0.85) {
      ctx.rotate(p.phase);
      ctx.lineWidth = 0.65 / p.size;
      drawCrystal(ctx, 1, false);
    }
    ctx.restore();
  }
}

/** Renders active rain streaks or snowflakes onto `ctx` (no-op when `state.kind === "none"`). */
export function drawPrecipitationOverlay(
  ctx: CanvasRenderingContext2D,
  viewport: ViewportSize,
  state: PrecipitationFrameState,
): void {
  if (state.kind === "none" || state.intensity <= 0.002 || !state.particles.length) return;
  if (viewport.width <= 0 || viewport.height <= 0) return;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha *= state.intensity;
  if (state.kind === "rain") drawRain(ctx, state);
  else drawSnow(ctx, state);
  ctx.restore();
}

function drawDew(ctx: CanvasRenderingContext2D): void {
  const glass = ctx.createLinearGradient(0, -3, 0, 3);
  glass.addColorStop(0, "rgba(102, 52, 12, 0.38)");
  glass.addColorStop(0.45, "rgba(255, 205, 135, 0.06)");
  glass.addColorStop(1, "rgba(255, 229, 173, 0.56)");
  ctx.fillStyle = glass;
  ctx.strokeStyle = "rgba(127, 65, 20, 0.34)";
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.6, 3, 0, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 226, 169, 0.8)";
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.2, 2.55, 0, 0.22 * Math.PI, 0.76 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 252, 237, 0.95)";
  ctx.beginPath();
  ctx.arc(-1.35, -1.15, 0.8, 0, 2 * Math.PI);
  ctx.fill();
}

function drawFrost(ctx: CanvasRenderingContext2D): void {
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 9);
  glow.addColorStop(0, "rgba(200, 239, 255, 0.42)");
  glow.addColorStop(1, "rgba(155, 222, 255, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(-9, -9, 18, 18);
  ctx.strokeStyle = "rgba(228, 247, 255, 0.92)";
  ctx.lineWidth = 0.8;
  ctx.lineJoin = "round";
  drawCrystal(ctx, 6, true);
}

/**
 * Renders the bottom-edge temperature indicator: a shallow warm orange (`hot`) or icy blue
 * (`cold`) radial glow plus threshold-revealed dew drops or frost crystals as humidity rises.
 */
export function drawTemperatureOverlay(
  ctx: CanvasRenderingContext2D,
  viewport: ViewportSize,
  state: TemperatureFrameState,
): void {
  if (state.tone === "none" || state.intensity <= 0.002) return;
  const { width, height } = viewport;
  if (width <= 0 || height <= 0) return;

  const hot = state.tone === "hot";
  const reach = height * (0.04 + 0.07 * state.intensity);
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.save();
  // A wide, shallow ellipse feathers the glow both upward and toward the corners.
  ctx.translate(width / 2, height);
  ctx.scale(width, reach);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  const tint = hot ? "255, 176, 84" : "186, 230, 253";
  glow.addColorStop(0, hot ? "rgb(255, 138, 42)" : "rgb(125, 211, 252)");
  glow.addColorStop(0.42, `rgba(${tint}, 0.48)`);
  glow.addColorStop(0.78, `rgba(${tint}, 0.08)`);
  glow.addColorStop(1, `rgba(${tint}, 0)`);
  ctx.fillStyle = glow;
  ctx.globalAlpha *= 0.06 + 0.3 * state.intensity;
  ctx.fillRect(-0.5, -1, 1, 1);
  ctx.restore();

  if (state.humidityAccent > 0.01) {
    ctx.lineCap = "round";
    ctx.globalAlpha *= state.humidityAccent * state.intensity * 0.8;
    for (const accent of state.accents) {
      if (accent.seed >= state.humidityAccent) continue;
      const fade = Math.min(1, (state.humidityAccent - accent.seed) / 0.12);
      ctx.save();
      ctx.globalAlpha *= fade * fade * (3 - 2 * fade);
      ctx.translate(accent.xNorm * width, height - accent.bottomOffsetPx);
      ctx.scale(accent.scale, accent.scale);
      if (hot) {
        drawDew(ctx);
      } else {
        ctx.rotate(accent.rotationRad);
        drawFrost(ctx);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
