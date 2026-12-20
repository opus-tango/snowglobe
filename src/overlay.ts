import {
  DEFAULT_CUSTOM_CONDITIONS,
  buildCustomWeatherData,
  parseStoredCustomConditions,
} from "./custom.js";
import {
  CELESTIAL_REFRESH_INTERVAL_MS,
  WEATHER_REFRESH_INTERVAL_MS,
  buildOverlayRenderFrames,
  createOverlaySimulation,
  resizeOverlaySimulation,
  setOverlayWeatherTarget,
  shouldContinueAnimating,
  stepOverlaySimulation,
} from "./overlay-logic.js";
import { drawCelestialOverlay } from "./overlay-visuals/celestial.js";
import { drawCloudsOverlay, drawFogOverlay } from "./overlay-visuals/clouds-fog.js";
import {
  drawPrecipitationOverlay,
  drawTemperatureOverlay,
} from "./overlay-visuals/precipitation-temp.js";
import type {
  OverlayWeatherMessage,
  WeatherData,
  WeatherMode,
} from "./types.js";

const STORAGE_ZIP_KEY = "snowglobe:lastZip";
const STORAGE_MODE_KEY = "snowglobe:mode";
const STORAGE_CUSTOM_CONDITIONS_KEY = "snowglobe:customConditions";

const rawCanvas = document.getElementById("overlay-canvas");
if (!(rawCanvas instanceof HTMLCanvasElement)) {
  throw new Error("Missing #overlay-canvas element");
}
const canvas: HTMLCanvasElement = rawCanvas;
const rawCtx = canvas.getContext("2d", { alpha: true });
if (!rawCtx) {
  throw new Error("Unable to acquire 2D canvas context");
}
const ctx: CanvasRenderingContext2D = rawCtx;

let viewportWidth = Math.max(window.innerWidth, 1);
let viewportHeight = Math.max(window.innerHeight, 1);
let devicePixelRatioScale = Math.min(window.devicePixelRatio || 1, 2);

const sim = createOverlaySimulation({
  width: viewportWidth,
  height: viewportHeight,
});

let currentMode: WeatherMode = loadStoredMode();
let currentZip: string | null = loadStoredZip();
let liveWeather: WeatherData | null = null;
let rafId: number | null = null;
let lastFrameMs: number | null = null;
let liveFetchInFlight = false;
let fetchSequence = 0;

function loadStoredZip(): string | null {
  try {
    const zip = localStorage.getItem(STORAGE_ZIP_KEY)?.trim();
    return zip || null;
  } catch {
    return null;
  }
}

function loadStoredMode(): WeatherMode {
  try {
    return localStorage.getItem(STORAGE_MODE_KEY) === "custom"
      ? "custom"
      : "live";
  } catch {
    return "live";
  }
}

function loadStoredCustomWeather(): WeatherData {
  try {
    const parsed = parseStoredCustomConditions(
      localStorage.getItem(STORAGE_CUSTOM_CONDITIONS_KEY),
    );
    return buildCustomWeatherData(parsed ?? DEFAULT_CUSTOM_CONDITIONS);
  } catch {
    return buildCustomWeatherData(DEFAULT_CUSTOM_CONDITIONS);
  }
}

/**
 * Matches the canvas backing store to the viewport at up to 2× DPR (capped at 2 to limit
 * full-screen fill cost on high-DPI displays) and resizes the simulation.
 */
function syncCanvasSize(): void {
  viewportWidth = Math.max(window.innerWidth, 1);
  viewportHeight = Math.max(window.innerHeight, 1);
  devicePixelRatioScale = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(viewportWidth * devicePixelRatioScale);
  canvas.height = Math.round(viewportHeight * devicePixelRatioScale);
  canvas.style.width = `${viewportWidth}px`;
  canvas.style.height = `${viewportHeight}px`;

  ctx.setTransform(devicePixelRatioScale, 0, 0, devicePixelRatioScale, 0, 0);
  resizeOverlaySimulation(sim, { width: viewportWidth, height: viewportHeight });
}

/** Clears to full transparency and draws all five visual layers back-to-front. */
function renderFrame(): void {
  // Always clear to full transparency before drawing each frame.
  ctx.save();
  ctx.setTransform(devicePixelRatioScale, 0, 0, devicePixelRatioScale, 0, 0);
  ctx.clearRect(0, 0, viewportWidth, viewportHeight);

  const viewport = { width: viewportWidth, height: viewportHeight };
  const frames = buildOverlayRenderFrames(sim);

  drawCelestialOverlay(ctx, viewport, frames.celestial);
  drawFogOverlay(ctx, viewport, frames.fog);
  drawPrecipitationOverlay(ctx, viewport, frames.precipitation);
  drawCloudsOverlay(ctx, viewport, frames.clouds);
  drawTemperatureOverlay(ctx, viewport, frames.temperature);
  ctx.restore();
}

function stopAnimationLoop(): void {
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  lastFrameMs = null;
}

