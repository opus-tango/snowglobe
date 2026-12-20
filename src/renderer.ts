import {
  DEFAULT_CUSTOM_CONDITIONS,
  DEFAULT_SEASON_PRESETS,
  MEASUREMENT_BOUNDS,
  WMO_CONDITION_OPTIONS,
  buildCustomWeatherData,
  conditionsEqual,
  deleteUserPreset,
  extractCustomConditionsFromWeather,
  findMatchingPreset,
  parseStoredCustomConditions,
  parseStoredUserPresets,
  saveUserPreset,
} from "./custom.js";
import {
  degreesToCompass,
  describeMoonPhase,
  formatAltitude,
  formatAzimuth,
  formatCelestialTime,
  formatLocationTitle,
  formatObservationTime,
  formatPrecip,
  formatTemp,
  formatTempSummary,
  formatWind,
  moonPhaseToIllumination,
} from "./format.js";
import {
  computeDisplayLayoutPreview,
  formatScreenSummary,
  formatScreensButtonCount,
} from "./overlay-screens.js";
import { renderMoonPhaseSvg, renderSkyDiagramSvg } from "./sky-visual.js";
import type {
  ConditionPreset,
  CustomConditionsInput,
  OverlayScreensState,
  SeasonTag,
  TemperatureUnit,
  WeatherCategory,
  WeatherData,
  WeatherMode,
} from "./types.js";

const STORAGE_ZIP_KEY = "snowglobe:lastZip";
const STORAGE_UNIT_KEY = "snowglobe:unit";
const STORAGE_MODE_KEY = "snowglobe:mode";
const STORAGE_CUSTOM_CONDITIONS_KEY = "snowglobe:customConditions";
const STORAGE_USER_PRESETS_KEY = "snowglobe:customPresets";

const WEATHER_BG_CLASSES = [
  "weather-bg-default",
  "weather-bg-clear-day",
  "weather-bg-clear-night",
  "weather-bg-partly-cloudy-day",
  "weather-bg-partly-cloudy-night",
  "weather-bg-cloudy",
  "weather-bg-fog",
  "weather-bg-drizzle",
  "weather-bg-rain",
  "weather-bg-snow",
  "weather-bg-thunderstorm",
] as const;

const SEASON_LABELS: Record<SeasonTag, { label: string; accent: string }> = {
  spring: { label: "Spring", accent: "text-emerald-300" },
  summer: { label: "Summer", accent: "text-amber-300" },
  autumn: { label: "Autumn", accent: "text-orange-300" },
  winter: { label: "Winter", accent: "text-cyan-200" },
};

const WEATHER_ICONS: Record<WeatherCategory, string> = {
  "clear-day": `<svg class="h-14 w-14 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4.5" fill="currentColor" fill-opacity="0.2"/><path d="M12 2.5v2"/><path d="M12 19.5v2"/><path d="m5.28 5.28 1.41 1.41"/><path d="m17.31 17.31 1.41 1.41"/><path d="M2.5 12h2"/><path d="M19.5 12h2"/><path d="m5.28 18.72 1.41-1.41"/><path d="m17.31 6.69 1.41-1.41"/></svg>`,
  "clear-night": `<svg class="h-14 w-14 text-indigo-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.5 6.5 0 0 0 11 11Z" fill="currentColor" fill-opacity="0.2"/></svg>`,
  "partly-cloudy-day": `<svg class="h-14 w-14 text-sky-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v1.5" class="text-amber-300"/><path d="m6.2 5.2 1.1 1.1" class="text-amber-300"/><path d="m17.8 5.2-1.1 1.1" class="text-amber-300"/><path d="M15.8 10.5a4 4 0 0 0-7.5-1.3" class="text-amber-300"/><path d="M7 19h10.5a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 11a4 4 0 0 0-1.2 8Z" fill="currentColor" fill-opacity="0.18"/></svg>`,
  "partly-cloudy-night": `<svg class="h-14 w-14 text-indigo-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 10.5A4.5 4.5 0 0 1 12.2 5a4.5 4.5 0 0 0 5.3 5.5Z"/><path d="M7 19h10.5a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 11a4 4 0 0 0-1.2 8Z" fill="currentColor" fill-opacity="0.18"/></svg>`,
  cloudy: `<svg class="h-14 w-14 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 18.5h11a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.4 9.2 4.5 4.5 0 0 0 6.5 18.5Z" fill="currentColor" fill-opacity="0.2"/></svg>`,
  fog: `<svg class="h-14 w-14 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 13h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 5a4 4 0 0 0-1.7 8Z" fill="currentColor" fill-opacity="0.16"/><path d="M4 16.5h16"/><path d="M6 20h12"/></svg>`,
  drizzle: `<svg class="h-14 w-14 text-sky-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 14h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 6a4 4 0 0 0-1.7 8Z" fill="currentColor" fill-opacity="0.18"/><path d="M8.5 17.5v1.5"/><path d="M12 18.5V20"/><path d="M15.5 17.5v1.5"/></svg>`,
  rain: `<svg class="h-14 w-14 text-blue-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 14h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 6a4 4 0 0 0-1.7 8Z" fill="currentColor" fill-opacity="0.18"/><path d="m8.5 17-1 3.5"/><path d="m12.5 17-1 3.5"/><path d="m16.5 17-1 3.5"/></svg>`,
  snow: `<svg class="h-14 w-14 text-cyan-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 14h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 6a4 4 0 0 0-1.7 8Z" fill="currentColor" fill-opacity="0.18"/><circle cx="8.5" cy="18" r="0.9" fill="currentColor"/><circle cx="12" cy="19.5" r="0.9" fill="currentColor"/><circle cx="15.5" cy="18" r="0.9" fill="currentColor"/></svg>`,
  thunderstorm: `<svg class="h-14 w-14 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 14h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 6a4 4 0 0 0-1.7 8Z" class="text-slate-200" fill="currentColor" fill-opacity="0.18"/><path d="M13 13.5 9.8 18h3l-1.3 4 4.2-5.5h-3L13 13.5Z" fill="currentColor" fill-opacity="0.3"/></svg>`,
};

function getElement<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as unknown as T;
}

const appBody = getElement<HTMLBodyElement>("app-body");
const headerSubtitle = getElement<HTMLParagraphElement>("header-subtitle");
const appFooter = getElement<HTMLElement>("app-footer");

