import type {
  TemperatureUnit,
  WeatherCategory,
  WeatherData,
} from "./types.js";

const STORAGE_ZIP_KEY = "snowglobe:lastZip";
const STORAGE_UNIT_KEY = "snowglobe:unit";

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
const zipForm = getElement<HTMLFormElement>("zip-form");
const zipInput = getElement<HTMLInputElement>("zip-input");
const zipSubmit = getElement<HTMLButtonElement>("zip-submit");
const unitFBtn = getElement<HTMLButtonElement>("unit-f-btn");
const unitCBtn = getElement<HTMLButtonElement>("unit-c-btn");
const errorBanner = getElement<HTMLDivElement>("error-banner");
const emptyState = getElement<HTMLElement>("empty-state");
const loadingState = getElement<HTMLElement>("loading-state");
const weatherCard = getElement<HTMLElement>("weather-card");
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

let currentWeather: WeatherData | null = null;
let currentUnit: TemperatureUnit = loadStoredUnit();
let isLoading = false;
let activeRequestId = 0;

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

function formatTemp(tempF: number, unit: TemperatureUnit): number {
  const value = unit === "C" ? ((tempF - 32) * 5) / 9 : tempF;
  return Math.round(value);
}

function formatWind(mph: number, compass: string, unit: TemperatureUnit): string {
  if (unit === "C") {
    const kmh = Math.round(mph * 1.60934);
    return `${kmh} km/h ${compass}`;
  }
  return `${Math.round(mph)} mph ${compass}`;
}

function formatPrecip(inches: number, unit: TemperatureUnit): string {
  if (unit === "C") {
    const mm = inches * 25.4;
    return `${mm.toFixed(1)} mm`;
  }
  return `${inches.toFixed(2)} in`;
}

function formatObservationTime(isoLocal: string, tzAbbrev: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(isoLocal);
  if (!match) {
    return `Observed ${isoLocal}${tzAbbrev ? ` ${tzAbbrev}` : ""}`;
  }

  const hour24 = Number.parseInt(match[4] ?? "0", 10);
  const minute = match[5] ?? "00";
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  return `As of ${hour12}:${minute} ${period}${tzAbbrev ? ` ${tzAbbrev}` : ""}`;
}

function setBackgroundCategory(category: WeatherCategory | null): void {
  for (const cls of WEATHER_BG_CLASSES) {
    appBody.classList.remove(cls);
  }
  appBody.classList.add(category ? `weather-bg-${category}` : "weather-bg-default");
}

function renderUnitButtons(): void {
  const activeClasses = ["bg-sky-500", "text-slate-950"];
  const inactiveClasses = ["text-slate-300", "hover:text-white"];

  const apply = (btn: HTMLButtonElement, active: boolean): void => {
    btn.setAttribute("aria-pressed", String(active));
    btn.classList.remove(...activeClasses, ...inactiveClasses);
    btn.classList.add(...(active ? activeClasses : inactiveClasses));
  };

  apply(unitFBtn, currentUnit === "F");
  apply(unitCBtn, currentUnit === "C");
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

function setLoading(loading: boolean): void {
  isLoading = loading;
  zipSubmit.disabled = loading;
  refreshBtn.disabled = loading;
  zipSubmit.textContent = loading ? "Loading…" : "Check";

  if (loading) {
    refreshIcon.classList.add("animate-spin");
    if (!currentWeather) {
      emptyState.classList.add("hidden");
      weatherCard.classList.add("hidden");
      loadingState.classList.remove("hidden");
    }
  } else {
    refreshIcon.classList.remove("animate-spin");
    loadingState.classList.add("hidden");
  }
}

function renderWeather(data: WeatherData): void {
  const { location, current } = data;
  const unitLabel = `°${currentUnit}`;

  const placeText = location.state
    ? `${location.city}, ${location.state} ${location.zip}`
    : `${location.city} ${location.zip}`;

  locationNameEl.textContent = placeText;
  observationTimeEl.textContent = formatObservationTime(
    current.observedAt,
    current.timezoneAbbreviation,
  );

  tempValueEl.textContent = String(formatTemp(current.temperatureF, currentUnit));
  tempUnitEl.textContent = unitLabel;
  conditionLabelEl.textContent = current.conditionLabel;

  const summaryParts = [
    `Feels like ${formatTemp(current.feelsLikeF, currentUnit)}°`,
  ];
  if (current.highF !== null && current.lowF !== null) {
    summaryParts.push(
      `H: ${formatTemp(current.highF, currentUnit)}°  L: ${formatTemp(current.lowF, currentUnit)}°`,
    );
  }
  tempSummaryEl.textContent = summaryParts.join("  ·  ");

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

  setBackgroundCategory(current.category);

  emptyState.classList.add("hidden");
  loadingState.classList.add("hidden");
  weatherCard.classList.remove("hidden");
}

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
    if (requestId !== activeRequestId) {
      return;
    }

    if (!result.ok) {
      setError(result.error);
      if (!currentWeather) {
        emptyState.classList.remove("hidden");
      }
      return;
    }

    currentWeather = result.data;
    zipInput.value = result.data.location.zip;
    saveStoredZip(result.data.location.zip);
    renderWeather(result.data);
  } catch {
    if (requestId !== activeRequestId) {
      return;
    }
    setError("Something went wrong while fetching weather data.");
    if (!currentWeather) {
      emptyState.classList.remove("hidden");
    }
  } finally {
    if (requestId === activeRequestId) {
      setLoading(false);
    }
  }
}

zipForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (isLoading) {
    return;
  }
  void loadWeather(zipInput.value);
});

refreshBtn.addEventListener("click", () => {
  if (isLoading || !currentWeather) {
    return;
  }
  void loadWeather(currentWeather.location.zip);
});

const setUnit = (unit: TemperatureUnit): void => {
  if (currentUnit === unit) {
    return;
  }
  currentUnit = unit;
  saveStoredUnit(unit);
  renderUnitButtons();
  if (currentWeather) {
    renderWeather(currentWeather);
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

renderUnitButtons();

const savedZip = loadStoredZip();
if (savedZip) {
  zipInput.value = savedZip;
  void loadWeather(savedZip);
} else {
  zipInput.focus();
}
