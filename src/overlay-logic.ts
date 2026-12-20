import type {
  BottomAccentItem,
  CelestialBodyVisual,
  CelestialFrameState,
  CloudFrameState,
  CloudShapeItem,
  FogFrameState,
  FogWispItem,
  PrecipParticle,
  PrecipitationFrameState,
  PrecipitationKind,
  ScreenEdge,
  TemperatureFrameState,
  TemperatureTone,
  ViewportSize,
} from "./overlay-visual-types.js";
import type { CurrentConditions, WeatherData } from "./types.js";

/** Live weather refresh cadence (12 minutes — within the 10–15 min window). */
export const WEATHER_REFRESH_INTERVAL_MS = 12 * 60 * 1000;
/** Celestial position refresh cadence (1 minute). */
export const CELESTIAL_REFRESH_INTERVAL_MS = 60 * 1000;

export const TEMP_NEUTRAL_LOW_F = 38;
export const TEMP_NEUTRAL_HIGH_F = 68;
export const TEMP_EXTREME_COLD_F = 0;
export const TEMP_EXTREME_HOT_F = 105;

export const HUMIDITY_ACCENT_MIN_PERCENT = 60;
export const HUMIDITY_ACCENT_FULL_PERCENT = 95;

const EASE_EPSILON = 0.0015;
const WIND_EASE_EPSILON = 0.15;

const CLOUD_LAYER_SPEED_FACTORS = [0.18, 0.34, 0.56] as const;
// Wrap all clouds on the same span to preserve spacing as they drift.
const CLOUD_MARGIN_PX = 260;
const STEADY_SUN_COVER = 0.3;
const FOG_LAYER_SPEED_FACTORS = [0.24, 0.46, 0.74] as const;