const overlayControls = getElement<HTMLDivElement>("overlay-controls");
const overlaySplitGroup = getElement<HTMLDivElement>("overlay-split-group");
const overlayToggleBtn = getElement<HTMLButtonElement>("overlay-toggle-btn");
const overlayScreensBtn = getElement<HTMLButtonElement>("overlay-screens-btn");
const overlayScreensBtnCount = getElement<HTMLSpanElement>(
  "overlay-screens-btn-count",
);
const overlayScreensChevron = getElement<SVGSVGElement>(
  "overlay-screens-chevron",
);
const overlayScreensMenu = getElement<HTMLDivElement>("overlay-screens-menu");
const overlayScreensSummary = getElement<HTMLParagraphElement>(
  "overlay-screens-summary",
);
const overlayScreensStatusPill = getElement<HTMLSpanElement>(
  "overlay-screens-status-pill",
);
const overlayScreensLayoutWrap = getElement<HTMLDivElement>(
  "overlay-screens-layout-wrap",
);
const overlayScreensLayout = getElement<HTMLDivElement>(
  "overlay-screens-layout",
);
const overlayScreensAllBtn = getElement<HTMLButtonElement>(
  "overlay-screens-all-btn",
);
const overlayScreensPrimaryBtn = getElement<HTMLButtonElement>(
  "overlay-screens-primary-btn",
);
const overlayScreensList = getElement<HTMLDivElement>("overlay-screens-list");
const quitAppBtn = getElement<HTMLButtonElement>("quit-app-btn");
const modeLiveBtn = getElement<HTMLButtonElement>("mode-live-btn");
const modeCustomBtn = getElement<HTMLButtonElement>("mode-custom-btn");
const unitFBtn = getElement<HTMLButtonElement>("unit-f-btn");
const unitCBtn = getElement<HTMLButtonElement>("unit-c-btn");

const zipForm = getElement<HTMLFormElement>("zip-form");
const zipInput = getElement<HTMLInputElement>("zip-input");
const zipSubmit = getElement<HTMLButtonElement>("zip-submit");
const errorBanner = getElement<HTMLDivElement>("error-banner");
const emptyState = getElement<HTMLElement>("empty-state");
const loadingState = getElement<HTMLElement>("loading-state");
const weatherCard = getElement<HTMLElement>("weather-card");
const customModeBadge = getElement<HTMLSpanElement>("custom-mode-badge");
const refreshBtn = getElement<HTMLButtonElement>("refresh-btn");
const refreshIcon = getElement<SVGSVGElement>("refresh-icon");

const locationNameEl = getElement<HTMLHeadingElement>("location-name");
const observationTimeEl = getElement<HTMLParagraphElement>("observation-time");
const tempValueEl = getElement<HTMLSpanElement>("temp-value");
const tempUnitEl = getElement<HTMLSpanElement>("temp-unit");
const conditionLabelEl = getElement<HTMLParagraphElement>("condition-label");
const tempSummaryEl = getElement<HTMLParagraphElement>("temp-summary");
const weatherIconEl = getElement<HTMLDivElement>("weather-icon");
const metricHumidityEl = getElement<HTMLElement>("metric-humidity");
const metricWindEl = getElement<HTMLElement>("metric-wind");
const metricCloudsEl = getElement<HTMLElement>("metric-clouds");
const metricPrecipEl = getElement<HTMLElement>("metric-precip");

const skyDiagramEl = getElement<HTMLDivElement>("sky-diagram");
const sunStatusBadgeEl = getElement<HTMLSpanElement>("sun-status-badge");
const sunAltitudeEl = getElement<HTMLElement>("sun-altitude");
const sunAzimuthEl = getElement<HTMLElement>("sun-azimuth");
const sunTimesRowEl = getElement<HTMLDivElement>("sun-times-row");
const sunSunriseEl = getElement<HTMLElement>("sun-sunrise");
const sunSunsetEl = getElement<HTMLElement>("sun-sunset");
const moonPhaseIconEl = getElement<HTMLDivElement>("moon-phase-icon");
const moonPhaseLabelEl = getElement<HTMLSpanElement>("moon-phase-label");
const moonStatusBadgeEl = getElement<HTMLSpanElement>("moon-status-badge");
const moonAltitudeEl = getElement<HTMLElement>("moon-altitude");
const moonAzimuthEl = getElement<HTMLElement>("moon-azimuth");
const moonTimesRowEl = getElement<HTMLDivElement>("moon-times-row");
const moonRiseEl = getElement<HTMLElement>("moon-rise");
const moonSetEl = getElement<HTMLElement>("moon-set");

const customPanel = getElement<HTMLElement>("custom-panel");
const copyFromLiveBtn = getElement<HTMLButtonElement>("copy-from-live-btn");
const seasonPresetsList = getElement<HTMLDivElement>("season-presets-list");
const savedPresetsList = getElement<HTMLDivElement>("saved-presets-list");
const savedPresetsEmpty = getElement<HTMLParagraphElement>("saved-presets-empty");
const savePresetForm = getElement<HTMLFormElement>("save-preset-form");
const presetNameInput = getElement<HTMLInputElement>("preset-name-input");
const presetFeedback = getElement<HTMLParagraphElement>("preset-feedback");

const customWeatherCodeSelect = getElement<HTMLSelectElement>(
  "custom-weather-code",
);
const customDayBtn = getElement<HTMLButtonElement>("custom-day-btn");
const customNightBtn = getElement<HTMLButtonElement>("custom-night-btn");

const sliderTemp = getElement<HTMLInputElement>("slider-temp");
const sliderFeelsLike = getElement<HTMLInputElement>("slider-feels-like");
const sliderHigh = getElement<HTMLInputElement>("slider-high");
const sliderLow = getElement<HTMLInputElement>("slider-low");
const sliderHumidity = getElement<HTMLInputElement>("slider-humidity");
const sliderClouds = getElement<HTMLInputElement>("slider-clouds");
const sliderWindSpeed = getElement<HTMLInputElement>("slider-wind-speed");
const sliderWindDir = getElement<HTMLInputElement>("slider-wind-dir");
const sliderPrecip = getElement<HTMLInputElement>("slider-precip");
const sliderSunAlt = getElement<HTMLInputElement>("slider-sun-alt");
const sliderSunAz = getElement<HTMLInputElement>("slider-sun-az");
const sliderMoonAlt = getElement<HTMLInputElement>("slider-moon-alt");
const sliderMoonAz = getElement<HTMLInputElement>("slider-moon-az");
const sliderMoonPhase = getElement<HTMLInputElement>("slider-moon-phase");

const valueTemp = getElement<HTMLSpanElement>("value-temp");
const valueFeelsLike = getElement<HTMLSpanElement>("value-feels-like");
const valueHigh = getElement<HTMLSpanElement>("value-high");
const valueLow = getElement<HTMLSpanElement>("value-low");
const valueHumidity = getElement<HTMLSpanElement>("value-humidity");
const valueClouds = getElement<HTMLSpanElement>("value-clouds");
const valueWindSpeed = getElement<HTMLSpanElement>("value-wind-speed");
const valueWindDir = getElement<HTMLSpanElement>("value-wind-dir");
const valuePrecip = getElement<HTMLSpanElement>("value-precip");
const valueSunAlt = getElement<HTMLSpanElement>("value-sun-alt");
const valueSunAz = getElement<HTMLSpanElement>("value-sun-az");
const valueMoonAlt = getElement<HTMLSpanElement>("value-moon-alt");
const valueMoonAz = getElement<HTMLSpanElement>("value-moon-az");
const valueMoonPhase = getElement<HTMLSpanElement>("value-moon-phase");