/** rAF callback that advances and draws one frame, stopping automatically once the scene settles. */
function tick(nowMs: number): void {
  rafId = null;
  const dtSec =
    lastFrameMs === null ? 1 / 60 : Math.min((nowMs - lastFrameMs) / 1000, 0.1);
  lastFrameMs = nowMs;

  stepOverlaySimulation(sim, dtSec);
  renderFrame();

  if (shouldContinueAnimating(sim)) {
    rafId = window.requestAnimationFrame(tick);
  } else {
    lastFrameMs = null;
  }
}

/** Starts the rAF loop when movement/easing is active, or paints a single idle frame and halts. */
function scheduleRender(): void {
  if (shouldContinueAnimating(sim)) {
    if (rafId === null) {
      lastFrameMs = null;
      rafId = window.requestAnimationFrame(tick);
    }
    return;
  }

  // Nothing is moving or easing: draw one settled frame and keep rAF stopped.
  stopAnimationLoop();
  renderFrame();
}

function applyWeather(weather: WeatherData | null): void {
  setOverlayWeatherTarget(sim, weather);
  scheduleRender();
}

/** Applies an IPC weather update from the main window, falling back to storage or a live fetch if omitted. */
function applyOverlayMessage(message: OverlayWeatherMessage): void {
  currentMode = message.mode;
  if (message.zip) {
    currentZip = message.zip;
  }

  if (message.mode === "custom") {
    applyWeather(message.weather ?? loadStoredCustomWeather());
    return;
  }

  if (message.weather) {
    liveWeather = message.weather;
    currentZip = message.weather.location.zip || currentZip;
    applyWeather(liveWeather);
  } else if (currentZip) {
    void fetchLiveWeather(currentZip);
  } else {
    applyWeather(null);
  }
}

/**
 * Fetches live weather independently of the dashboard (used on startup in `--overlay` mode
 * and on the 12-minute refresh timer). Drops stale responses via `fetchSequence`.
 */
async function fetchLiveWeather(zip: string): Promise<void> {
  if (currentMode !== "live" || !zip.trim() || !window.snowglobe) {
    return;
  }
  if (liveFetchInFlight) {
    return;
  }

  liveFetchInFlight = true;
  const seq = ++fetchSequence;
  try {
    const result = await window.snowglobe.getWeatherByZip(zip);
    if (seq !== fetchSequence || currentMode !== "live") {
      return;
    }
    if (result.ok) {
      liveWeather = result.data;
      currentZip = result.data.location.zip;
      applyWeather(liveWeather);
    }
  } catch {
    // Keep rendering last known weather on transient network error
  } finally {
    liveFetchInFlight = false;
  }
}

/** Recomputes live Sun/Moon positions every minute without refetching remote weather data. */
async function refreshLiveCelestial(): Promise<void> {
  if (currentMode !== "live" || !liveWeather || !window.snowglobe) {
    return;
  }
  const targetZip = liveWeather.location.zip;
  const { latitude, longitude } = liveWeather.location;
  const { timezone } = liveWeather.current;

  try {
    const astronomy = await window.snowglobe.getCelestialPosition(
      latitude,
      longitude,
      timezone,
    );
    if (
      currentMode !== "live" ||
      !liveWeather ||
      liveWeather.location.zip !== targetZip
    ) {
      return;
    }
    liveWeather = { ...liveWeather, astronomy };
    applyWeather(liveWeather);
  } catch {
    // Keep previous astronomy values on transient failure
  }
}

/** Restores mode, ZIP, and custom conditions from `localStorage` on startup or cross-window edits. */
function hydrateFromStorage(): void {
  currentMode = loadStoredMode();
  currentZip = loadStoredZip();

  if (currentMode === "custom") {
    applyWeather(loadStoredCustomWeather());
  } else if (currentZip) {
    void fetchLiveWeather(currentZip);
  } else {
    applyWeather(null);
  }
}

window.addEventListener("resize", () => {
  syncCanvasSize();
  scheduleRender();
});

window.addEventListener("storage", (event) => {
  if (
    event.key === STORAGE_MODE_KEY ||
    event.key === STORAGE_ZIP_KEY ||
    event.key === STORAGE_CUSTOM_CONDITIONS_KEY
  ) {
    hydrateFromStorage();
  }
});

if (window.snowglobe?.onOverlayWeather) {
  window.snowglobe.onOverlayWeather((payload) => {
    applyOverlayMessage(payload);
  });
}

// Initial layout & weather hydration
syncCanvasSize();
renderFrame();
hydrateFromStorage();

// Fetch weather every 12 minutes (within 10–15 min), completely independent of the animation loop.
window.setInterval(() => {
  if (currentMode === "live" && currentZip) {
    void fetchLiveWeather(currentZip);
  }
}, WEATHER_REFRESH_INTERVAL_MS);

// Keep live sun/moon positions fresh every minute independent of the animation loop.
window.setInterval(() => {
  if (currentMode === "live" && liveWeather) {
    void refreshLiveCelestial();
  }
}, CELESTIAL_REFRESH_INTERVAL_MS);
