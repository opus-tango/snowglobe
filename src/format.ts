import type { TemperatureUnit } from "./types.js";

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
