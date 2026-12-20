import type { CelestialData, SkyPoint } from "./types.js";

const VIEW_WIDTH = 480;
const VIEW_HEIGHT = 172;
const PAD_LEFT = 32;
const PAD_RIGHT = 24;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;
const PLOT_WIDTH = VIEW_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = VIEW_HEIGHT - PAD_TOP - PAD_BOTTOM;
const HORIZON_Y = PAD_TOP + PLOT_HEIGHT / 2;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function azimuthToX(azimuthDeg: number): number {
  const normalized = ((azimuthDeg % 360) + 360) % 360;
  return PAD_LEFT + (normalized / 360) * PLOT_WIDTH;
}

function altitudeToY(altitudeDeg: number): number {
  const clamped = clamp(altitudeDeg, -90, 90);
  return HORIZON_Y - (clamped / 90) * (PLOT_HEIGHT / 2);
}

function formatCoord(value: number): string {
  return value.toFixed(1);
}

/**
 * Converts a sequence of sky points into an SVG path string, breaking segments
 * whenever the azimuth wraps across North (0° / 360°) to avoid horizontal streaks.
 */
export function buildSkyPathData(points: readonly SkyPoint[]): string {
  if (points.length < 2) {
    return "";
  }

  const commands: string[] = [];
  let prevAzimuth: number | null = null;

  for (const point of points) {
    const az = ((point.azimuthDeg % 360) + 360) % 360;
    const x = formatCoord(azimuthToX(az));
    const y = formatCoord(altitudeToY(point.altitudeDeg));

    if (prevAzimuth === null || Math.abs(az - prevAzimuth) > 180) {
      commands.push(`M${x} ${y}`);
    } else {
      commands.push(`L${x} ${y}`);
    }
    prevAzimuth = az;
  }

  return commands.join(" ");
}

/**
 * Renders an SVG disc representing the Moon's illuminated phase (Northern Hemisphere view).
 * Uses two arcs between the north/south poles—a circular outer limb and an elliptical
 * terminator whose horizontal radius shrinks to a straight line at quarter phase.
 */