let liveWeather: WeatherData | null = null;
let currentUnit: TemperatureUnit = loadStoredUnit();
let currentMode: WeatherMode = loadStoredMode();
let userPresets: ConditionPreset[] = loadStoredUserPresets();
let customConditions: CustomConditionsInput = loadStoredCustomConditions();
let selectedPresetId: string | null =
  findMatchingPreset(customConditions, getAllPresets())?.id ?? null;
let isLoading = false;
let activeRequestId = 0;
let overlayScreensMenuOpen = false;
let overlayScreensState: OverlayScreensState | null = null;

function getAllPresets(): ConditionPreset[] {
  return [...DEFAULT_SEASON_PRESETS, ...userPresets];
}

function loadStoredZip(): string | null {
  try {
    return localStorage.getItem(STORAGE_ZIP_KEY);
  } catch {
    return null;
  }
}

function saveStoredZip(zip: string): void {
  try {
    localStorage.setItem(STORAGE_ZIP_KEY, zip);
  } catch {
    // Ignore storage errors
  }
}

function loadStoredUnit(): TemperatureUnit {
  try {
    return localStorage.getItem(STORAGE_UNIT_KEY) === "C" ? "C" : "F";
  } catch {
    return "F";
  }
}

function saveStoredUnit(unit: TemperatureUnit): void {
  try {
    localStorage.setItem(STORAGE_UNIT_KEY, unit);
  } catch {
    // Ignore storage errors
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

function saveStoredMode(mode: WeatherMode): void {
  try {
    localStorage.setItem(STORAGE_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

function loadStoredCustomConditions(): CustomConditionsInput {
  try {
    const parsed = parseStoredCustomConditions(
      localStorage.getItem(STORAGE_CUSTOM_CONDITIONS_KEY),
    );
    return parsed ?? { ...DEFAULT_CUSTOM_CONDITIONS };
  } catch {
    return { ...DEFAULT_CUSTOM_CONDITIONS };
  }
}

function saveStoredCustomConditions(conditions: CustomConditionsInput): void {
  try {
    localStorage.setItem(
      STORAGE_CUSTOM_CONDITIONS_KEY,
      JSON.stringify(conditions),
    );
  } catch {
    // Ignore storage errors
  }
}

function loadStoredUserPresets(): ConditionPreset[] {
  try {
    return parseStoredUserPresets(
      localStorage.getItem(STORAGE_USER_PRESETS_KEY),
    );
  } catch {
    return [];
  }
}

function saveStoredUserPresets(presets: readonly ConditionPreset[]): void {
  try {
    localStorage.setItem(STORAGE_USER_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage errors
  }
}

function setBackgroundCategory(category: WeatherCategory | null): void {
  for (const cls of WEATHER_BG_CLASSES) {
    appBody.classList.remove(cls);
  }
  appBody.classList.add(
    category ? `weather-bg-${category}` : "weather-bg-default",
  );
}

function applySegmentedState(
  btn: HTMLButtonElement,
  active: boolean,
): void {
  const activeClasses = ["bg-sky-500", "text-slate-950"];
  const inactiveClasses = ["text-slate-300", "hover:text-white"];
  btn.setAttribute("aria-pressed", String(active));
  btn.classList.remove(...activeClasses, ...inactiveClasses);
  btn.classList.add(...(active ? activeClasses : inactiveClasses));
}

function renderUnitButtons(): void {
  applySegmentedState(unitFBtn, currentUnit === "F");
  applySegmentedState(unitCBtn, currentUnit === "C");
}

function renderModeButtons(): void {
  applySegmentedState(modeLiveBtn, currentMode === "live");
  applySegmentedState(modeCustomBtn, currentMode === "custom");
}

function renderOverlayToggle(open: boolean): void {
  overlayToggleBtn.setAttribute("aria-pressed", String(open));
  overlayToggleBtn.textContent = open ? "Overlay On" : "Overlay Off";

  overlaySplitGroup.classList.remove(
    "border-sky-400/50",
    "bg-sky-500/20",
    "border-white/10",
    "bg-white/5",
  );
  overlayToggleBtn.classList.remove("text-sky-200", "text-slate-300");
  overlayScreensBtn.classList.remove(
    "border-sky-400/30",
    "text-sky-200",
    "border-white/10",
    "text-slate-300",
  );

  if (open) {
    overlaySplitGroup.classList.add("border-sky-400/50", "bg-sky-500/20");
    overlayToggleBtn.classList.add("text-sky-200");
    overlayScreensBtn.classList.add("border-sky-400/30", "text-sky-200");
  } else {
    overlaySplitGroup.classList.add("border-white/10", "bg-white/5");
    overlayToggleBtn.classList.add("text-slate-300");
    overlayScreensBtn.classList.add("border-white/10", "text-slate-300");
  }
}

function setOverlayScreensMenuOpen(open: boolean): void {
  overlayScreensMenuOpen = open;
  overlayScreensBtn.setAttribute("aria-expanded", String(open));
  overlayScreensMenu.classList.toggle("hidden", !open);
  overlayScreensChevron.classList.toggle("rotate-180", open);
}

function applyQuickScreenButtonState(
  btn: HTMLButtonElement,
  active: boolean,
): void {
  btn.setAttribute("aria-pressed", String(active));
  btn.classList.remove(
    "border-sky-400/50",
    "bg-sky-500/20",
    "text-sky-100",
    "border-white/10",
    "bg-white/5",
    "text-slate-300",
  );
  if (active) {
    btn.classList.add("border-sky-400/50", "bg-sky-500/20", "text-sky-100");
  } else {
    btn.classList.add("border-white/10", "bg-white/5", "text-slate-300");
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

function renderOverlayScreensLayoutSvg(state: OverlayScreensState): void {
  const stageWidth = 248;
  const stageHeight = 64;
  const items = computeDisplayLayoutPreview(
    state.screens,
    stageWidth,
    stageHeight,
    4,
  );
  const selectedSet = new Set(state.selectedDisplayIds);
  const activeSet = new Set(state.activeDisplayIds);

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${stageWidth} ${stageHeight}`);
  svg.setAttribute("class", "h-16 w-full select-none");
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label", "Monitor layout selector");

  for (const item of items) {
    const screenInfo = state.screens.find((s) => s.id === item.id);
    const isSelected = selectedSet.has(item.id);
    const isActive = activeSet.has(item.id);

    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("role", "button");
    group.setAttribute("tabindex", "0");
    group.setAttribute("class", "cursor-pointer outline-none");
    group.setAttribute(
      "aria-label",
      `Toggle screen ${item.index}${screenInfo ? ` (${screenInfo.label})` : ""}`,
    );
    group.setAttribute("aria-pressed", String(isSelected));

    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(item.x));
    rect.setAttribute("y", String(item.y));
    rect.setAttribute("width", String(item.width));
    rect.setAttribute("height", String(item.height));
    rect.setAttribute("rx", "4");
    rect.setAttribute("stroke-width", isSelected ? "1.5" : "1");
    if (isActive) {
      rect.setAttribute("fill", "rgba(56, 189, 248, 0.24)");
      rect.setAttribute("stroke", "rgba(56, 189, 248, 0.85)");
    } else if (isSelected) {
      rect.setAttribute("fill", "rgba(56, 189, 248, 0.12)");
      rect.setAttribute("stroke", "rgba(56, 189, 248, 0.45)");
    } else {
      rect.setAttribute("fill", "rgba(255, 255, 255, 0.04)");
      rect.setAttribute("stroke", "rgba(255, 255, 255, 0.18)");
    }

    const label = document.createElementNS(SVG_NS, "text");
    label.setAttribute("x", String(item.x + item.width / 2));
    label.setAttribute("y", String(item.y + item.height / 2 + 4));
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("font-size", "11");
    label.setAttribute("font-weight", "600");
    label.setAttribute(
      "fill",
      isSelected ? "#e0f2fe" : "rgba(148, 163, 184, 0.9)",
    );
    label.textContent = String(item.index);

    group.append(rect, label);

    if (item.isPrimary) {
      const dot = document.createElementNS(SVG_NS, "circle");
      dot.setAttribute("cx", String(item.x + item.width - 5));
      dot.setAttribute("cy", String(item.y + 5));
      dot.setAttribute("r", "2");
      dot.setAttribute("fill", isSelected ? "#38bdf8" : "#94a3b8");
      group.appendChild(dot);
    }

    const handleToggle = (): void => {
      void window.snowglobe?.toggleOverlayScreen?.(item.id).then((next) => {
        renderOverlayScreensState(next);
      });
    };

    group.addEventListener("click", handleToggle);
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        handleToggle();
      }
    });

    svg.appendChild(group);
  }

  overlayScreensLayout.replaceChildren(svg);
}

function renderOverlayScreensState(state: OverlayScreensState): void {
  overlayScreensState = state;
  renderOverlayToggle(state.open);

  const countBadge = formatScreensButtonCount(state);
  if (countBadge) {
    overlayScreensBtnCount.textContent = countBadge;
    overlayScreensBtnCount.classList.remove("hidden");
  } else {
    overlayScreensBtnCount.textContent = "";
    overlayScreensBtnCount.classList.add("hidden");
  }

  overlayScreensSummary.textContent = formatScreenSummary(state);

  overlayScreensStatusPill.textContent = state.open ? "Active" : "Off";
  overlayScreensStatusPill.classList.remove(
    "border-sky-400/40",
    "bg-sky-400/15",
    "text-sky-200",
    "border-white/10",
    "bg-white/5",
    "text-slate-300",
  );
  if (state.open) {
    overlayScreensStatusPill.classList.add(
      "border-sky-400/40",
      "bg-sky-400/15",
      "text-sky-200",
    );
  } else {
    overlayScreensStatusPill.classList.add(
      "border-white/10",
      "bg-white/5",
      "text-slate-300",
    );
  }

  applyQuickScreenButtonState(
    overlayScreensAllBtn,
    state.selectionMode === "all",
  );
  applyQuickScreenButtonState(
    overlayScreensPrimaryBtn,
    state.selectionMode === "primary",
  );

  if (state.screens.length > 1) {
    overlayScreensLayoutWrap.classList.remove("hidden");
    renderOverlayScreensLayoutSvg(state);
  } else {
    overlayScreensLayoutWrap.classList.add("hidden");
    overlayScreensLayout.replaceChildren();
  }

  const selectedSet = new Set(state.selectedDisplayIds);
  const activeSet = new Set(state.activeDisplayIds);
  overlayScreensList.replaceChildren();

  if (state.screens.length === 0) {
    const emptyMsg = document.createElement("p");
    emptyMsg.className = "px-1 py-2 text-center text-xs text-slate-400";
    emptyMsg.textContent = "No displays detected.";
    overlayScreensList.appendChild(emptyMsg);
    return;
  }

  for (const screenInfo of state.screens) {
    const isSelected = selectedSet.has(screenInfo.id);
    const isActive = activeSet.has(screenInfo.id);

    const row = document.createElement("button");
    row.type = "button";
    row.setAttribute("role", "checkbox");
    row.setAttribute("aria-checked", String(isSelected));
    row.className = isSelected
      ? "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-sky-400/40 bg-sky-500/10 px-2.5 py-2 text-left transition hover:border-sky-400/60 hover:bg-sky-500/15"
      : "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-slate-950/40 px-2.5 py-2 text-left transition hover:border-white/25 hover:bg-white/[0.06]";

    const checkbox = document.createElement("span");
    checkbox.setAttribute("aria-hidden", "true");
    checkbox.className = isSelected
      ? "flex h-4 w-4 shrink-0 items-center justify-center rounded border border-sky-400 bg-sky-500 text-slate-950"
      : "flex h-4 w-4 shrink-0 items-center justify-center rounded border border-white/25 bg-slate-900/80";
    if (isSelected) {
      checkbox.innerHTML = `<svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
    }

    const body = document.createElement("span");
    body.className = "min-w-0 flex-1";

    const titleRow = document.createElement("span");
    titleRow.className = "flex items-center gap-1.5";

    const indexPill = document.createElement("span");
    indexPill.className = isSelected
      ? "inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-sky-400/20 px-1 text-[10px] font-semibold tabular-nums text-sky-200"
      : "inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-white/10 px-1 text-[10px] font-semibold tabular-nums text-slate-400";
    indexPill.textContent = String(screenInfo.index);

    const nameEl = document.createElement("span");
    nameEl.className = "truncate text-xs font-medium text-white";
    nameEl.textContent = screenInfo.label;

    titleRow.append(indexPill, nameEl);

    if (screenInfo.isPrimary) {
      const primaryBadge = document.createElement("span");
      primaryBadge.className =
        "shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-300";
      primaryBadge.textContent = "Primary";
      titleRow.appendChild(primaryBadge);
    }

    const meta = document.createElement("span");
    meta.className = "mt-0.5 block text-[11px] tabular-nums text-slate-400";
    meta.textContent = `${screenInfo.pixelWidth} × ${screenInfo.pixelHeight}`;

    body.append(titleRow, meta);

    const statusDot = document.createElement("span");
    statusDot.setAttribute("aria-hidden", "true");
    statusDot.className = isActive
      ? "h-2 w-2 shrink-0 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]"
      : isSelected
        ? "h-2 w-2 shrink-0 rounded-full bg-sky-400/35"
        : "h-2 w-2 shrink-0 rounded-full bg-white/10";

    row.append(checkbox, body, statusDot);
    row.addEventListener("click", () => {
      void window.snowglobe
        ?.toggleOverlayScreen?.(screenInfo.id)
        .then((next) => {
          renderOverlayScreensState(next);
        });
    });

    overlayScreensList.appendChild(row);
  }
}

/** Pushes the active dashboard weather state to the desktop overlay over IPC. */
function pushWeatherToOverlay(
  weather: WeatherData | null,
  mode: WeatherMode = currentMode,
): void {
  window.snowglobe?.pushOverlayWeather?.({
    mode,
    weather,
    zip:
      mode === "live"
        ? weather?.location.zip || zipInput.value.trim() || loadStoredZip()
        : null,
  });
}

function renderDayNightButtons(): void {
  applySegmentedState(customDayBtn, customConditions.isDay);
  applySegmentedState(customNightBtn, !customConditions.isDay);
}

function setError(message: string | null): void {
  if (!message) {
    errorBanner.textContent = "";
    errorBanner.classList.add("hidden");
    return;
  }
  errorBanner.textContent = message;
  errorBanner.classList.remove("hidden");
}

function setPresetFeedback(
  message: string | null,
  tone: "info" | "error" = "info",
): void {
  if (!message) {
    presetFeedback.textContent = "";
    presetFeedback.classList.add("hidden");
    presetFeedback.classList.remove("text-rose-300", "text-sky-300");
    return;
  }
  presetFeedback.textContent = message;
  presetFeedback.classList.remove("hidden", "text-rose-300", "text-sky-300");
  presetFeedback.classList.add(
    tone === "error" ? "text-rose-300" : "text-sky-300",
  );
}

function setLoading(loading: boolean): void {
  isLoading = loading;
  zipSubmit.disabled = loading;
  refreshBtn.disabled = loading;
  zipSubmit.textContent = loading ? "Loading…" : "Check";

  if (loading && currentMode === "live") {
    refreshIcon.classList.add("animate-spin");
    if (!liveWeather) {
      emptyState.classList.add("hidden");
      weatherCard.classList.add("hidden");
      loadingState.classList.remove("hidden");
    }
  } else {
    refreshIcon.classList.remove("animate-spin");
    loadingState.classList.add("hidden");
  }
}

function applyHorizonBadge(
  badge: HTMLSpanElement,
  isAboveHorizon: boolean,
  aboveClasses: readonly string[],
): void {
  const belowClasses = ["border-white/10", "bg-white/5", "text-slate-400"];
  badge.textContent = isAboveHorizon ? "Above horizon" : "Below horizon";
  badge.classList.remove(
    "border-amber-400/30",
    "bg-amber-400/10",
    "text-amber-200",
    "border-indigo-300/30",
    "bg-indigo-400/15",
    "text-indigo-200",
    ...belowClasses,
  );
  badge.classList.add(...(isAboveHorizon ? aboveClasses : belowClasses));
}

/**
 * Updates the sky diagram SVG, Sun/Moon status badges, and rise/set rows.
 * Hides rise/set rows in custom mode since simulated inputs have no geographic location.
 */
function renderAstronomy(data: WeatherData, isCustom: boolean): void {
  const { astronomy, current } = data;
  const { sun, moon } = astronomy;
  const tz = isCustom ? undefined : current.timezone;

  skyDiagramEl.innerHTML = renderSkyDiagramSvg(astronomy);

  applyHorizonBadge(sunStatusBadgeEl, sun.isAboveHorizon, [
    "border-amber-400/30",
    "bg-amber-400/10",
    "text-amber-200",
  ]);
  sunAltitudeEl.textContent = formatAltitude(sun.altitudeDeg);
  sunAzimuthEl.textContent = formatAzimuth(sun.azimuthDeg, sun.azimuthCompass);

  if (isCustom) {
    sunTimesRowEl.classList.add("hidden");
    sunTimesRowEl.classList.remove("flex");
  } else {
    sunTimesRowEl.classList.remove("hidden");
    sunTimesRowEl.classList.add("flex");
    if (sun.alwaysUp) {
      sunSunriseEl.textContent = "Always up";
      sunSunsetEl.textContent = "—";
    } else if (sun.alwaysDown) {
      sunSunriseEl.textContent = "Always down";
      sunSunsetEl.textContent = "—";
    } else {
      sunSunriseEl.textContent = formatCelestialTime(sun.sunrise, tz);
      sunSunsetEl.textContent = formatCelestialTime(sun.sunset, tz);
    }
  }

  moonPhaseIconEl.innerHTML = renderMoonPhaseSvg(
    moon.illuminationFraction,
    moon.waxing,
    24,
  );
  const illumPercent = Math.round(moon.illuminationFraction * 100);
  moonPhaseLabelEl.textContent = `${moon.phaseLabel} · ${illumPercent}%`;

  applyHorizonBadge(moonStatusBadgeEl, moon.isAboveHorizon, [
    "border-indigo-300/30",
    "bg-indigo-400/15",
    "text-indigo-200",
  ]);
  moonAltitudeEl.textContent = formatAltitude(moon.altitudeDeg);
  moonAzimuthEl.textContent = formatAzimuth(
    moon.azimuthDeg,
    moon.azimuthCompass,
  );

  if (isCustom) {
    moonTimesRowEl.classList.add("hidden");
    moonTimesRowEl.classList.remove("flex");
  } else {
    moonTimesRowEl.classList.remove("hidden");
    moonTimesRowEl.classList.add("flex");
    if (moon.alwaysUp) {
      moonRiseEl.textContent = "Always up";
      moonSetEl.textContent = "—";
    } else if (moon.alwaysDown) {
      moonRiseEl.textContent = "Always down";
      moonSetEl.textContent = "—";
    } else {
      moonRiseEl.textContent = formatCelestialTime(moon.moonrise, tz);
      moonSetEl.textContent = formatCelestialTime(moon.moonset, tz);
    }
  }
}

/** Populates the weather card, theme background, and astronomy panel, then mirrors state to the overlay. */
function renderWeather(data: WeatherData, isCustom: boolean): void {
  const { location, current } = data;
  const unitLabel = `°${currentUnit}`;

  locationNameEl.textContent = isCustom
    ? location.city
    : formatLocationTitle(location.city, location.state, location.zip);
  observationTimeEl.textContent = isCustom
    ? "Simulated conditions · No API request"
    : formatObservationTime(current.observedAt, current.timezoneAbbreviation);

  tempValueEl.textContent = String(
    formatTemp(current.temperatureF, currentUnit),
  );
  tempUnitEl.textContent = unitLabel;
  conditionLabelEl.textContent = current.conditionLabel;
  tempSummaryEl.textContent = formatTempSummary(
    current.feelsLikeF,
    current.highF,
    current.lowF,
    currentUnit,
  );

  weatherIconEl.innerHTML = WEATHER_ICONS[current.category];

  metricHumidityEl.textContent = `${Math.round(current.humidityPercent)}%`;
  metricWindEl.textContent = formatWind(
    current.windSpeedMph,
    current.windCompass,
    currentUnit,
  );
  metricCloudsEl.textContent = `${Math.round(current.cloudCoverPercent)}%`;
  metricPrecipEl.textContent = formatPrecip(
    current.precipitationInches,
    currentUnit,
  );

  renderAstronomy(data, isCustom);

  setBackgroundCategory(current.category);

  emptyState.classList.add("hidden");
  loadingState.classList.add("hidden");
  weatherCard.classList.remove("hidden");

  pushWeatherToOverlay(data, isCustom ? "custom" : "live");
}

/**
 * Returns the preset matching `customConditions`, preferring `selectedPresetId` when its
 * conditions still match and otherwise scanning all presets by value equality.
 */
function getActivePreset(): ConditionPreset | null {
  const all = getAllPresets();
  if (selectedPresetId) {
    const selected = all.find((preset) => preset.id === selectedPresetId);
    if (selected && conditionsEqual(customConditions, selected.conditions)) {
      return selected;
    }
  }
  const matched = findMatchingPreset(customConditions, all);
  selectedPresetId = matched?.id ?? null;
  return matched;
}

function formatSliderWindSpeed(mph: number): string {
  if (currentUnit === "C") {
    return `${Math.round(mph * 1.60934)} km/h`;
  }
  return `${Math.round(mph)} mph`;
}

function renderCustomReadouts(): void {
  const unitSuffix = `°${currentUnit}`;
  valueTemp.textContent = `${formatTemp(customConditions.temperatureF, currentUnit)}${unitSuffix}`;
  valueFeelsLike.textContent = `${formatTemp(customConditions.feelsLikeF, currentUnit)}${unitSuffix}`;
  valueHigh.textContent = `${formatTemp(customConditions.highF, currentUnit)}${unitSuffix}`;
  valueLow.textContent = `${formatTemp(customConditions.lowF, currentUnit)}${unitSuffix}`;
  valueHumidity.textContent = `${Math.round(customConditions.humidityPercent)}%`;
  valueClouds.textContent = `${Math.round(customConditions.cloudCoverPercent)}%`;
  valueWindSpeed.textContent = formatSliderWindSpeed(
    customConditions.windSpeedMph,
  );
  valueWindDir.textContent = `${Math.round(customConditions.windDirectionDeg)}° ${degreesToCompass(customConditions.windDirectionDeg)}`;
  valuePrecip.textContent = formatPrecip(
    customConditions.precipitationInches,
    currentUnit,
  );
  valueSunAlt.textContent = `${Math.round(customConditions.sunAltitudeDeg)}°`;
  valueSunAz.textContent = `${Math.round(customConditions.sunAzimuthDeg)}° ${degreesToCompass(customConditions.sunAzimuthDeg)}`;
  valueMoonAlt.textContent = `${Math.round(customConditions.moonAltitudeDeg)}°`;
  valueMoonAz.textContent = `${Math.round(customConditions.moonAzimuthDeg)}° ${degreesToCompass(customConditions.moonAzimuthDeg)}`;
  const customMoonIllum = Math.round(
    moonPhaseToIllumination(customConditions.moonPhase) * 100,
  );
  valueMoonPhase.textContent = `${describeMoonPhase(customConditions.moonPhase)} · ${customMoonIllum}%`;
}

function syncCustomInputsFromState(): void {
  customWeatherCodeSelect.value = String(customConditions.weatherCode);
  sliderTemp.value = String(customConditions.temperatureF);
  sliderFeelsLike.value = String(customConditions.feelsLikeF);
  sliderHigh.value = String(customConditions.highF);
  sliderLow.value = String(customConditions.lowF);
  sliderHumidity.value = String(customConditions.humidityPercent);
  sliderClouds.value = String(customConditions.cloudCoverPercent);
  sliderWindSpeed.value = String(customConditions.windSpeedMph);
  sliderWindDir.value = String(customConditions.windDirectionDeg);
  sliderPrecip.value = customConditions.precipitationInches.toFixed(2);
  sliderSunAlt.value = String(customConditions.sunAltitudeDeg);
  sliderSunAz.value = String(customConditions.sunAzimuthDeg);
  sliderMoonAlt.value = String(customConditions.moonAltitudeDeg);
  sliderMoonAz.value = String(customConditions.moonAzimuthDeg);
  sliderMoonPhase.value = customConditions.moonPhase.toFixed(2);
  renderDayNightButtons();
  renderCustomReadouts();
}

function renderPresetsList(): void {
  const activePreset = getActivePreset();
  const activeId = activePreset?.id ?? null;

  seasonPresetsList.replaceChildren();
  for (const preset of DEFAULT_SEASON_PRESETS) {
    const isActive = preset.id === activeId;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(isActive));
    btn.className = isActive
      ? "flex cursor-pointer flex-col items-start rounded-xl border border-sky-400/60 bg-sky-400/15 px-3 py-2 text-left transition"
      : "flex cursor-pointer flex-col items-start rounded-xl border border-white/10 bg-slate-950/35 px-3 py-2 text-left transition hover:border-white/25 hover:bg-white/[0.08]";

    if (preset.season) {
      const seasonMeta = SEASON_LABELS[preset.season];
      const tag = document.createElement("span");
      tag.className = `text-[10px] font-semibold uppercase tracking-wider ${seasonMeta.accent}`;
      tag.textContent = seasonMeta.label;
      btn.appendChild(tag);
    }

    const title = document.createElement("span");
    title.className = "mt-0.5 text-xs font-medium text-white";
    title.textContent = preset.name;
    btn.appendChild(title);

    btn.addEventListener("click", () => {
      applyPreset(preset);
    });

    seasonPresetsList.appendChild(btn);
  }

  savedPresetsList.replaceChildren();
  if (userPresets.length === 0) {
    savedPresetsList.classList.add("hidden");
    savedPresetsList.classList.remove("flex");
    savedPresetsEmpty.classList.remove("hidden");
  } else {
    savedPresetsList.classList.remove("hidden");
    savedPresetsList.classList.add("flex");
    savedPresetsEmpty.classList.add("hidden");

    for (const preset of userPresets) {
      const isActive = preset.id === activeId;
      const chip = document.createElement("div");
      chip.className = isActive
        ? "inline-flex items-center overflow-hidden rounded-full border border-sky-400/60 bg-sky-400/15 text-xs text-white"
        : "inline-flex items-center overflow-hidden rounded-full border border-white/10 bg-slate-950/40 text-xs text-slate-200 transition hover:border-white/25";

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.setAttribute("aria-pressed", String(isActive));
      selectBtn.className =
        "cursor-pointer py-1 pl-3 pr-2 font-medium transition hover:text-white";
      selectBtn.textContent = preset.name;
      selectBtn.addEventListener("click", () => {
        applyPreset(preset);
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.setAttribute("aria-label", `Delete preset ${preset.name}`);
      deleteBtn.title = `Delete ${preset.name}`;
      deleteBtn.className =
        "cursor-pointer border-l border-white/10 px-2 py-1 text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-200";
      deleteBtn.textContent = "×";
      deleteBtn.addEventListener("click", () => {
        handleDeletePreset(preset);
      });

      chip.append(selectBtn, deleteBtn);
      savedPresetsList.appendChild(chip);
    }
  }

  copyFromLiveBtn.classList.toggle("hidden", liveWeather === null);
}

function renderCustomView(): void {
  const activePreset = getActivePreset();
  const weatherData = buildCustomWeatherData(
    customConditions,
    activePreset?.name ?? null,
  );
  renderWeather(weatherData, true);
  renderCustomReadouts();
  renderPresetsList();
}

function applyPreset(preset: ConditionPreset): void {
  customConditions = { ...preset.conditions };
  selectedPresetId = preset.id;
  saveStoredCustomConditions(customConditions);
  setPresetFeedback(null);
  syncCustomInputsFromState();
  renderCustomView();
}

function handleDeletePreset(preset: ConditionPreset): void {
  userPresets = deleteUserPreset(userPresets, preset.id);
  saveStoredUserPresets(userPresets);
  if (selectedPresetId === preset.id) {
    selectedPresetId = null;
  }
  setPresetFeedback(`Deleted preset "${preset.name}".`);
  renderCustomView();
}

function updateCustomConditions(patch: Partial<CustomConditionsInput>): void {
  customConditions = {
    ...customConditions,
    ...patch,
  };
  saveStoredCustomConditions(customConditions);
  setPresetFeedback(null);
  renderDayNightButtons();
  renderCustomView();
}

/** Applies `MEASUREMENT_BOUNDS` to the 14 custom sliders, populates WMO options, and binds preset handlers. */
function initCustomControls(): void {
  const sliderConfigs: Array<
    [HTMLInputElement, Exclude<keyof CustomConditionsInput, "weatherCode" | "isDay">]
  > = [
    [sliderTemp, "temperatureF"],
    [sliderFeelsLike, "feelsLikeF"],
    [sliderHigh, "highF"],
    [sliderLow, "lowF"],
    [sliderHumidity, "humidityPercent"],
    [sliderClouds, "cloudCoverPercent"],
    [sliderWindSpeed, "windSpeedMph"],
    [sliderWindDir, "windDirectionDeg"],
    [sliderPrecip, "precipitationInches"],
    [sliderSunAlt, "sunAltitudeDeg"],
    [sliderSunAz, "sunAzimuthDeg"],
    [sliderMoonAlt, "moonAltitudeDeg"],
    [sliderMoonAz, "moonAzimuthDeg"],
    [sliderMoonPhase, "moonPhase"],
  ];

  for (const [input, key] of sliderConfigs) {
    const bounds = MEASUREMENT_BOUNDS[key];
    input.min = String(bounds.min);
    input.max = String(bounds.max);
    input.step = String(bounds.step);
    input.addEventListener("input", () => {
      const parsed = Number.parseFloat(input.value);
      if (Number.isFinite(parsed)) {
        updateCustomConditions({ [key]: parsed });
      }
    });
  }

  customWeatherCodeSelect.replaceChildren();
  for (const option of WMO_CONDITION_OPTIONS) {
    const opt = document.createElement("option");
    opt.value = String(option.code);
    opt.textContent = option.label;
    customWeatherCodeSelect.appendChild(opt);
  }

  customWeatherCodeSelect.addEventListener("change", () => {
    const code = Number.parseInt(customWeatherCodeSelect.value, 10);
    if (Number.isFinite(code)) {
      updateCustomConditions({ weatherCode: code });
    }
  });

  customDayBtn.addEventListener("click", () => {
    if (!customConditions.isDay) {
      updateCustomConditions({ isDay: true });
    }
  });

  customNightBtn.addEventListener("click", () => {
    if (customConditions.isDay) {
      updateCustomConditions({ isDay: false });
    }
  });

  savePresetForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const result = saveUserPreset(
      userPresets,
      presetNameInput.value,
      customConditions,
    );
    if (!result.ok) {
      setPresetFeedback(result.error, "error");
      presetNameInput.focus();
      return;
    }

    userPresets = result.presets;
    selectedPresetId = result.saved.id;
    saveStoredUserPresets(userPresets);
    presetNameInput.value = "";
    setPresetFeedback(
      result.updated
        ? `Updated preset "${result.saved.name}".`
        : `Saved preset "${result.saved.name}".`,
    );
    renderCustomView();
  });

  presetNameInput.addEventListener("input", () => {
    if (!presetFeedback.classList.contains("hidden")) {
      setPresetFeedback(null);
    }
  });

  copyFromLiveBtn.addEventListener("click", () => {
    if (!liveWeather) {
      return;
    }
    customConditions = extractCustomConditionsFromWeather(liveWeather);
    selectedPresetId = null;
    saveStoredCustomConditions(customConditions);
    syncCustomInputsFromState();
    renderCustomView();
    setPresetFeedback(
      `Copied live measurements from ${liveWeather.location.city}.`,
    );
  });

  syncCustomInputsFromState();
}

/**
 * Fetches live weather for `rawZip` via IPC. Uses a monotonic `activeRequestId` to discard
 * stale responses if the user submits another ZIP or switches to custom mode mid-flight.
 */
async function loadWeather(rawZip: string): Promise<void> {
  const trimmed = rawZip.trim();
  if (!trimmed) {
    setError("Please enter a 5-digit US ZIP code.");
    zipInput.focus();
    return;
  }

  const requestId = ++activeRequestId;
  setError(null);
  setLoading(true);

  try {
    const result = await window.snowglobe.getWeatherByZip(trimmed);
    if (requestId !== activeRequestId || currentMode !== "live") {
      return;
    }

    if (!result.ok) {
      setError(result.error);
      if (!liveWeather) {
        emptyState.classList.remove("hidden");
      }
      return;
    }

    liveWeather = result.data;
    zipInput.value = result.data.location.zip;
    saveStoredZip(result.data.location.zip);
    renderWeather(result.data, false);
  } catch {
    if (requestId !== activeRequestId || currentMode !== "live") {
      return;
    }
    setError("Something went wrong while fetching weather data.");
    if (!liveWeather) {
      emptyState.classList.remove("hidden");
    }
  } finally {
    if (requestId === activeRequestId) {
      setLoading(false);
    }
  }
}

/**
 * Switches between `"live"` and `"custom"` modes, updating persisted state and visible panels.
 * Invalidates in-flight live requests when entering custom mode and auto-loads cached or
 * stored ZIP weather when returning to live mode.
 */
function applyMode(mode: WeatherMode, fetchIfNeeded = true): void {
  currentMode = mode;
  saveStoredMode(mode);
  renderModeButtons();

  if (mode === "custom") {
    activeRequestId += 1;
    setLoading(false);
    setError(null);

    headerSubtitle.textContent = "Custom simulated conditions";
    appFooter.textContent =
      "Custom conditions mode · Local simulation (no API requests)";
    zipForm.classList.add("hidden");
    zipForm.classList.remove("flex");
    emptyState.classList.add("hidden");
    loadingState.classList.add("hidden");
    refreshBtn.classList.add("hidden");
    refreshBtn.classList.remove("inline-flex");
    customModeBadge.classList.remove("hidden");
    customPanel.classList.remove("hidden");

    syncCustomInputsFromState();
    renderCustomView();
    return;
  }

  headerSubtitle.textContent = "Local conditions by ZIP code";
  appFooter.textContent =
    "Weather data provided by Open-Meteo · No API key required";
  zipForm.classList.remove("hidden");
  zipForm.classList.add("flex");
  refreshBtn.classList.remove("hidden");
  refreshBtn.classList.add("inline-flex");
  customModeBadge.classList.add("hidden");
  customPanel.classList.add("hidden");
  setPresetFeedback(null);

  if (liveWeather) {
    renderWeather(liveWeather, false);
    return;
  }

  const candidateZip = zipInput.value.trim() || loadStoredZip();
  if (candidateZip && fetchIfNeeded) {
    zipInput.value = candidateZip;
    void loadWeather(candidateZip);
    return;
  }

  weatherCard.classList.add("hidden");
  loadingState.classList.add("hidden");
  emptyState.classList.remove("hidden");
  setBackgroundCategory(null);
  pushWeatherToOverlay(null, "live");
  zipInput.focus();
}

zipForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (isLoading || currentMode !== "live") {
    return;
  }
  void loadWeather(zipInput.value);
});

refreshBtn.addEventListener("click", () => {
  if (isLoading || currentMode !== "live" || !liveWeather) {
    return;
  }
  void loadWeather(liveWeather.location.zip);
});

modeLiveBtn.addEventListener("click", () => {
  if (currentMode !== "live") {
    applyMode("live");
  }
});

modeCustomBtn.addEventListener("click", () => {
  if (currentMode !== "custom") {
    applyMode("custom");
  }
});

const setUnit = (unit: TemperatureUnit): void => {
  if (currentUnit === unit) {
    return;
  }
  currentUnit = unit;
  saveStoredUnit(unit);
  renderUnitButtons();
  if (currentMode === "custom") {
    renderCustomView();
  } else if (liveWeather) {
    renderWeather(liveWeather, false);
  }
};

unitFBtn.addEventListener("click", () => setUnit("F"));
unitCBtn.addEventListener("click", () => setUnit("C"));

document.querySelectorAll<HTMLButtonElement>("[data-sample-zip]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const sampleZip = btn.dataset.sampleZip;
    if (sampleZip) {
      zipInput.value = sampleZip;
      void loadWeather(sampleZip);
    }
  });
});

