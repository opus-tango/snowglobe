import {
  getMoonIllumination,
  getMoonPosition,
  getMoonTimes,
  getPosition,
  getTimes,
} from "suncalc";
import { degreesToCompass, describeMoonPhase } from "./format.js";
import type { CelestialData, SkyPoint } from "./types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const PATH_STEP_MINUTES = 30;
const PATH_STEPS = (24 * 60) / PATH_STEP_MINUTES;

export interface CelestialOptions {
  timezone?: string;
  utcOffsetSeconds?: number;
}

function normalizeAzimuth(degrees: number): number {
  const normalized = ((degrees % 360) + 360) % 360;
  return Object.is(normalized, -0) ? 0 : normalized;
}

function toIsoOrNull(value: Date | null | undefined): string | null {
  if (!value || Number.isNaN(value.getTime())) {
    return null;
  }
  return value.toISOString();
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Resolves the UTC offset in minutes for `date` at the target location, preferring an
 * explicit `utcOffsetSeconds` and otherwise deriving it from an IANA `timezone` via `Intl`.
 * Truncates `date` to whole seconds before differencing because `Intl` parts omit milliseconds.
 */
export function getUtcOffsetMinutes(
  date: Date,
  timezone?: string,
  utcOffsetSeconds?: number,
): number | undefined {
  if (
    typeof utcOffsetSeconds === "number" &&
    Number.isFinite(utcOffsetSeconds)
  ) {
    return Math.round(utcOffsetSeconds / 60);
  }

  if (!timezone) {
    return undefined;
  }

  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const parts = formatter.formatToParts(date);
    const getPart = (type: Intl.DateTimeFormatPartTypes): number =>
      Number.parseInt(
        parts.find((part) => part.type === type)?.value ?? "0",
        10,
      );

    const year = getPart("year");
    const month = getPart("month");
    const day = getPart("day");
    const hour = getPart("hour");
    const minute = getPart("minute");
    const second = getPart("second");

    const zonedAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
    const dateSecMs = Math.floor(date.getTime() / 1000) * 1000;
    return Math.round((zonedAsUtcMs - dateSecMs) / 60_000);
  } catch {
    return undefined;
  }
}

/**
 * Returns UTC epoch ms for local midnight at `utcOffsetMinutes`, or a centered 24-hour
 * window (`date - 12h`) when no timezone offset is available.
 */
function computeDayStartMs(date: Date, utcOffsetMinutes?: number): number {
  if (utcOffsetMinutes !== undefined) {
    const offsetMs = utcOffsetMinutes * 60_000;
    return Math.floor((date.getTime() + offsetMs) / DAY_MS) * DAY_MS - offsetMs;
  }
  return date.getTime() - DAY_MS / 2;
}

/** Samples Sun and Moon azimuth/altitude every 30 minutes across 24 hours (49 points inclusive). */
function sampleDailyPaths(
  dayStartMs: number,
  latitude: number,
  longitude: number,
): { sunPath: SkyPoint[]; moonPath: SkyPoint[] } {
  const sunPath: SkyPoint[] = [];
  const moonPath: SkyPoint[] = [];
  const stepMs = PATH_STEP_MINUTES * 60_000;

  for (let i = 0; i <= PATH_STEPS; i += 1) {
    const sampleDate = new Date(dayStartMs + i * stepMs);
    const sunPos = getPosition(sampleDate, latitude, longitude);
    const moonPos = getMoonPosition(sampleDate, latitude, longitude);

    sunPath.push({
      azimuthDeg: roundTo(normalizeAzimuth(sunPos.azimuth), 2),
      altitudeDeg: roundTo(sunPos.altitude, 2),
    });
    moonPath.push({
      azimuthDeg: roundTo(normalizeAzimuth(moonPos.azimuth), 2),
      altitudeDeg: roundTo(moonPos.altitude, 2),
    });
  }

  return { sunPath, moonPath };
}

/**
 * Computes current Sun and Moon positions, rise/set times, lunar phase/illumination,
 * and 24-hour sky paths for `date` at `(latitude, longitude)`.
 */
export function computeCelestialData(
  date: Date,
  latitude: number,
  longitude: number,
  options: CelestialOptions = {},
): CelestialData {
  const utcOffsetMinutes = getUtcOffsetMinutes(
    date,
    options.timezone,
    options.utcOffsetSeconds,
  );

  const sunPos = getPosition(date, latitude, longitude);
  const sunTimes = getTimes(date, latitude, longitude, 0, utcOffsetMinutes);
  const moonPos = getMoonPosition(date, latitude, longitude);
  const moonIllum = getMoonIllumination(date);
  const moonTimes = getMoonTimes(date, latitude, longitude, utcOffsetMinutes);

  const sunAzimuthDeg = roundTo(normalizeAzimuth(sunPos.azimuth), 2);
  const sunAltitudeDeg = roundTo(sunPos.altitude, 2);

  const moonAzimuthDeg = roundTo(normalizeAzimuth(moonPos.azimuth), 2);
  const moonAltitudeDeg = roundTo(moonPos.altitude, 2);

  const dayStartMs = computeDayStartMs(date, utcOffsetMinutes);
  const { sunPath, moonPath } = sampleDailyPaths(
    dayStartMs,
    latitude,
    longitude,
  );

  return {
    computedAt: date.toISOString(),
    sun: {
      azimuthDeg: sunAzimuthDeg,
      azimuthCompass: degreesToCompass(sunAzimuthDeg),
      altitudeDeg: sunAltitudeDeg,
      isAboveHorizon: sunAltitudeDeg >= 0,
      sunrise: toIsoOrNull(sunTimes.sunrise),
      sunset: toIsoOrNull(sunTimes.sunset),
      solarNoon: toIsoOrNull(sunTimes.solarNoon),
      alwaysUp: sunTimes.alwaysUp === true,
      alwaysDown: sunTimes.alwaysDown === true,
      path: sunPath,
    },
    moon: {
      azimuthDeg: moonAzimuthDeg,
      azimuthCompass: degreesToCompass(moonAzimuthDeg),
      altitudeDeg: moonAltitudeDeg,
      isAboveHorizon: moonAltitudeDeg >= 0,
      illuminationFraction: roundTo(moonIllum.fraction, 4),
      phase: roundTo(moonIllum.phase, 4),
      phaseLabel: describeMoonPhase(moonIllum.phase),
      waxing: moonIllum.waxing,
      distanceKm: Number.isFinite(moonPos.distance)
        ? Math.round(moonPos.distance)
        : null,
      moonrise: toIsoOrNull(moonTimes.rise),
      moonset: toIsoOrNull(moonTimes.set),
      alwaysUp: moonTimes.alwaysUp === true,
      alwaysDown: moonTimes.alwaysDown === true,
      path: moonPath,
    },
  };
}