export function renderMoonPhaseSvg(
  fraction: number,
  waxing: boolean,
  size = 24,
): string {
  const f = clamp(fraction, 0, 1);
  const cx = 12;
  const cy = 12;
  const r = 9.5;
  const topY = cy - r;
  const bottomY = cy + r;

  let litElement = "";
  if (f >= 0.985) {
    litElement = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#e2e8f0" />`;
  } else if (f > 0.015) {
    const rx = Math.abs(1 - 2 * f) * r;
    const outerSweep = waxing ? 1 : 0;

    let terminatorSegment: string;
    if (rx < 0.05) {
      terminatorSegment = `L${cx} ${topY}`;
    } else {
      const terminatorSweep = waxing ? (f < 0.5 ? 0 : 1) : f < 0.5 ? 1 : 0;
      terminatorSegment = `A${rx.toFixed(2)} ${r} 0 0 ${terminatorSweep} ${cx} ${topY}`;
    }

    const d = `M${cx} ${topY} A${r} ${r} 0 0 ${outerSweep} ${cx} ${bottomY} ${terminatorSegment} Z`;
    litElement = `<path d="${d}" fill="#e2e8f0" />`;
  }

  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" class="shrink-0" aria-hidden="true">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#1e293b" stroke="rgba(165,180,252,0.45)" stroke-width="1.2" />
    ${litElement}
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(226,232,240,0.35)" stroke-width="1" />
  </svg>`;
}

/**
 * Renders an azimuth-vs-altitude horizon diagram showing the Sun and Moon positions
 * and (when available) their 24-hour trajectories across the sky.
 */
export function renderSkyDiagramSvg(astronomy: CelestialData): string {
  const { sun, moon } = astronomy;

  const sunX = azimuthToX(sun.azimuthDeg);
  const sunY = altitudeToY(sun.altitudeDeg);
  const moonX = azimuthToX(moon.azimuthDeg);
  const moonY = altitudeToY(moon.altitudeDeg);

  const sunPathD = buildSkyPathData(sun.path);
  const moonPathD = buildSkyPathData(moon.path);

  const skyFillTop = sun.isAboveHorizon ? "#bcdcf1" : "#3b4a7a";
  const skyFillBottom = sun.isAboveHorizon ? "#f1f7fb" : "#8e9bc7";

  const alt45Y = formatCoord(altitudeToY(45));
  const altNeg45Y = formatCoord(altitudeToY(-45));
  const plotRight = PAD_LEFT + PLOT_WIDTH;
  const plotBottom = PAD_TOP + PLOT_HEIGHT;

  const compassTicks: Array<{ label: string; deg: number }> = [
    { label: "N", deg: 0 },
    { label: "E", deg: 90 },
    { label: "S", deg: 180 },
    { label: "W", deg: 270 },
    { label: "N", deg: 360 },
  ];

  const compassGridLines = compassTicks
    .map(({ deg }) => {
      const x = formatCoord(PAD_LEFT + (deg / 360) * PLOT_WIDTH);
      const isEdge = deg === 0 || deg === 360;
      return `<line x1="${x}" y1="${PAD_TOP}" x2="${x}" y2="${plotBottom}" stroke="rgba(29,43,54,${isEdge ? "0.16" : "0.12"})" stroke-dasharray="${isEdge ? "" : "2 3"}" />`;
    })
    .join("");

  const compassLabels = compassTicks
    .map(({ label, deg }) => {
      const x = formatCoord(PAD_LEFT + (deg / 360) * PLOT_WIDTH);
      const isSouth = deg === 180;
      return `<text x="${x}" y="${VIEW_HEIGHT - 8}" text-anchor="middle" font-size="10.5" font-weight="${isSouth ? "700" : "500"}" fill="${isSouth ? "#1d2b36" : "#566773"}">${label}</text>`;
    })
    .join("");

  const sunPathEl = sunPathD
    ? `<path d="${sunPathD}" fill="none" stroke="#c4840f" stroke-opacity="0.7" stroke-width="1.5" stroke-dasharray="3 3" />`
    : "";

  const moonPathEl = moonPathD
    ? `<path d="${moonPathD}" fill="none" stroke="#5a6aa8" stroke-opacity="0.65" stroke-width="1.5" stroke-dasharray="2 3" />`
    : "";

  // Position labels cleanly without colliding with chart borders or each other
  const labelsClose = Math.hypot(sunX - moonX, sunY - moonY) < 34;
  const sunLabelDy = sunY < PAD_TOP + 20 ? 18 : -12;
  const moonLabelDy = labelsClose
    ? sunLabelDy > 0
      ? -12
      : 18
    : moonY < PAD_TOP + 20
      ? 18
      : -12;

  const sunLabelX = formatCoord(clamp(sunX, PAD_LEFT + 16, plotRight - 16));
  const moonLabelX = formatCoord(clamp(moonX, PAD_LEFT + 18, plotRight - 18));

  const sunOpacity = sun.isAboveHorizon ? "1" : "0.6";
  const moonOpacity = moon.isAboveHorizon ? "1" : "0.6";
  const skyLabelFill = sun.isAboveHorizon ? "#566773" : "#e3e6f4";

  const ariaLabel = `Sky position diagram. Sun at ${sun.altitudeDeg.toFixed(1)} degrees altitude, ${Math.round(sun.azimuthDeg)} degrees ${sun.azimuthCompass}. Moon at ${moon.altitudeDeg.toFixed(1)} degrees altitude, ${Math.round(moon.azimuthDeg)} degrees ${moon.azimuthCompass}.`;

  return `<svg viewBox="0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}" class="block h-auto w-full" role="img" aria-label="${ariaLabel}">
    <defs>
      <linearGradient id="snow-sky-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${skyFillTop}" />
        <stop offset="100%" stop-color="${skyFillBottom}" />
      </linearGradient>
      <clipPath id="snow-sky-clip">
        <rect x="${PAD_LEFT}" y="${PAD_TOP}" width="${PLOT_WIDTH}" height="${PLOT_HEIGHT}" rx="4" />
      </clipPath>
    </defs>

    <g clip-path="url(#snow-sky-clip)">
      <rect x="${PAD_LEFT}" y="${PAD_TOP}" width="${PLOT_WIDTH}" height="${PLOT_HEIGHT / 2}" fill="url(#snow-sky-grad)" />
      <rect x="${PAD_LEFT}" y="${HORIZON_Y}" width="${PLOT_WIDTH}" height="${PLOT_HEIGHT / 2}" fill="#e3eaef" />

      ${compassGridLines}

      <line x1="${PAD_LEFT}" y1="${alt45Y}" x2="${plotRight}" y2="${alt45Y}" stroke="rgba(29,43,54,0.12)" stroke-dasharray="2 4" />
      <line x1="${PAD_LEFT}" y1="${altNeg45Y}" x2="${plotRight}" y2="${altNeg45Y}" stroke="rgba(29,43,54,0.1)" stroke-dasharray="2 4" />

      <line x1="${PAD_LEFT}" y1="${HORIZON_Y}" x2="${plotRight}" y2="${HORIZON_Y}" stroke="#1d2b36" stroke-opacity="0.55" stroke-width="1" />

      ${moonPathEl}
      ${sunPathEl}
    </g>

    <rect x="${PAD_LEFT}" y="${PAD_TOP}" width="${PLOT_WIDTH}" height="${PLOT_HEIGHT}" rx="4" fill="none" stroke="#c9d4dc" />

    <text x="${PAD_LEFT - 6}" y="${PAD_TOP + 8}" text-anchor="end" font-size="9" fill="#566773">+90°</text>
    <text x="${PAD_LEFT - 6}" y="${HORIZON_Y + 3}" text-anchor="end" font-size="9" font-weight="600" fill="#1d2b36">0°</text>
    <text x="${PAD_LEFT - 6}" y="${plotBottom - 2}" text-anchor="end" font-size="9" fill="#566773">-90°</text>

    <text x="${plotRight - 6}" y="${HORIZON_Y - 5}" text-anchor="end" font-size="9.5" font-style="italic" fill="${skyLabelFill}">horizon</text>

    ${compassLabels}

    <g opacity="${moonOpacity}">
      <circle cx="${formatCoord(moonX)}" cy="${formatCoord(moonY)}" r="9" fill="#8e9bc7" fill-opacity="0.25" />
      <circle cx="${formatCoord(moonX)}" cy="${formatCoord(moonY)}" r="5" fill="#e3e6f4" stroke="#3b4a7a" stroke-width="1.4" />
      <text x="${moonLabelX}" y="${formatCoord(moonY + moonLabelDy)}" text-anchor="middle" font-size="10" font-weight="700" fill="#3b4a7a" stroke="#ffffff" stroke-width="3" stroke-opacity="0.7" paint-order="stroke">Moon</text>
    </g>

    <g opacity="${sunOpacity}">
      <circle cx="${formatCoord(sunX)}" cy="${formatCoord(sunY)}" r="11" fill="#e0a21b" fill-opacity="0.25" />
      <circle cx="${formatCoord(sunX)}" cy="${formatCoord(sunY)}" r="5.5" fill="#e0a21b" stroke="#8a5a00" stroke-width="1.4" />
      <text x="${sunLabelX}" y="${formatCoord(sunY + sunLabelDy)}" text-anchor="middle" font-size="10" font-weight="700" fill="#8a5a00" stroke="#ffffff" stroke-width="3" stroke-opacity="0.7" paint-order="stroke">Sun</text>
    </g>
  </svg>`;
}