/** Recomputes Sun/Moon positions every minute for the active live location without refetching weather. */
async function refreshLiveCelestialPosition(): Promise<void> {
  if (currentMode !== "live" || isLoading || !liveWeather) {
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
    liveWeather = {
      ...liveWeather,
      astronomy,
    };
    renderAstronomy(liveWeather, false);
    pushWeatherToOverlay(liveWeather, "live");
  } catch {
    // Keep last computed celestial positions on transient IPC failure
  }
}

overlayToggleBtn.addEventListener("click", () => {
  void window.snowglobe?.toggleOverlay?.().then((open) => {
    renderOverlayToggle(open);
    if (overlayScreensState) {
      void window.snowglobe?.getOverlayScreensState?.().then((state) => {
        renderOverlayScreensState(state);
      });
    }
  });
});

overlayScreensBtn.addEventListener("click", () => {
  const nextOpen = !overlayScreensMenuOpen;
  setOverlayScreensMenuOpen(nextOpen);
  if (nextOpen) {
    void window.snowglobe?.getOverlayScreensState?.().then((state) => {
      renderOverlayScreensState(state);
    });
  }
});

overlayScreensAllBtn.addEventListener("click", () => {
  void window.snowglobe
    ?.setOverlayScreenSelection?.({ mode: "all", displayIds: [] })
    .then((state) => {
      renderOverlayScreensState(state);
    });
});

