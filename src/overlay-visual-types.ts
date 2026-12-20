export interface ViewportSize {
  width: number;
  height: number;
}

export type ScreenEdge = "left" | "top" | "right";

export interface CelestialBodyVisual {
  kind: "sun" | "moon";
  visible: boolean;
  /** Position along the screen edge in CSS pixels */
  x: number;
  y: number;
  /** Which viewport edge the body currently sits on */
  edge: ScreenEdge;
  /** Compass azimuth in degrees [0, 360) */
  azimuthDeg: number;
  /** Elevation angle above horizon in degrees */
  altitudeDeg: number;
  /** Primary inward ray direction angle in radians (0 = right, PI/2 = down, PI = left) */
  rayAngleRad: number;
  /** Positional edge glow strength [0, 1]; remains visible even when clouds hide rays */
  glowStrength: number;
  /** Halo broadening from clouds, independent of individual breaks in the cover. */
  cloudDiffusion: number;
  /** Ray visibility [0, 1]; fades toward 0 as cloud cover increases */
  rayVisibility: number;
  /** Illuminated fraction [0, 1] (always 1 for sun) */
  illumination: number;
  /** Daytime flag (used to soften lunar glow during bright daylight) */
  isDay: boolean;
}

export interface CelestialFrameState {
  sun: CelestialBodyVisual;
  moon: CelestialBodyVisual;
  /** Elapsed time in seconds (safe if stationary when animation pauses) */
  timeSec: number;
}

export interface CloudShapeItem {
  id: number;
  /** Horizontal center position in CSS pixels */
  x: number;
  /** Normalized vertical center within the top cloud band [0, 1] */
  bandY: number;
  /** Overall cluster width in CSS pixels */
  width: number;
  /** Overall cluster height in CSS pixels */
  height: number;
  /** Parallax depth layer: 0 = far/slow, 1 = mid, 2 = near/fast */
  layer: 0 | 1 | 2;
  /** Deterministic seed [0, 1) for organic puff layout */
  seed: number;
  /** Base opacity multiplier [0.4, 1] */
  alpha: number;
}

export interface CloudFrameState {
  /** Smoothly eased cloud cover density [0, 1] */
  density: number;
  /** Band height at the top of the screen in CSS pixels (top few percent of viewport) */
  bandHeightPx: number;
  /** Daytime vs night shading */
  isDay: boolean;
  /** Subtle warm sunrise/sunset tint [0, 1] */
  warmTint: number;
  /** Multi-layer drifting cloud shapes */
  shapes: readonly CloudShapeItem[];
}

export interface FogWispItem {
  id: number;
  /** Horizontal center in CSS pixels */
  x: number;
  /** Vertical center in CSS pixels */
  y: number;
  /** Horizontal wisp span in CSS pixels */
  width: number;
  /** Vertical wisp thickness in CSS pixels */
  height: number;
  /** Parallax depth layer: 0 = distant/slow, 1 = mid, 2 = near/fast */
  layer: 0 | 1 | 2;
  /** Deterministic seed [0, 1) for organic wisp silhouette */
  seed: number;
  /** Base opacity multiplier [0.4, 1] */
  alpha: number;
}

export interface FogFrameState {
  /** Smoothly eased fog density [0, 1] */
  density: number;
  /** Daytime vs night shading */
  isDay: boolean;
  /** Wind horizontal direction sign (-1 = left, 0 = calm, +1 = right) */
  windDirectionSign: number;
  /** Drifting fog wisps */
  wisps: readonly FogWispItem[];
}

export type PrecipitationKind = "none" | "rain" | "snow";

export interface PrecipParticle {
  /** Position in CSS pixels */
  x: number;
  y: number;
  /** Velocity in CSS pixels per second */
  vx: number;
  vy: number;
  /** Visual size (radius in px for snow, length scale in px for rain) */
  size: number;
  /** Faint particle opacity [0.1, 0.55] */
  alpha: number;
  /** Depth scale [0.5, 1.25] */
  depth: number;
  /** Phase offset in radians for subtle snow drift */
  phase: number;
}

export interface PrecipitationFrameState {
  kind: PrecipitationKind;
  /** Eased precipitation intensity [0, 1] */
  intensity: number;
  /** Horizontal wind velocity in CSS pixels per second */
  windVxPxPerSec: number;
  isDay: boolean;
  particles: readonly PrecipParticle[];
}

export type TemperatureTone = "none" | "hot" | "cold";

export interface BottomAccentItem {
  /** Normalized horizontal coordinate along bottom edge [0, 1] */
  xNorm: number;
  /** Distance upward from bottom edge in CSS pixels */
  bottomOffsetPx: number;
  /** Relative size scale [0.6, 1.4] */
  scale: number;
  /** Deterministic seed [0, 1) for shape variation */
  seed: number;
  /** Rotation in radians (for frost crystals) */
  rotationRad: number;
}

export interface TemperatureFrameState {
  /** "none" for 38..68°F, "hot" for >68°F, "cold" for <38°F */
  tone: TemperatureTone;
  /** Eased temperature severity [0, 1]; strictly 0 when tone === "none" */
  intensity: number;
  /** Eased humidity accent strength [0, 1] for water drops (hot) or frost crystals (cold) */
  humidityAccent: number;
  /** Deterministic bottom-edge accent items (water drops when hot, frost crystals when cold) */
  accents: readonly BottomAccentItem[];
}