const RAIN_CODES = new Set([
  51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99,
]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

export interface OverlayTargetState {
  hasWeather: boolean;
  isDay: boolean;
  cloudDensity: number;
  fogDensity: number;
  windVxPxPerSec: number;
  windDirectionSign: number;
  precipKind: PrecipitationKind;
  precipIntensity: number;
  tempTone: TemperatureTone;
  tempIntensity: number;
  humidityAccent: number;
  sun: {
    azimuthDeg: number;
    altitudeDeg: number;
    isAboveHorizon: boolean;
  };
  moon: {
    azimuthDeg: number;
    altitudeDeg: number;
    isAboveHorizon: boolean;
    illuminationFraction: number;
  };
}

export interface OverlayEasedState {
  cloudDensity: number;
  fogDensity: number;
  windVxPxPerSec: number;
  precipIntensity: number;
  tempHotIntensity: number;
  tempColdIntensity: number;
  humidityAccent: number;
  sunGlowMultiplier: number;
  moonGlowMultiplier: number;
}

export interface OverlaySimulation {
  viewport: ViewportSize;
  target: OverlayTargetState;
  eased: OverlayEasedState;
  activePrecipKind: PrecipitationKind;
  clouds: CloudShapeItem[];
  fogWisps: FogWispItem[];
  particles: PrecipParticle[];
  bottomAccents: BottomAccentItem[];
  sunRayPhase: number;
  timeSec: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) {
    return x < edge0 ? 0 : 1;
  }
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Wraps an angle in degrees to (-180, 180]. */
export function wrapAngle180(degrees: number): number {
  let wrapped = ((degrees + 180) % 360 + 360) % 360 - 180;
  if (wrapped === -180) {
    wrapped = 180;
  }
  return Object.is(wrapped, -0) ? 0 : wrapped;
}

/** Deterministic PRNG (Mulberry32) so shapes & accents never flicker. */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Exponential smoothing towards target that snaps cleanly within epsilon
 * so the animation loop can settle and halt when idle.
 */
export function easeTowards(
  current: number,
  target: number,
  ratePerSec: number,
  dtSec: number,
  epsilon = EASE_EPSILON,
): number {
  if (Math.abs(target - current) <= epsilon) {
    return target;
  }
  const clampedDt = clamp(dtSec, 0, 0.25);
  const factor = 1 - Math.exp(-ratePerSec * clampedDt);
  const next = current + (target - current) * factor;
  return Math.abs(target - next) <= epsilon ? target : next;
}

/**
 * Maps meteorological wind (speed in mph, direction FROM in degrees where 0=N, 90=E, 180=S, 270=W)
 * into horizontal screen velocity in CSS px/sec for an ostensibly south-facing view.
 *
 * Facing South (180°):
 * - East (90°) is on the LEFT, so wind FROM East blows LEFT -> RIGHT (+x).
 * - West (270°) is on the RIGHT, so wind FROM West blows RIGHT -> LEFT (-x).
 * - Pure N/S winds retain a speed-indicative horizontal floor (~38%) so wind speed
 *   remains visually legible even when blowing roughly north/south.
 */
export function computeWindHorizontalVelocity(
  windSpeedMph: number,
  windDirectionDeg: number,
): { vxPxPerSec: number; directionSign: number } {
  if (!Number.isFinite(windSpeedMph) || windSpeedMph <= 0.05) {
    return { vxPxPerSec: 0, directionSign: 0 };
  }

  const normalizedDir = ((windDirectionDeg % 360) + 360) % 360;
  const rad = (normalizedDir * Math.PI) / 180;
  const eastWestComponent = Math.sin(rad); // +1 at 90° (E -> moves +x), -1 at 270° (W -> moves -x)
  const directionSign =
    Math.abs(eastWestComponent) < 1e-6 ? 1 : Math.sign(eastWestComponent);
  const directionalScale = 0.38 + 0.62 * Math.abs(eastWestComponent);
  const cappedSpeed = Math.min(windSpeedMph, 70);
  const vxPxPerSec = directionSign * cappedSpeed * 5.2 * directionalScale;

  return {
    vxPxPerSec: Object.is(vxPxPerSec, -0) ? 0 : vxPxPerSec,
    directionSign,
  };
}

/**
 * Derives fog density [0, 1] from WMO fog weather codes (45, 48) and,
 * when available from Open-Meteo, atmospheric visibility in meters.
 */
export function computeFogDensity(
  weatherCode: number,
  visibilityMeters: number | null | undefined,
): number {
  let wmoFog = 0;
  if (weatherCode === 48) {
    wmoFog = 0.92;
  } else if (weatherCode === 45) {
    wmoFog = 0.72;
  }

  let visibilityFog = 0;
  if (
    typeof visibilityMeters === "number" &&
    Number.isFinite(visibilityMeters) &&
    visibilityMeters >= 0
  ) {
    if (visibilityMeters <= 250) {
      visibilityFog = 1;
    } else if (visibilityMeters < 1200) {
      // Dense to moderate meteorological fog (< 1.2 km)
      visibilityFog = 0.45 + 0.55 * ((1200 - visibilityMeters) / 950);
    } else if (visibilityMeters < 4000) {
      // Light mist / hazy fog (1.2 km .. 4 km)
      visibilityFog = 0.45 * ((4000 - visibilityMeters) / 2800);
    }
  }

  return clamp(Math.max(wmoFog, visibilityFog), 0, 1);
}

/**
 * Derives bottom-edge temperature indicator state.
 * Neutral zone: 38°F..68°F (inclusive) => strictly no indication.
 * Above 68°F => orange warm glow + optional water drops when humidity is high.
 * Below 38°F => light blue cold glow + optional frost crystals when humidity is high.
 */
export function computeTemperatureTarget(
  temperatureF: number,
  humidityPercent: number,
): {
  tone: TemperatureTone;
  intensity: number;
  humidityAccent: number;
} {
  if (!Number.isFinite(temperatureF)) {
    return { tone: "none", intensity: 0, humidityAccent: 0 };
  }

  if (
    temperatureF >= TEMP_NEUTRAL_LOW_F &&
    temperatureF <= TEMP_NEUTRAL_HIGH_F
  ) {
    return { tone: "none", intensity: 0, humidityAccent: 0 };
  }

  const safeHumidity = Number.isFinite(humidityPercent)
    ? clamp(humidityPercent, 0, 100)
    : 0;
  const humidityAccent = clamp(
    (safeHumidity - HUMIDITY_ACCENT_MIN_PERCENT) /
      (HUMIDITY_ACCENT_FULL_PERCENT - HUMIDITY_ACCENT_MIN_PERCENT),
    0,
    1,
  );

  if (temperatureF > TEMP_NEUTRAL_HIGH_F) {
    const severity = clamp(
      (temperatureF - TEMP_NEUTRAL_HIGH_F) /
        (TEMP_EXTREME_HOT_F - TEMP_NEUTRAL_HIGH_F),
      0,
      1,
    );
    return { tone: "hot", intensity: severity, humidityAccent };
  }

  const severity = clamp(
    (TEMP_NEUTRAL_LOW_F - temperatureF) /
      (TEMP_NEUTRAL_LOW_F - TEMP_EXTREME_COLD_F),
    0,
    1,
  );
  return { tone: "cold", intensity: severity, humidityAccent };
}

/** Classifies precipitation type and modest intensity [0, 1] from current conditions. */
export function computePrecipitationTarget(
  current: Pick<
    CurrentConditions,
    "weatherCode" | "precipitationInches" | "temperatureF"
  >,
): { kind: PrecipitationKind; intensity: number } {
  const { weatherCode, precipitationInches, temperatureF } = current;
  const precipAmount = Number.isFinite(precipitationInches)
    ? Math.max(0, precipitationInches)
    : 0;

  let kind: PrecipitationKind = "none";
  let baseIntensity = 0;

  if (SNOW_CODES.has(weatherCode)) {
    kind = "snow";
    switch (weatherCode) {
      case 71:
      case 77:
      case 85:
        baseIntensity = 0.35;
        break;
      case 73:
        baseIntensity = 0.62;
        break;
      case 75:
      case 86:
        baseIntensity = 0.92;
        break;
      default:
        baseIntensity = 0.45;
    }
  } else if (RAIN_CODES.has(weatherCode)) {
    kind = "rain";
    switch (weatherCode) {
      case 51:
      case 56:
        baseIntensity = 0.26;
        break;
      case 53:
      case 55:
      case 57:
        baseIntensity = 0.4;
        break;
      case 61:
      case 66:
      case 80:
        baseIntensity = 0.45;
        break;
      case 63:
      case 81:
        baseIntensity = 0.68;
        break;
      case 65:
      case 67:
      case 82:
      case 95:
      case 96:
      case 99:
        baseIntensity = 0.92;
        break;
      default:
        baseIntensity = 0.45;
    }
  } else if (precipAmount > 0.005) {
    kind = temperatureF <= 33 ? "snow" : "rain";
    baseIntensity = clamp(0.22 + precipAmount * 1.4, 0.22, 0.95);
  }

  if (kind === "none") {
    return { kind: "none", intensity: 0 };
  }

  // Blend in measured precipitation depth if available
  const precipBoost =
    precipAmount > 0 ? clamp(0.2 + precipAmount * 1.15, 0.2, 1) : baseIntensity;
  const intensity = clamp(Math.max(baseIntensity, precipBoost), 0.18, 1);

  return { kind, intensity };
}

function sunRayStrength(cover: number): number {
  return clamp((1 - cover) / (1 - STEADY_SUN_COVER), 0, 1);
}

/**
 * Computes sun-ray visibility in `[0, 1]` for a given cloud `cover` and cycle `phase` `[0, 1)`.
 * Stays steady at `1` through `STEADY_SUN_COVER` (30%) and `0` at 100%; in between, produces
 * a feathered break whose duration and peak brightness shrink as cloud cover increases.
 */
function sunRayVisibility(cover: number, phase: number): number {
  const strength = sunRayStrength(cover);
  if (strength === 0 || strength === 1) return strength;

  // Narrow each break in the clouds and feather both ends of it.
  const distance = 2 * Math.abs(phase - 0.5);
  const fade = Math.min(0.18, strength);
  return Math.sqrt(strength) * smoothstep(0, fade, strength * (1 + fade) - distance);
}

/**
 * Maps a celestial body's compass azimuth & elevation onto the screen edge
 * for an ostensibly south-facing view (East = left, South = top center, West = right).
 *
 * - Below horizon => hidden.
 * - Elevation controls ray angle (low altitude => shallow rays; high altitude => steep downward rays).
 * - Cloud cover hides rays while keeping the positional edge glow visible.
 */
export function mapCelestialToEdge(
  kind: "sun" | "moon",
  body: {
    azimuthDeg: number;
    altitudeDeg: number;
    isAboveHorizon: boolean;
    illuminationFraction?: number;
  },
  viewport: ViewportSize,
  cloudDensity: number,
  isDay: boolean,
  glowMultiplier = 1,
  sunRayPhase = 0.5,
): CelestialBodyVisual {
  const azimuthDeg = ((body.azimuthDeg % 360) + 360) % 360;
  const altitudeDeg = body.altitudeDeg;
  const visible =
    body.isAboveHorizon &&
    Number.isFinite(altitudeDeg) &&
    altitudeDeg > 0 &&
    glowMultiplier > 0.002;

  const deltaDeg = wrapAngle180(azimuthDeg - 180); // -90 = E, 0 = S, +90 = W
  let edge: ScreenEdge;
  let x: number;
  let y: number;

  if (deltaDeg >= -60 && deltaDeg <= 60) {
    edge = "top";
    const t = (deltaDeg + 60) / 120;
    x = t * viewport.width;
    y = 0;
  } else if (deltaDeg < -60) {
    edge = "left";
    const t = clamp((-60 - deltaDeg) / 120, 0, 1);
    x = 0;
    y = t * viewport.height * 0.72;
  } else {
    edge = "right";
    const t = clamp((deltaDeg - 60) / 120, 0, 1);
    x = viewport.width;
    y = t * viewport.height * 0.72;
  }

  // Elevation sets the downward tilt of the rays; azimuth sets horizontal inward direction.
  const clampedElevRad = (clamp(altitudeDeg, 2, 88) * Math.PI) / 180;
  const deltaRad = (deltaDeg * Math.PI) / 180;
  let horiz = -Math.sin(deltaRad);
  if (Math.abs(horiz) < 0.08 && edge !== "top") {
    horiz = edge === "left" ? 0.15 : -0.15;
  }
  const dx = horiz * Math.cos(clampedElevRad);
  const dy = Math.sin(clampedElevRad);
  const rayAngleRad = Math.atan2(dy, dx);

  if (!visible) {
    return {
      kind,
      visible: false,
      x,
      y,
      edge,
      azimuthDeg,
      altitudeDeg,
      rayAngleRad,
      glowStrength: 0,
      cloudDiffusion: 0,
      rayVisibility: 0,
      illumination: kind === "sun" ? 1 : clamp(body.illuminationFraction ?? 0.5, 0, 1),
      isDay,
    };
  }

  const horizonFade = 0.25 + 0.75 * smoothstep(0, 8, altitudeDeg);
  const cover = clamp(cloudDensity, 0, 1);
  // Soften the positional glow a little more as the sky closes over.
  const cloudGlowAttenuation = 1 - 0.32 * cover - 0.1 * smoothstep(0.65, 1, cover);
  const glowStrength = clamp(
    horizonFade * cloudGlowAttenuation * glowMultiplier,
    0,
    1,
  );
  // Keep halo width and moon rays independent of the passing sun breaks.
  const directLight = clamp(horizonFade * glowMultiplier, 0, 1);
  const steadyLight = directLight * (1 - smoothstep(0.08, 0.82, cover));
  const rayVisibility = kind === "sun"
    ? directLight * sunRayVisibility(cover, sunRayPhase)
    : steadyLight;

  return {
    kind,
    visible: true,
    x,
    y,
    edge,
    azimuthDeg,
    altitudeDeg,
    rayAngleRad,
    glowStrength,
    cloudDiffusion: 1 - steadyLight,
    rayVisibility,
    illumination: kind === "sun" ? 1 : clamp(body.illuminationFraction ?? 0.5, 0, 1),
    isDay,
  };
}

export function createEmptyTargetState(): OverlayTargetState {
  return {
    hasWeather: false,
    isDay: true,
    cloudDensity: 0,
    fogDensity: 0,
    windVxPxPerSec: 0,
    windDirectionSign: 0,
    precipKind: "none",
    precipIntensity: 0,
    tempTone: "none",
    tempIntensity: 0,
    humidityAccent: 0,
    sun: { azimuthDeg: 180, altitudeDeg: -10, isAboveHorizon: false },
    moon: {
      azimuthDeg: 180,
      altitudeDeg: -10,
      isAboveHorizon: false,
      illuminationFraction: 0.5,
    },
  };
}

/** Translates `WeatherData` (or `null`) into the normalized `OverlayTargetState` the simulation eases toward. */
export function deriveOverlayTarget(weather: WeatherData | null): OverlayTargetState {
  if (!weather) {
    return createEmptyTargetState();
  }

  const { current, astronomy } = weather;
  const cloudDensity = clamp((current.cloudCoverPercent || 0) / 100, 0, 1);
  const fogDensity = computeFogDensity(
    current.weatherCode,
    current.visibilityMeters,
  );
  const wind = computeWindHorizontalVelocity(
    current.windSpeedMph,
    current.windDirectionDeg,
  );
  const precip = computePrecipitationTarget(current);
  const temp = computeTemperatureTarget(
    current.temperatureF,
    current.humidityPercent,
  );

  return {
    hasWeather: true,
    isDay: current.isDay,
    cloudDensity,
    fogDensity,
    windVxPxPerSec: wind.vxPxPerSec,
    windDirectionSign: wind.directionSign,
    precipKind: precip.kind,
    precipIntensity: precip.intensity,
    tempTone: temp.tone,
    tempIntensity: temp.intensity,
    humidityAccent: temp.humidityAccent,
    sun: {
      azimuthDeg: astronomy.sun.azimuthDeg,
      altitudeDeg: astronomy.sun.altitudeDeg,
      isAboveHorizon: astronomy.sun.isAboveHorizon,
    },
    moon: {
      azimuthDeg: astronomy.moon.azimuthDeg,
      altitudeDeg: astronomy.moon.altitudeDeg,
      isAboveHorizon: astronomy.moon.isAboveHorizon,
      illuminationFraction: astronomy.moon.illuminationFraction,
    },
  };
}

/**
 * Seeds three parallax cloud layers evenly spaced across `viewport.width` plus off-screen
 * wrap margins so cloud density stays comparable across standard and ultrawide displays.
 */
function generateCloudShapes(viewport: ViewportSize): CloudShapeItem[] {
  const rng = createSeededRandom(0x5a0b10be);
  const shapes: CloudShapeItem[] = [];
  const span = viewport.width + 2 * CLOUD_MARGIN_PX;
  const count = Math.ceil(span / 310);
  const spacing = span / count;
  const bandHeight = clamp(viewport.height * 0.095, 68, 128);

  let id = 0;
  for (let layer = 0 as 0 | 1 | 2; layer < 3; layer = (layer + 1) as 0 | 1 | 2) {
    for (let i = 0; i < count; i += 1) {
      const baseWidth =
        layer === 0
          ? 240 + rng() * 180
          : layer === 1
            ? 200 + rng() * 160
            : 165 + rng() * 145;
      const baseHeight =
        bandHeight *
        (layer === 0
          ? 0.56 + rng() * 0.22
          : layer === 1
            ? 0.64 + rng() * 0.24
            : 0.72 + rng() * 0.22);

      shapes.push({
        id: id++,
        x: -CLOUD_MARGIN_PX + (i + (layer + rng()) / 3) * spacing,
        bandY: 0.26 + layer * 0.12 + rng() * 0.26,
        width: baseWidth,
        height: baseHeight,
        layer,
        seed: rng(),
        alpha: 0.58 + rng() * 0.4,
      });
    }
  }
  return shapes;
}

/** Seeds three parallax layers of fog wisps using a fixed PRNG seed for stable silhouettes. */
function generateFogWisps(viewport: ViewportSize): FogWispItem[] {
  const rng = createSeededRandom(0xf0612345);
  const wisps: FogWispItem[] = [];
  const width = Math.max(viewport.width, 640);
  const height = Math.max(viewport.height, 400);
  const countsByLayer: readonly [number, number, number] = [4, 5, 4];

  let id = 0;
  for (let layer = 0 as 0 | 1 | 2; layer < 3; layer = (layer + 1) as 0 | 1 | 2) {
    const count = countsByLayer[layer]!;
    const spacing = (width + 520) / count;
    for (let i = 0; i < count; i += 1) {
      const w =
        layer === 0
          ? 420 + rng() * 260
          : layer === 1
            ? 340 + rng() * 220
            : 280 + rng() * 190;
      const h =
        layer === 0
          ? 95 + rng() * 75
          : layer === 1
            ? 78 + rng() * 62
            : 64 + rng() * 52;
      wisps.push({
        id: id++,
        x: -260 + i * spacing + (rng() - 0.5) * spacing * 0.4,
        y: height * (0.14 + rng() * 0.72),
        width: w,
        height: h,
        layer,
        seed: rng(),
        alpha: 0.55 + rng() * 0.45,
      });
    }
  }
  return wisps;
}

function generateBottomAccents(): BottomAccentItem[] {
  const rng = createSeededRandom(0x7e490001);
  const count = 42;
  const accents: BottomAccentItem[] = [];
  for (let i = 0; i < count; i += 1) {
    const slot = (i + 0.2 + rng() * 0.6) / count;
    accents.push({
      xNorm: clamp(slot, 0.02, 0.98),
      bottomOffsetPx: 6 + rng() * 42,
      scale: 0.68 + rng() * 0.68,
      seed: rng(),
      rotationRad: rng() * Math.PI * 2,
    });
  }
  return accents;
}

export function getTargetParticleCount(
  kind: PrecipitationKind,
  intensity: number,
): number {
  if (kind === "none" || intensity <= 0.01) {
    return 0;
  }
  if (kind === "rain") {
    return Math.round(16 + clamp(intensity, 0, 1) * 60);
  }
  return Math.round(14 + clamp(intensity, 0, 1) * 53);
}

/**
 * Creates a rain or snow particle with depth-scaled speed and horizontal spawn margins
 * wide enough that wind-slanted precipitation enters cleanly from the side edges.
 */
function spawnParticle(
  kind: Exclude<PrecipitationKind, "none">,
  viewport: ViewportSize,
  windVx: number,
  randomY: boolean,
): PrecipParticle {
  const depth = 0.55 + Math.random() * 0.65;
  const margin = Math.max(120, Math.abs(windVx) * 0.8);
  const x = -margin + Math.random() * (viewport.width + margin * 2);
  const y = randomY ? Math.random() * viewport.height : -10 - Math.random() * 50;

  if (kind === "rain") {
    const vy = (430 + Math.random() * 210) * depth;
    const vx = windVx * (0.85 + 0.45 * depth);
    return {
      x,
      y,
      vx,
      vy,
      size: (11 + Math.random() * 9) * depth,
      alpha: 0.14 + Math.random() * 0.24,
      depth,
      phase: Math.random() * Math.PI * 2,
    };
  }

  const vy = (32 + Math.random() * 34) * depth;
  const vx = windVx * (0.45 + 0.35 * depth);
  return {
    x,
    y,
    vx,
    vy,
    size: (1.6 + Math.random() * 2.4) * depth,
    alpha: 0.18 + Math.random() * 0.3,
    depth,
    phase: Math.random() * Math.PI * 2,
  };
}

export function createOverlaySimulation(
  viewport: ViewportSize,
): OverlaySimulation {
  return {
    viewport: { ...viewport },
    target: createEmptyTargetState(),
    eased: {
      cloudDensity: 0,
      fogDensity: 0,
      windVxPxPerSec: 0,
      precipIntensity: 0,
      tempHotIntensity: 0,
      tempColdIntensity: 0,
      humidityAccent: 0,
      sunGlowMultiplier: 0,
      moonGlowMultiplier: 0,
    },
    activePrecipKind: "none",
    clouds: generateCloudShapes(viewport),
    fogWisps: generateFogWisps(viewport),
    particles: [],
    bottomAccents: generateBottomAccents(),
    sunRayPhase: 0.5,
    timeSec: 0,
  };
}

/**
 * Updates simulation geometry after a viewport resize: regenerates viewport-proportioned
 * clouds and fog wisps while proportionally rescaling active precipitation particles.
 */
export function resizeOverlaySimulation(
  sim: OverlaySimulation,
  viewport: ViewportSize,
): void {
  const prevWidth = Math.max(sim.viewport.width, 1);
  const prevHeight = Math.max(sim.viewport.height, 1);
  const scaleX = viewport.width / prevWidth;
  const scaleY = viewport.height / prevHeight;

  sim.viewport = { width: viewport.width, height: viewport.height };
  sim.clouds = generateCloudShapes(viewport);
  sim.fogWisps = generateFogWisps(viewport);

  for (const p of sim.particles) {
    p.x *= scaleX;
    p.y *= scaleY;
  }
}

/**
 * Updates the simulation's target weather state. Clears active particles only on a direct
 * rain↔snow switch; transitions to `"none"` keep `activePrecipKind` until intensity eases to 0.
 */
export function setOverlayWeatherTarget(
  sim: OverlaySimulation,
  weather: WeatherData | null,
): void {
  sim.target = deriveOverlayTarget(weather);
  if (sim.target.precipKind !== "none") {
    if (
      sim.activePrecipKind !== "none" &&
      sim.activePrecipKind !== sim.target.precipKind
    ) {
      // Switching directly between rain and snow: re-seed cleanly for the new type.
      sim.particles = [];
    }
    sim.activePrecipKind = sim.target.precipKind;
  }
}

export function hasPendingEasing(sim: OverlaySimulation): boolean {
  const { target, eased } = sim;
  const targetHot = target.tempTone === "hot" ? target.tempIntensity : 0;
  const targetCold = target.tempTone === "cold" ? target.tempIntensity : 0;
  const targetSun = target.hasWeather && target.sun.isAboveHorizon && target.sun.altitudeDeg > 0 ? 1 : 0;
  const targetMoon = target.hasWeather && target.moon.isAboveHorizon && target.moon.altitudeDeg > 0 ? 1 : 0;

  return (
    Math.abs(eased.cloudDensity - target.cloudDensity) > EASE_EPSILON ||
    Math.abs(eased.fogDensity - target.fogDensity) > EASE_EPSILON ||
    Math.abs(eased.windVxPxPerSec - target.windVxPxPerSec) > WIND_EASE_EPSILON ||
    Math.abs(eased.precipIntensity - target.precipIntensity) > EASE_EPSILON ||
    Math.abs(eased.tempHotIntensity - targetHot) > EASE_EPSILON ||
    Math.abs(eased.tempColdIntensity - targetCold) > EASE_EPSILON ||
    Math.abs(eased.humidityAccent - target.humidityAccent) > EASE_EPSILON ||
    Math.abs(eased.sunGlowMultiplier - targetSun) > EASE_EPSILON ||
    Math.abs(eased.moonGlowMultiplier - targetMoon) > EASE_EPSILON
  );
}

/**
 * Returns true only while there is visible movement or easing in progress.
 * When false, the animation loop stops redrawing completely until state changes.
 */
export function shouldContinueAnimating(sim: OverlaySimulation): boolean {
  if (hasPendingEasing(sim)) {
    return true;
  }

  const hasPrecip =
    sim.activePrecipKind !== "none" && sim.eased.precipIntensity > 0.005;
  if (hasPrecip) {
    return true;
  }

  const hasWind = Math.abs(sim.eased.windVxPxPerSec) > 0.15;
  const hasDriftingClouds = sim.eased.cloudDensity > 0.005 && hasWind;
  const hasDriftingFog = sim.eased.fogDensity > 0.005 && hasWind;

  return hasDriftingClouds || hasDriftingFog || hasIntermittentSun(sim);
}

function hasIntermittentSun({ eased }: OverlaySimulation): boolean {
  return eased.sunGlowMultiplier > 0 && eased.cloudDensity > STEADY_SUN_COVER && eased.cloudDensity < 1;
}

/**
 * Advances the overlay simulation by `dtSec` (clamped to `0.1s` to prevent jumps after
 * frame stalls): eases weather intensities, integrates intermittent sun-ray phase, drifts
 * parallax clouds and fog, and steps/wraps precipitation particles.
 */
export function stepOverlaySimulation(
  sim: OverlaySimulation,
  dtSec: number,
): void {
  const dt = clamp(dtSec, 0, 0.1);
  sim.timeSec += dt;

  const { target, eased, viewport } = sim;
  const targetHot = target.tempTone === "hot" ? target.tempIntensity : 0;
  const targetCold = target.tempTone === "cold" ? target.tempIntensity : 0;
  const targetSun =
    target.hasWeather && target.sun.isAboveHorizon && target.sun.altitudeDeg > 0
      ? 1
      : 0;
  const targetMoon =
    target.hasWeather &&
    target.moon.isAboveHorizon &&
    target.moon.altitudeDeg > 0
      ? 1
      : 0;

  // Smooth easing between weather updates (especially cloud cover)
  eased.cloudDensity = easeTowards(eased.cloudDensity, target.cloudDensity, 1.35, dt);
  eased.fogDensity = easeTowards(eased.fogDensity, target.fogDensity, 1.25, dt);
  eased.windVxPxPerSec = easeTowards(
    eased.windVxPxPerSec,
    target.windVxPxPerSec,
    1.8,
    dt,
    WIND_EASE_EPSILON,
  );
  eased.precipIntensity = easeTowards(
    eased.precipIntensity,
    target.precipIntensity,
    1.9,
    dt,
  );
  eased.tempHotIntensity = easeTowards(eased.tempHotIntensity, targetHot, 1.6, dt);
  eased.tempColdIntensity = easeTowards(eased.tempColdIntensity, targetCold, 1.6, dt);
  eased.humidityAccent = easeTowards(eased.humidityAccent, target.humidityAccent, 1.5, dt);
  eased.sunGlowMultiplier = easeTowards(eased.sunGlowMultiplier, targetSun, 1.8, dt);
  eased.moonGlowMultiplier = easeTowards(eased.moonGlowMultiplier, targetMoon, 1.8, dt);

  if (hasIntermittentSun(sim)) {
    // Integrate phase so changing cloud cover slows the cycle without jumping.
    const periodSec = 10 + 30 * (1 - sunRayStrength(eased.cloudDensity));
    sim.sunRayPhase = (sim.sunRayPhase + dt / periodSec) % 1;
  }

  if (eased.precipIntensity <= EASE_EPSILON && target.precipKind === "none") {
    sim.activePrecipKind = "none";
    sim.particles.length = 0;
  }

  // Drift clouds horizontally across parallax layers relative to wind speed
  if (eased.cloudDensity > 0.002 && Math.abs(eased.windVxPxPerSec) > 0.05) {
    const span = viewport.width + 2 * CLOUD_MARGIN_PX;
    for (const shape of sim.clouds) {
      const speedFactor = CLOUD_LAYER_SPEED_FACTORS[shape.layer];
      shape.x += eased.windVxPxPerSec * speedFactor * dt;
      if (shape.x > viewport.width + CLOUD_MARGIN_PX) {
        shape.x -= span;
      } else if (shape.x < -CLOUD_MARGIN_PX) {
        shape.x += span;
      }
    }
  }

  // Drift fog wisps horizontally across screen relative to wind speed
  if (eased.fogDensity > 0.002 && Math.abs(eased.windVxPxPerSec) > 0.05) {
    for (const wisp of sim.fogWisps) {
      const speedFactor = FOG_LAYER_SPEED_FACTORS[wisp.layer];
      wisp.x += eased.windVxPxPerSec * speedFactor * dt;
      const halfSpan = wisp.width * 0.65;
      if (wisp.x - halfSpan > viewport.width) {
        wisp.x = -halfSpan;
      } else if (wisp.x + halfSpan < 0) {
        wisp.x = viewport.width + halfSpan;
      }
    }
  }

  // Step modest rain/snow particle pool
  if (sim.activePrecipKind !== "none" && eased.precipIntensity > 0.005) {
    const desiredCount = getTargetParticleCount(
      sim.activePrecipKind,
      eased.precipIntensity,
    );
    while (sim.particles.length < desiredCount) {
      sim.particles.push(
        spawnParticle(
          sim.activePrecipKind,
          viewport,
          eased.windVxPxPerSec,
          sim.particles.length < desiredCount,
        ),
      );
    }
    if (sim.particles.length > desiredCount) {
      sim.particles.length = desiredCount;
    }

    const wrapMargin = Math.max(90, Math.abs(eased.windVxPxPerSec) * 0.45);
    for (const p of sim.particles) {
      if (sim.activePrecipKind === "rain") {
        p.vx = eased.windVxPxPerSec * (0.85 + 0.45 * p.depth);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else {
        const sway = Math.sin(sim.timeSec * 1.4 + p.phase) * 14 * p.depth;
        p.vx = eased.windVxPxPerSec * (0.45 + 0.35 * p.depth) + sway;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      if (p.y > viewport.height + 24) {
        p.y = -14 - Math.random() * 24;
        p.x = -wrapMargin + Math.random() * (viewport.width + wrapMargin * 2);
      }
      if (p.x > viewport.width + wrapMargin) {
        p.x = -wrapMargin;
      } else if (p.x < -wrapMargin) {
        p.x = viewport.width + wrapMargin;
      }
    }
  }
}

export interface OverlayRenderFrames {
  celestial: CelestialFrameState;
  clouds: CloudFrameState;
  fog: FogFrameState;
  precipitation: PrecipitationFrameState;
  temperature: TemperatureFrameState;
}

/** Builds the per-layer render snapshots consumed by `src/overlay-visuals/*` from eased state. */
export function buildOverlayRenderFrames(
  sim: OverlaySimulation,
): OverlayRenderFrames {
  const { target, eased, viewport } = sim;

  const sunVisual = mapCelestialToEdge(
    "sun",
    target.sun,
    viewport,
    eased.cloudDensity,
    target.isDay,
    eased.sunGlowMultiplier,
    sim.sunRayPhase,
  );
  const moonVisual = mapCelestialToEdge(
    "moon",
    target.moon,
    viewport,
    eased.cloudDensity,
    target.isDay,
    eased.moonGlowMultiplier,
  );

  // Subtle warm cloud rim tint when sun is above horizon and low (< 22°)
  const warmTint =
    sunVisual.visible && target.sun.altitudeDeg < 22
      ? clamp(1 - target.sun.altitudeDeg / 22, 0, 1) * sunVisual.glowStrength
      : 0;

  let tempTone: TemperatureTone = "none";
  let tempIntensity = 0;
  if (eased.tempHotIntensity >= eased.tempColdIntensity && eased.tempHotIntensity > 0.002) {
    tempTone = "hot";
    tempIntensity = eased.tempHotIntensity;
  } else if (eased.tempColdIntensity > 0.002) {
    tempTone = "cold";
    tempIntensity = eased.tempColdIntensity;
  }

  return {
    celestial: {
      sun: sunVisual,
      moon: moonVisual,
      timeSec: sim.timeSec,
    },
    clouds: {
      density: eased.cloudDensity,
      bandHeightPx: clamp(viewport.height * 0.095, 68, 128),
      isDay: target.isDay,
      warmTint,
      shapes: sim.clouds,
    },
    fog: {
      density: eased.fogDensity,
      isDay: target.isDay,
      windDirectionSign: target.windDirectionSign,
      wisps: sim.fogWisps,
    },
    precipitation: {
      kind: sim.activePrecipKind,
      intensity: eased.precipIntensity,
      windVxPxPerSec: eased.windVxPxPerSec,
      isDay: target.isDay,
      particles: sim.particles,
    },
    temperature: {
      tone: tempTone,
      intensity: tempIntensity,
      humidityAccent: tempTone === "none" ? 0 : eased.humidityAccent,
      accents: sim.bottomAccents,
    },
  };
}
