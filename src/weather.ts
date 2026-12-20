import { computeCelestialData } from "./astronomy.js";
import {
  degreesToCompass,
  describeWmoCode,
  type WmoDescription,
} from "./format.js";
import type {
  CurrentConditions,
  WeatherData,
  WeatherLocation,
  WeatherResult,
} from "./types.js";

export { degreesToCompass, describeWmoCode, type WmoDescription };

const REQUEST_TIMEOUT_MS = 10_000;

interface ZippopotamResponse {
  places?: Array<{
    "place name": string;
    longitude: string;
    latitude: string;
    state: string;
    "state abbreviation": string;
  }>;
}

interface OpenMeteoGeocodingResponse {
  results?: Array<{
    name: string;
    latitude: number;
    longitude: number;
    admin1?: string;
    country_code?: string;
  }>;
}

interface OpenMeteoForecastResponse {
  utc_offset_seconds?: number;
  timezone: string;
  timezone_abbreviation: string;
  current?: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    is_day: number;
    precipitation: number;
    weather_code: number;
    cloud_cover: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
    visibility?: number;
  };
  daily?: {
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
  };
}

export interface FetchWeatherOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

const US_STATE_ABBREVIATIONS: Record<string, string> = {
  Alabama: "AL",
  Alaska: "AK",
  Arizona: "AZ",
  Arkansas: "AR",
  California: "CA",
  Colorado: "CO",
  Connecticut: "CT",
  Delaware: "DE",
  "District of Columbia": "DC",
  Florida: "FL",
  Georgia: "GA",
  Hawaii: "HI",
  Idaho: "ID",
  Illinois: "IL",
  Indiana: "IN",
  Iowa: "IA",
  Kansas: "KS",
  Kentucky: "KY",
  Louisiana: "LA",
  Maine: "ME",
  Maryland: "MD",
  Massachusetts: "MA",
  Michigan: "MI",
  Minnesota: "MN",
  Mississippi: "MS",
  Missouri: "MO",
  Montana: "MT",
  Nebraska: "NE",
  Nevada: "NV",
  "New Hampshire": "NH",
  "New Jersey": "NJ",
  "New Mexico": "NM",
  "New York": "NY",
  "North Carolina": "NC",
  "North Dakota": "ND",
  Ohio: "OH",
  Oklahoma: "OK",
  Oregon: "OR",
  Pennsylvania: "PA",
  "Rhode Island": "RI",
  "South Carolina": "SC",
  "South Dakota": "SD",
  Tennessee: "TN",
  Texas: "TX",
  Utah: "UT",
  Vermont: "VT",
  Virginia: "VA",
  Washington: "WA",
  "West Virginia": "WV",
  Wisconsin: "WI",
  Wyoming: "WY",
  "Puerto Rico": "PR",
};

/** Extracts a 5-digit US ZIP code from `rawInput` (accepting ZIP+4), or returns `null` if invalid. */
export function normalizeZipCode(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  const match = /^(\d{5})(?:-\d{4})?$/.exec(trimmed);
  return match?.[1] ?? null;
}

/**
 * Primary US ZIP geocoder via Zippopotam.us.
 * Returns `null` on 404 or unusable coordinates; throws on other HTTP/network failures.
 */
async function lookupZipViaZippopotam(
  zip: string,
  fetchImpl: typeof fetch,
): Promise<WeatherLocation | null> {
  const response = await fetchImpl(
    `https://api.zippopotam.us/us/${encodeURIComponent(zip)}`,
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`ZIP lookup failed with status ${response.status}`);
  }

  const payload = (await response.json()) as ZippopotamResponse;
  const place = payload.places?.[0];
  if (!place) {
    return null;
  }

  const latitude = Number.parseFloat(place.latitude);
  const longitude = Number.parseFloat(place.longitude);
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
    return null;
  }

  return {
    zip,
    city: place["place name"],
    state: place["state abbreviation"] || place.state,
    latitude,
    longitude,
  };
}