overlayScreensPrimaryBtn.addEventListener("click", () => {
  void window.snowglobe
    ?.setOverlayScreenSelection?.({ mode: "primary", displayIds: [] })
    .then((state) => {
      renderOverlayScreensState(state);
    });
});

document.addEventListener("click", (event) => {
  if (
    overlayScreensMenuOpen &&
    event.target instanceof Node &&
    !overlayControls.contains(event.target)
  ) {
    setOverlayScreensMenuOpen(false);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && overlayScreensMenuOpen) {
    setOverlayScreensMenuOpen(false);
    overlayScreensBtn.focus();
  }
});

quitAppBtn.addEventListener("click", () => {
  window.snowglobe?.quitApp?.();
});

window.snowglobe?.onOverlayStateChanged?.((open) => {
  renderOverlayToggle(open);
});

window.snowglobe?.onOverlayScreensChanged?.((state) => {
  renderOverlayScreensState(state);
});

void window.snowglobe?.getOverlayScreensState?.().then((state) => {
  renderOverlayScreensState(state);
});

void window.snowglobe?.getOverlayState?.().then((open) => {
  renderOverlayToggle(open);
});

initCustomControls();
renderUnitButtons();

const savedZip = loadStoredZip();
if (savedZip) {
  zipInput.value = savedZip;
}

applyMode(currentMode);

window.setInterval(() => {
  void refreshLiveCelestialPosition();
}, 60_000);
