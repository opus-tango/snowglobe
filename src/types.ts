export type TemperatureUnit = "F" | "C";

export type WeatherMode = "live" | "custom";

export type SeasonTag = "spring" | "summer" | "autumn" | "winter";

export type WeatherCategory =
  | "clear-day"
  | "clear-night"
  | "partly-cloudy-day"
  | "partly-cloudy-night"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "thunderstorm";

export interface SkyPoint {
  azimuthDeg: number;
  altitudeDeg: number;
}

export interface SunData {
  azimuthDeg: number;
  azimuthCompass: string;
  altitudeDeg: number;
  isAboveHorizon: boolean;
  sunrise: string | null;
  sunset: string | null;
  solarNoon: string | null;
  alwaysUp: boolean;
  alwaysDown: boolean;
  path: SkyPoint[];
}

export interface MoonData {
  azimuthDeg: number;
  azimuthCompass: string;
  altitudeDeg: number;
  isAboveHorizon: boolean;
  /** Illuminated fraction of the lunar disc in [0, 1]. */
  illuminationFraction: number;
  /** Normalized lunar cycle phase in [0, 1) where 0 = New Moon and 0.5 = Full Moon. */
  phase: number;
  phaseLabel: string;
  waxing: boolean;
  distanceKm: number | null;
  moonrise: string | null;
  moonset: string | null;
  alwaysUp: boolean;
  alwaysDown: boolean;
  path: SkyPoint[];
}

export interface CelestialData {
  computedAt: string;
  sun: SunData;
  moon: MoonData;
}

export interface CustomConditionsInput {
  temperatureF: number;
  feelsLikeF: number;
  highF: number;
  lowF: number;
  humidityPercent: number;
  windSpeedMph: number;
  windDirectionDeg: number;
  cloudCoverPercent: number;
  precipitationInches: number;
  weatherCode: number;
  isDay: boolean;
  sunAltitudeDeg: number;
  sunAzimuthDeg: number;
  moonAltitudeDeg: number;
  moonAzimuthDeg: number;
  moonPhase: number;
}

export interface ConditionPreset {
  id: string;
  name: string;
  builtIn: boolean;
  season?: SeasonTag;
  conditions: CustomConditionsInput;
}

export interface WeatherLocation {
  zip: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
}

export interface CurrentConditions {
  temperatureF: number;
  feelsLikeF: number;
  highF: number | null;
  lowF: number | null;
  humidityPercent: number;
  windSpeedMph: number;
  windDirectionDeg: number;
  windCompass: string;
  cloudCoverPercent: number;
  precipitationInches: number;
  visibilityMeters: number | null;
  weatherCode: number;
  conditionLabel: string;
  category: WeatherCategory;
  isDay: boolean;
  observedAt: string;
  timezone: string;
  timezoneAbbreviation: string;
}

export interface WeatherData {
  location: WeatherLocation;
  current: CurrentConditions;
  astronomy: CelestialData;
  fetchedAt: string;
}

export type WeatherResult =
  | { ok: true; data: WeatherData }
  | { ok: false; error: string };

export interface OverlayWeatherMessage {
  mode: WeatherMode;
  weather: WeatherData | null;
  zip: string | null;
}

export interface DisplayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlayScreenInfo {
  id: number;
  /** 1-based display number assigned after deterministic sorting (Primary first, then left-to-right, top-to-bottom). */
  index: number;
  label: string;
  isPrimary: boolean;
  internal: boolean;
  bounds: DisplayBounds;
  scaleFactor: number;
  /** Physical pixel dimensions (`bounds * scaleFactor`), used for recognizable resolution labels. */
  pixelWidth: number;
  pixelHeight: number;
}

export type OverlayScreenSelectionMode = "primary" | "all" | "custom";

export interface OverlayScreenPreference {
  mode: OverlayScreenSelectionMode;
  /** Persisted display IDs when `mode === "custom"`. */
  displayIds: number[];
}

export interface OverlayScreensState {
  /** Whether the overlay is currently active on at least one screen. */
  open: boolean;
  /** Master on/off toggle state. */
  enabled: boolean;
  /** User's selection mode (`primary`, `all`, or `custom` explicit set). */
  selectionMode: OverlayScreenSelectionMode;
  /** All currently connected displays, sorted deterministically. */
  screens: OverlayScreenInfo[];
  /** Currently connected display IDs selected by the user (may be empty). */
  selectedDisplayIds: number[];
  /** Display IDs that currently have an open overlay window. */
  activeDisplayIds: number[];
}

/** Preload-exposed IPC bridge available to sandboxed renderers on `window.snowglobe`. */
export interface SnowglobeApi {
  getWeatherByZip: (zip: string) => Promise<WeatherResult>;
  getCelestialPosition: (
    latitude: number,
    longitude: number,
    timezone?: string,
  ) => Promise<CelestialData>;
  toggleOverlay: () => Promise<boolean>;
  getOverlayState: () => Promise<boolean>;
  getOverlayScreensState: () => Promise<OverlayScreensState>;
  toggleOverlayScreen: (displayId: number) => Promise<OverlayScreensState>;
  setOverlayScreenSelection: (
    selection: OverlayScreenPreference,
  ) => Promise<OverlayScreensState>;
  /** Subscribes to overlay screen availability and selection changes; returns an unsubscribe callback. */
  onOverlayScreensChanged: (
    callback: (state: OverlayScreensState) => void,
  ) => () => void;
  pushOverlayWeather: (payload: OverlayWeatherMessage) => void;
  /** Subscribes to overlay weather updates; returns an unsubscribe callback. */
  onOverlayWeather: (
    callback: (payload: OverlayWeatherMessage) => void,
  ) => () => void;
  /** Subscribes to overlay open/close state changes; returns an unsubscribe callback. */
  onOverlayStateChanged: (callback: (open: boolean) => void) => () => void;
  quitApp: () => void;
}

declare global {
  interface Window {
    snowglobe: SnowglobeApi;
  }
}