/** Fallback US ZIP geocoder via Open-Meteo, normalizing full state names to 2-letter codes. */
async function lookupZipViaOpenMeteo(
  zip: string,
  fetchImpl: typeof fetch,
): Promise<WeatherLocation | null> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", zip);
  url.searchParams.set("count", "5");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  url.searchParams.set("countryCode", "US");

  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Geocoding failed with status ${response.status}`);
  }

  const payload = (await response.json()) as OpenMeteoGeocodingResponse;
  const result = payload.results?.[0];
  if (!result) {
    return null;
  }

  const stateName = result.admin1 ?? "";
  const state = US_STATE_ABBREVIATIONS[stateName] ?? stateName;

  return {
    zip,
    city: result.name,
    state,
    latitude: result.latitude,
    longitude: result.longitude,
  };
}

/**
 * Resolves a 5-digit US ZIP to coordinates using Zippopotam first and Open-Meteo as fallback.
 * If the primary request errored and the fallback finds no match, rethrows the primary error
 * so upstream outages are not misreported as "ZIP not found".
 */
async function resolveZipCode(
  zip: string,
  fetchImpl: typeof fetch,
): Promise<WeatherLocation | null> {
  let primaryError: unknown = null;

  try {
    const location = await lookupZipViaZippopotam(zip, fetchImpl);
    if (location) {
      return location;
    }
  } catch (err) {
    primaryError = err;
  }

  try {
    const fallback = await lookupZipViaOpenMeteo(zip, fetchImpl);
    if (fallback) {
      return fallback;
    }
    if (primaryError) {
      throw primaryError;
    }
    return null;
  } catch (fallbackError) {
    throw primaryError ?? fallbackError;
  }
}

/**
 * Fetches current weather and today's high/low from Open-Meteo in imperial units (°F, mph, in).
 * Also returns `utcOffsetSeconds` so astronomy calculations align to the location's local day.
 */
async function fetchOpenMeteoConditions(
  location: WeatherLocation,
  fetchImpl: typeof fetch,
): Promise<{ current: CurrentConditions; utcOffsetSeconds?: number }> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", location.latitude.toString());
  url.searchParams.set("longitude", location.longitude.toString());
  url.searchParams.set(
    "current",
    [
      "temperature_2m",
      "relative_humidity_2m",
      "apparent_temperature",
      "is_day",
      "precipitation",
      "weather_code",
      "cloud_cover",
      "wind_speed_10m",
      "wind_direction_10m",
      "visibility",
    ].join(","),
  );
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min");
  url.searchParams.set("temperature_unit", "fahrenheit");
  url.searchParams.set("wind_speed_unit", "mph");
  url.searchParams.set("precipitation_unit", "inch");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", "1");

  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Weather API responded with status ${response.status}`);
  }

  const payload = (await response.json()) as OpenMeteoForecastResponse;
  const current = payload.current;
  if (!current) {
    throw new Error("Weather API did not return current conditions.");
  }

  const isDay = current.is_day === 1;
  const wmo = describeWmoCode(current.weather_code, isDay);

  return {
    utcOffsetSeconds: payload.utc_offset_seconds,
    current: {
      temperatureF: current.temperature_2m,
      feelsLikeF: current.apparent_temperature,
      highF: payload.daily?.temperature_2m_max?.[0] ?? null,
      lowF: payload.daily?.temperature_2m_min?.[0] ?? null,
      humidityPercent: current.relative_humidity_2m,
      windSpeedMph: current.wind_speed_10m,
      windDirectionDeg: current.wind_direction_10m,
      windCompass: degreesToCompass(current.wind_direction_10m),
      cloudCoverPercent: current.cloud_cover,
      precipitationInches: current.precipitation,
      visibilityMeters:
        typeof current.visibility === "number" &&
        Number.isFinite(current.visibility)
          ? current.visibility
          : null,
      weatherCode: current.weather_code,
      conditionLabel: wmo.label,
      category: wmo.category,
      isDay,
      observedAt: current.time,
      timezone: payload.timezone,
      timezoneAbbreviation: payload.timezone_abbreviation,
    },
  };
}

/**
 * Validates `rawZip`, resolves US coordinates, fetches current conditions, and computes
 * Sun/Moon astronomy. Returns a `WeatherResult` with user-facing errors instead of throwing;
 * accepts `options.fetchImpl` and `options.now` for deterministic tests.
 */
export async function fetchWeatherByZip(
  rawZip: string,
  options: FetchWeatherOptions = {},
): Promise<WeatherResult> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => new Date());

  const zip = normalizeZipCode(rawZip);
  if (!zip) {
    return {
      ok: false,
      error: "Please enter a valid 5-digit US ZIP code (for example, 10001).",
    };
  }

  try {
    const location = await resolveZipCode(zip, fetchImpl);
    if (!location) {
      return {
        ok: false,
        error: `No US location found for ZIP code ${zip}.`,
      };
    }

    const { current, utcOffsetSeconds } = await fetchOpenMeteoConditions(
      location,
      fetchImpl,
    );
    const nowDate = now();
    const astronomy = computeCelestialData(
      nowDate,
      location.latitude,
      location.longitude,
      {
        timezone: current.timezone,
        utcOffsetSeconds,
      },
    );
    const data: WeatherData = {
      location,
      current,
      astronomy,
      fetchedAt: nowDate.toISOString(),
    };

    return { ok: true, data };
  } catch (err) {
    const message =
      err instanceof Error && err.name === "TimeoutError"
        ? "Weather service timed out. Please check your connection and try again."
        : "Unable to reach the weather service. Please check your internet connection and try again.";
    return { ok: false, error: message };
  }
}
