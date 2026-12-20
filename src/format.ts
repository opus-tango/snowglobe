import type { TemperatureUnit, WeatherCategory } from "./types.js";

export interface WmoDescription {
  label: string;
  category: WeatherCategory;
}

/** Maps a bearing in degrees (any finite angle) to the nearest 16-point compass label. */
export function degreesToCompass(degrees: number): string {
  const directions = [
    "N",
    "NNE",
    "NE",
    "ENE",
    "E",
    "ESE",
    "SE",
    "SSE",
    "S",
    "SSW",
    "SW",
    "WSW",
    "W",
    "WNW",
    "NW",
    "NNW",
  ];
  const normalized = ((degrees % 360) + 360) % 360;
  const index = Math.round(normalized / 22.5) % 16;
  return directions[index] ?? "N";
}

/** Maps a WMO weather interpretation code and day/night flag to a display label and theme category. */
export function describeWmoCode(code: number, isDay: boolean): WmoDescription {
  switch (code) {
    case 0:
      return {
        label: isDay ? "Clear Sky" : "Clear Night",
        category: isDay ? "clear-day" : "clear-night",
      };
    case 1:
      return {
        label: "Mainly Clear",
        category: isDay ? "clear-day" : "clear-night",
      };
    case 2:
      return {
        label: "Partly Cloudy",
        category: isDay ? "partly-cloudy-day" : "partly-cloudy-night",
      };
    case 3:
      return { label: "Overcast", category: "cloudy" };
    case 45:
      return { label: "Fog", category: "fog" };
    case 48:
      return { label: "Rime Fog", category: "fog" };
    case 51:
      return { label: "Light Drizzle", category: "drizzle" };
    case 53:
      return { label: "Moderate Drizzle", category: "drizzle" };
    case 55:
      return { label: "Dense Drizzle", category: "drizzle" };
    case 56:
      return { label: "Light Freezing Drizzle", category: "drizzle" };
    case 57:
      return { label: "Freezing Drizzle", category: "drizzle" };
    case 61:
      return { label: "Light Rain", category: "rain" };
    case 63:
      return { label: "Moderate Rain", category: "rain" };
    case 65:
      return { label: "Heavy Rain", category: "rain" };
    case 66:
      return { label: "Light Freezing Rain", category: "rain" };
    case 67:
      return { label: "Heavy Freezing Rain", category: "rain" };
    case 71:
      return { label: "Light Snow", category: "snow" };
    case 73:
      return { label: "Moderate Snow", category: "snow" };
    case 75:
      return { label: "Heavy Snow", category: "snow" };
    case 77:
      return { label: "Snow Grains", category: "snow" };
    case 80:
      return { label: "Light Rain Showers", category: "rain" };
    case 81:
      return { label: "Rain Showers", category: "rain" };
    case 82:
      return { label: "Heavy Rain Showers", category: "rain" };
    case 85:
      return { label: "Light Snow Showers", category: "snow" };
    case 86:
      return { label: "Heavy Snow Showers", category: "snow" };
    case 95:
      return { label: "Thunderstorm", category: "thunderstorm" };
    case 96:
      return { label: "Thunderstorm with Hail", category: "thunderstorm" };
    case 99:
      return {
        label: "Severe Thunderstorm with Hail",
        category: "thunderstorm",
      };
    default:
      return { label: "Unknown Conditions", category: "cloudy" };
  }
}

export function formatTemp(tempF: number, unit: TemperatureUnit): number {
  const value = unit === "C" ? ((tempF - 32) * 5) / 9 : tempF;
  const rounded = Math.round(value);
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatWind(
  mph: number,
  compass: string,
  unit: TemperatureUnit,
): string {
  if (unit === "C") {
    const kmh = Math.round(mph * 1.60934);
    return `${kmh} km/h ${compass}`;
  }
  return `${Math.round(mph)} mph ${compass}`;
}

export function formatPrecip(inches: number, unit: TemperatureUnit): string {
  if (unit === "C") {
    const mm = inches * 25.4;
    return `${mm.toFixed(1)} mm`;
  }
  return `${inches.toFixed(2)} in`;
}

/**
 * Formats Open-Meteo's local `YYYY-MM-DDTHH:MM` observation string into 12-hour text
 * without constructing a `Date`, preventing host-timezone conversion shifts.
 */
export function formatObservationTime(
  isoLocal: string,
  tzAbbrev: string,
): string {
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

export function formatLocationTitle(
  city: string,
  state: string,
  zip: string,
): string {
  const base = state ? `${city}, ${state}` : city;
  return zip ? `${base} ${zip}` : base;
}

export function formatTempSummary(
  feelsLikeF: number,
  highF: number | null,
  lowF: number | null,
  unit: TemperatureUnit,
): string {
  const parts = [`Feels like ${formatTemp(feelsLikeF, unit)}°`];
  if (highF !== null && lowF !== null) {
    parts.push(
      `H: ${formatTemp(highF, unit)}°  L: ${formatTemp(lowF, unit)}°`,
    );
  }
  return parts.join("  ·  ");
}

/** Maps a normalized lunar phase in `[0, 1)` (0 = new, 0.5 = full) to one of the 8 standard names. */
export function describeMoonPhase(phase: number): string {
  const normalized = ((phase % 1) + 1) % 1;
  if (normalized < 0.03 || normalized >= 0.97) {
    return "New Moon";
  }
  if (normalized < 0.22) {
    return "Waxing Crescent";
  }
  if (normalized < 0.28) {
    return "First Quarter";
  }
  if (normalized < 0.47) {
    return "Waxing Gibbous";
  }
  if (normalized < 0.53) {
    return "Full Moon";
  }
  if (normalized < 0.72) {
    return "Waning Gibbous";
  }
  if (normalized < 0.78) {
    return "Last Quarter";
  }
  return "Waning Crescent";
}

/** Approximates illuminated lunar disc fraction in `[0, 1]` from phase `[0, 1)`. */
export function moonPhaseToIllumination(phase: number): number {
  const normalized = ((phase % 1) + 1) % 1;
  return (1 - Math.cos(2 * Math.PI * normalized)) / 2;
}

export function formatAltitude(altitudeDeg: number): string {
  const rounded = Math.round(altitudeDeg * 10) / 10;
  const safe = Object.is(rounded, -0) ? 0 : rounded;
  return `${safe.toFixed(1)}°`;
}

export function formatAzimuth(azimuthDeg: number, compass: string): string {
  const normalized = ((azimuthDeg % 360) + 360) % 360;
  const rounded = Math.round(normalized) % 360;
  return `${rounded}° ${compass}`;
}

/**
 * Formats a UTC ISO timestamp in the given IANA `timezone`, falling back to UTC on invalid
 * timezone identifiers and returning `"—"` when missing or unparseable.
 */
export function formatCelestialTime(
  isoUtc: string | null,
  timezone?: string,
): string {
  if (!isoUtc) {
    return "—";
  }
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      ...(timezone ? { timeZone: timezone } : {}),
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "UTC",
    }).format(date);
  }
}
