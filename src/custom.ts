import {
  degreesToCompass,
  describeMoonPhase,
  describeWmoCode,
  moonPhaseToIllumination,
} from "./format.js";
import type {
  ConditionPreset,
  CustomConditionsInput,
  WeatherData,
} from "./types.js";

export interface SliderBounds {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const MEASUREMENT_BOUNDS: Readonly<
  Record<
    Exclude<keyof CustomConditionsInput, "weatherCode" | "isDay">,
    SliderBounds
  >
> = {
  temperatureF: { min: -30, max: 120, step: 1 },
  feelsLikeF: { min: -50, max: 130, step: 1 },
  highF: { min: -30, max: 125, step: 1 },
  lowF: { min: -50, max: 110, step: 1 },
  humidityPercent: { min: 0, max: 100, step: 1 },
  windSpeedMph: { min: 0, max: 100, step: 1 },
  windDirectionDeg: { min: 0, max: 359, step: 1 },
  cloudCoverPercent: { min: 0, max: 100, step: 1 },
  precipitationInches: { min: 0, max: 4, step: 0.01 },
  sunAltitudeDeg: { min: -90, max: 90, step: 1 },
  sunAzimuthDeg: { min: 0, max: 359, step: 1 },
  moonAltitudeDeg: { min: -90, max: 90, step: 1 },
  moonAzimuthDeg: { min: 0, max: 359, step: 1 },
  moonPhase: { min: 0, max: 1, step: 0.01 },
};

export interface WmoConditionOption {
  readonly code: number;
  readonly label: string;
}

export const WMO_CONDITION_OPTIONS: readonly WmoConditionOption[] = [
  { code: 0, label: "Clear Sky / Clear Night" },
  { code: 1, label: "Mainly Clear" },
  { code: 2, label: "Partly Cloudy" },
  { code: 3, label: "Overcast" },
  { code: 45, label: "Fog" },
  { code: 48, label: "Rime Fog" },
  { code: 51, label: "Light Drizzle" },
  { code: 53, label: "Moderate Drizzle" },
  { code: 55, label: "Dense Drizzle" },
  { code: 56, label: "Light Freezing Drizzle" },
  { code: 57, label: "Freezing Drizzle" },
  { code: 61, label: "Light Rain" },
  { code: 63, label: "Moderate Rain" },
  { code: 65, label: "Heavy Rain" },
  { code: 66, label: "Light Freezing Rain" },
  { code: 67, label: "Heavy Freezing Rain" },
  { code: 71, label: "Light Snow" },
  { code: 73, label: "Moderate Snow" },
  { code: 75, label: "Heavy Snow" },
  { code: 77, label: "Snow Grains" },
  { code: 80, label: "Light Rain Showers" },
  { code: 81, label: "Rain Showers" },
  { code: 82, label: "Heavy Rain Showers" },
  { code: 85, label: "Light Snow Showers" },
  { code: 86, label: "Heavy Snow Showers" },
  { code: 95, label: "Thunderstorm" },
  { code: 96, label: "Thunderstorm with Hail" },
  { code: 99, label: "Severe Thunderstorm with Hail" },
];

const VALID_WMO_CODES = new Set<number>(
  WMO_CONDITION_OPTIONS.map((option) => option.code),
);

export const MAX_PRESET_NAME_LENGTH = 40;

export const DEFAULT_SEASON_PRESETS: readonly ConditionPreset[] = [
  {
    id: "season-spring",
    name: "Spring Showers",
    builtIn: true,
    season: "spring",
    conditions: {
      temperatureF: 58,
      feelsLikeF: 56,
      highF: 64,
      lowF: 48,
      humidityPercent: 78,
      windSpeedMph: 9,
      windDirectionDeg: 135,
      cloudCoverPercent: 82,
      precipitationInches: 0.25,
      weatherCode: 61,
      isDay: true,
      sunAltitudeDeg: 46,
      sunAzimuthDeg: 152,
      moonAltitudeDeg: -18,
      moonAzimuthDeg: 305,
      moonPhase: 0.18,
    },
  },
  {
    id: "season-summer",
    name: "Summer Heatwave",
    builtIn: true,
    season: "summer",
    conditions: {
      temperatureF: 94,
      feelsLikeF: 102,
      highF: 98,
      lowF: 76,
      humidityPercent: 62,
      windSpeedMph: 6,
      windDirectionDeg: 205,
      cloudCoverPercent: 12,
      precipitationInches: 0,
      weatherCode: 0,
      isDay: true,
      sunAltitudeDeg: 70,
      sunAzimuthDeg: 192,
      moonAltitudeDeg: 22,
      moonAzimuthDeg: 85,
      moonPhase: 0.35,
    },
  },
  {
    id: "season-autumn",
    name: "Crisp Autumn",
    builtIn: true,
    season: "autumn",
    conditions: {
      temperatureF: 54,
      feelsLikeF: 51,
      highF: 60,
      lowF: 42,
      humidityPercent: 55,
      windSpeedMph: 14,
      windDirectionDeg: 315,
      cloudCoverPercent: 45,
      precipitationInches: 0,
      weatherCode: 2,
      isDay: true,
      sunAltitudeDeg: 34,
      sunAzimuthDeg: 218,
      moonAltitudeDeg: 14,
      moonAzimuthDeg: 110,
      moonPhase: 0.5,
    },
  },
  {
    id: "season-winter",
    name: "Winter Blizzard",
    builtIn: true,
    season: "winter",
    conditions: {
      temperatureF: 19,
      feelsLikeF: 5,
      highF: 24,
      lowF: 11,
      humidityPercent: 88,
      windSpeedMph: 26,
      windDirectionDeg: 15,
      cloudCoverPercent: 98,
      precipitationInches: 1.15,
      weatherCode: 75,
      isDay: true,
      sunAltitudeDeg: 22,
      sunAzimuthDeg: 185,
      moonAltitudeDeg: -12,
      moonAzimuthDeg: 45,
      moonPhase: 0.75,
    },
  },
];

export const DEFAULT_CUSTOM_CONDITIONS: Readonly<CustomConditionsInput> = {
  ...DEFAULT_SEASON_PRESETS[3]!.conditions,
};

function clampNumber(
  value: unknown,
  bounds: SliderBounds,
  fallback: number,
  decimals = 0,
): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const clamped = Math.min(bounds.max, Math.max(bounds.min, num));
  const factor = 10 ** decimals;
  const rounded = Math.round(clamped * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Coerces and clamps untrusted or partial condition input into `MEASUREMENT_BOUNDS`
 * and valid WMO codes, falling back field-by-field to `fallback`.
 */
export function sanitizeCustomConditions(
  raw: unknown,
  fallback: Readonly<CustomConditionsInput> = DEFAULT_CUSTOM_CONDITIONS,
): CustomConditionsInput {
  const input =
    raw && typeof raw === "object"
      ? (raw as Partial<Record<keyof CustomConditionsInput, unknown>>)
      : {};

  const rawCode =
    typeof input.weatherCode === "number"
      ? input.weatherCode
      : Number(input.weatherCode);
  const weatherCode = VALID_WMO_CODES.has(rawCode)
    ? rawCode
    : fallback.weatherCode;

  const isDay =
    typeof input.isDay === "boolean" ? input.isDay : fallback.isDay;

  return {
    temperatureF: clampNumber(
      input.temperatureF,
      MEASUREMENT_BOUNDS.temperatureF,
      fallback.temperatureF,
    ),
    feelsLikeF: clampNumber(
      input.feelsLikeF,
      MEASUREMENT_BOUNDS.feelsLikeF,
      fallback.feelsLikeF,
    ),
    highF: clampNumber(
      input.highF,
      MEASUREMENT_BOUNDS.highF,
      fallback.highF,
    ),
    lowF: clampNumber(input.lowF, MEASUREMENT_BOUNDS.lowF, fallback.lowF),
    humidityPercent: clampNumber(
      input.humidityPercent,
      MEASUREMENT_BOUNDS.humidityPercent,
      fallback.humidityPercent,
    ),
    windSpeedMph: clampNumber(
      input.windSpeedMph,
      MEASUREMENT_BOUNDS.windSpeedMph,
      fallback.windSpeedMph,
    ),
    windDirectionDeg: clampNumber(
      input.windDirectionDeg,
      MEASUREMENT_BOUNDS.windDirectionDeg,
      fallback.windDirectionDeg,
    ),
    cloudCoverPercent: clampNumber(
      input.cloudCoverPercent,
      MEASUREMENT_BOUNDS.cloudCoverPercent,
      fallback.cloudCoverPercent,
    ),
    precipitationInches: clampNumber(
      input.precipitationInches,
      MEASUREMENT_BOUNDS.precipitationInches,
      fallback.precipitationInches,
      2,
    ),
    weatherCode,
    isDay,
    sunAltitudeDeg: clampNumber(
      input.sunAltitudeDeg,
      MEASUREMENT_BOUNDS.sunAltitudeDeg,
      fallback.sunAltitudeDeg,
    ),
    sunAzimuthDeg: clampNumber(
      input.sunAzimuthDeg,
      MEASUREMENT_BOUNDS.sunAzimuthDeg,
      fallback.sunAzimuthDeg,
    ),
    moonAltitudeDeg: clampNumber(
      input.moonAltitudeDeg,
      MEASUREMENT_BOUNDS.moonAltitudeDeg,
      fallback.moonAltitudeDeg,
    ),
    moonAzimuthDeg: clampNumber(
      input.moonAzimuthDeg,
      MEASUREMENT_BOUNDS.moonAzimuthDeg,
      fallback.moonAzimuthDeg,
    ),
    moonPhase: clampNumber(
      input.moonPhase,
      MEASUREMENT_BOUNDS.moonPhase,
      fallback.moonPhase,
      2,
    ),
  };
}

/**
 * Synthesizes a `WeatherData` payload from custom slider values so the dashboard and
 * overlay can consume live and simulated conditions identically. Leaves rise/set times
 * and 24-hour sky paths empty because simulated conditions have no geographic coordinates.
 */
export function buildCustomWeatherData(
  rawConditions: CustomConditionsInput,
  presetName?: string | null,
  now: () => Date = () => new Date(),
): WeatherData {
  const conditions = sanitizeCustomConditions(rawConditions);
  const wmo = describeWmoCode(conditions.weatherCode, conditions.isDay);
  const label = presetName?.trim() || "Custom Conditions";
  const timestamp = now().toISOString();
  const illuminationFraction =
    Math.round(moonPhaseToIllumination(conditions.moonPhase) * 10_000) / 10_000;

  return {
    location: {
      zip: "",
      city: label,
      state: "",
      latitude: 0,
      longitude: 0,
    },
    current: {
      temperatureF: conditions.temperatureF,
      feelsLikeF: conditions.feelsLikeF,
      highF: conditions.highF,
      lowF: conditions.lowF,
      humidityPercent: conditions.humidityPercent,
      windSpeedMph: conditions.windSpeedMph,
      windDirectionDeg: conditions.windDirectionDeg,
      windCompass: degreesToCompass(conditions.windDirectionDeg),
      cloudCoverPercent: conditions.cloudCoverPercent,
      precipitationInches: conditions.precipitationInches,
      visibilityMeters: null,
      weatherCode: conditions.weatherCode,
      conditionLabel: wmo.label,
      category: wmo.category,
      isDay: conditions.isDay,
      observedAt: "custom",
      timezone: "Local",
      timezoneAbbreviation: "",
    },
    astronomy: {
      computedAt: timestamp,
      sun: {
        azimuthDeg: conditions.sunAzimuthDeg,
        azimuthCompass: degreesToCompass(conditions.sunAzimuthDeg),
        altitudeDeg: conditions.sunAltitudeDeg,
        isAboveHorizon: conditions.sunAltitudeDeg >= 0,
        sunrise: null,
        sunset: null,
        solarNoon: null,
        alwaysUp: false,
        alwaysDown: false,
        path: [],
      },
      moon: {
        azimuthDeg: conditions.moonAzimuthDeg,
        azimuthCompass: degreesToCompass(conditions.moonAzimuthDeg),
        altitudeDeg: conditions.moonAltitudeDeg,
        isAboveHorizon: conditions.moonAltitudeDeg >= 0,
        illuminationFraction,
        phase: conditions.moonPhase,
        phaseLabel: describeMoonPhase(conditions.moonPhase),
        waxing: conditions.moonPhase < 0.5,
        distanceKm: null,
        moonrise: null,
        moonset: null,
        alwaysUp: false,
        alwaysDown: false,
        path: [],
      },
    },
    fetchedAt: timestamp,
  };
}

/**
 * Extracts editable `CustomConditionsInput` from live `WeatherData` ("Copy from Live"),
 * synthesizing ±6°F high/low bounds when daily extremes are absent.
 */
export function extractCustomConditionsFromWeather(
  data: WeatherData,
): CustomConditionsInput {
  const { current, astronomy } = data;
  return sanitizeCustomConditions({
    temperatureF: current.temperatureF,
    feelsLikeF: current.feelsLikeF,
    highF: current.highF ?? current.temperatureF + 6,
    lowF: current.lowF ?? current.temperatureF - 6,
    humidityPercent: current.humidityPercent,
    windSpeedMph: current.windSpeedMph,
    windDirectionDeg: current.windDirectionDeg,
    cloudCoverPercent: current.cloudCoverPercent,
    precipitationInches: current.precipitationInches,
    weatherCode: current.weatherCode,
    isDay: current.isDay,
    sunAltitudeDeg: astronomy.sun.altitudeDeg,
    sunAzimuthDeg: astronomy.sun.azimuthDeg,
    moonAltitudeDeg: astronomy.moon.altitudeDeg,
    moonAzimuthDeg: astronomy.moon.azimuthDeg,
    moonPhase: astronomy.moon.phase,
  });
}

/**
 * Value-equality check for preset matching, rounding fractional fields
 * (`precipitationInches`, `moonPhase`) to hundredths to avoid floating-point drift.
 */
export function conditionsEqual(
  a: CustomConditionsInput,
  b: CustomConditionsInput,
): boolean {
  return (
    a.temperatureF === b.temperatureF &&
    a.feelsLikeF === b.feelsLikeF &&
    a.highF === b.highF &&
    a.lowF === b.lowF &&
    a.humidityPercent === b.humidityPercent &&
    a.windSpeedMph === b.windSpeedMph &&
    a.windDirectionDeg === b.windDirectionDeg &&
    a.cloudCoverPercent === b.cloudCoverPercent &&
    Math.round(a.precipitationInches * 100) ===
      Math.round(b.precipitationInches * 100) &&
    a.weatherCode === b.weatherCode &&
    a.isDay === b.isDay &&
    a.sunAltitudeDeg === b.sunAltitudeDeg &&
    a.sunAzimuthDeg === b.sunAzimuthDeg &&
    a.moonAltitudeDeg === b.moonAltitudeDeg &&
    a.moonAzimuthDeg === b.moonAzimuthDeg &&
    Math.round(a.moonPhase * 100) === Math.round(b.moonPhase * 100)
  );
}

export function findMatchingPreset(
  conditions: CustomConditionsInput,
  presets: readonly ConditionPreset[],
): ConditionPreset | null {
  for (const preset of presets) {
    if (conditionsEqual(conditions, preset.conditions)) {
      return preset;
    }
  }
  return null;
}

export function normalizePresetName(rawName: string): string {
  return rawName.trim().replace(/\s+/g, " ");
}

export type SavePresetResult =
  | {
      ok: true;
      presets: ConditionPreset[];
      saved: ConditionPreset;
      updated: boolean;
    }
  | { ok: false; error: string };

function defaultCreatePresetId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `user-${globalThis.crypto.randomUUID()}`;
  }
  return `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Validates `rawName` (non-empty, within `MAX_PRESET_NAME_LENGTH`, not shadowing a built-in
 * seasonal preset) and returns a new preset array—updating in place on a case-insensitive
 * name match or appending a new preset.
 */
export function saveUserPreset(
  existingUserPresets: readonly ConditionPreset[],
  rawName: string,
  conditions: CustomConditionsInput,
  createId: () => string = defaultCreatePresetId,
): SavePresetResult {
  const name = normalizePresetName(rawName);
  if (!name) {
    return { ok: false, error: "Please enter a name for this preset." };
  }
  if (name.length > MAX_PRESET_NAME_LENGTH) {
    return {
      ok: false,
      error: `Preset name must be ${MAX_PRESET_NAME_LENGTH} characters or fewer.`,
    };
  }

  const lowerName = name.toLowerCase();
  const builtInConflict = DEFAULT_SEASON_PRESETS.some(
    (preset) => preset.name.toLowerCase() === lowerName,
  );
  if (builtInConflict) {
    return {
      ok: false,
      error: "That name belongs to a default seasonal preset. Choose another name.",
    };
  }

  const sanitized = sanitizeCustomConditions(conditions);
  const existingIndex = existingUserPresets.findIndex(
    (preset) => preset.name.toLowerCase() === lowerName,
  );

  if (existingIndex >= 0) {
    const existing = existingUserPresets[existingIndex]!;
    const updatedPreset: ConditionPreset = {
      id: existing.id,
      name,
      builtIn: false,
      conditions: sanitized,
    };
    const next = existingUserPresets.map((preset, index) =>
      index === existingIndex ? updatedPreset : preset,
    );
    return { ok: true, presets: next, saved: updatedPreset, updated: true };
  }

  const created: ConditionPreset = {
    id: createId(),
    name,
    builtIn: false,
    conditions: sanitized,
  };
  return {
    ok: true,
    presets: [...existingUserPresets, created],
    saved: created,
    updated: false,
  };
}

export function deleteUserPreset(
  existingUserPresets: readonly ConditionPreset[],
  presetId: string,
): ConditionPreset[] {
  return existingUserPresets.filter((preset) => preset.id !== presetId);
}

/**
 * Safely deserializes saved user presets from `localStorage`, dropping malformed entries,
 * built-in name collisions, and duplicate IDs/names (case-insensitive) while sanitizing
 * every preset's measurements.
 */
export function parseStoredUserPresets(rawJson: string | null): ConditionPreset[] {
  if (!rawJson) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const builtInNames = new Set(
    DEFAULT_SEASON_PRESETS.map((preset) => preset.name.toLowerCase()),
  );
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const result: ConditionPreset[] = [];

  for (const item of parsed) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const candidate = item as Partial<Record<string, unknown>>;
    if (typeof candidate.id !== "string" || !candidate.id.trim()) {
      continue;
    }
    if (typeof candidate.name !== "string") {
      continue;
    }
    const name = normalizePresetName(candidate.name);
    if (!name || name.length > MAX_PRESET_NAME_LENGTH) {
      continue;
    }
    const lowerName = name.toLowerCase();
    if (builtInNames.has(lowerName) || seenNames.has(lowerName)) {
      continue;
    }
    if (seenIds.has(candidate.id)) {
      continue;
    }
    if (!candidate.conditions || typeof candidate.conditions !== "object") {
      continue;
    }

    seenIds.add(candidate.id);
    seenNames.add(lowerName);
    result.push({
      id: candidate.id,
      name,
      builtIn: false,
      conditions: sanitizeCustomConditions(candidate.conditions),
    });
  }

  return result;
}

export function parseStoredCustomConditions(
  rawJson: string | null,
): CustomConditionsInput | null {
  if (!rawJson) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return sanitizeCustomConditions(parsed);
  } catch {
    return null;
  }
}
