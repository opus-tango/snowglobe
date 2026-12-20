import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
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

describe("formatTemp", () => {
  it("rounds Fahrenheit values without converting", () => {
    assert.equal(formatTemp(39.7, "F"), 40);
    assert.equal(formatTemp(39.2, "F"), 39);
    assert.equal(formatTemp(-0.2, "F"), 0);
    assert.equal(Object.is(formatTemp(-0.2, "F"), -0), false);
  });

  it("converts Fahrenheit to rounded Celsius accurately", () => {
    assert.equal(formatTemp(32, "C"), 0);
    assert.equal(formatTemp(212, "C"), 100);
    assert.equal(formatTemp(-40, "C"), -40);
    assert.equal(formatTemp(68, "C"), 20);
    assert.equal(formatTemp(31.5, "C"), 0);
    assert.equal(Object.is(formatTemp(31.5, "C"), -0), false);
  });
});

describe("formatWind", () => {
  it("formats wind speed in mph for Fahrenheit mode", () => {
    assert.equal(formatWind(11.9, "W", "F"), "12 mph W");
    assert.equal(formatWind(0, "N", "F"), "0 mph N");
  });

  it("converts wind speed to km/h for Celsius mode", () => {
    assert.equal(formatWind(10, "NW", "C"), "16 km/h NW");
    assert.equal(formatWind(11.9, "WSW", "C"), "19 km/h WSW");
  });
});

describe("formatPrecip", () => {
  it("formats inches to two decimal places for Fahrenheit mode", () => {
    assert.equal(formatPrecip(0, "F"), "0.00 in");
    assert.equal(formatPrecip(0.256, "F"), "0.26 in");
  });

  it("converts inches to millimeters for Celsius mode", () => {
    assert.equal(formatPrecip(0, "C"), "0.0 mm");
    assert.equal(formatPrecip(1, "C"), "25.4 mm");
    assert.equal(formatPrecip(0.1, "C"), "2.5 mm");
  });
});

describe("formatObservationTime", () => {
  it("formats standard Open-Meteo local timestamps in 12-hour time", () => {
    assert.equal(
      formatObservationTime("2026-12-20T00:05", "GMT-5"),
      "As of 12:05 AM GMT-5",
    );
    assert.equal(
      formatObservationTime("2026-12-20T09:30", "GMT-5"),
      "As of 9:30 AM GMT-5",
    );
    assert.equal(
      formatObservationTime("2026-12-20T12:00", "GMT-5"),
      "As of 12:00 PM GMT-5",
    );
    assert.equal(
      formatObservationTime("2026-12-20T17:45", "PST"),
      "As of 5:45 PM PST",
    );
  });

  it("handles empty timezone abbreviation and unexpected timestamp formats", () => {
    assert.equal(formatObservationTime("2026-12-20T15:10", ""), "As of 3:10 PM");
    assert.equal(
      formatObservationTime("2026-12-20T15:10:00Z", "UTC"),
      "Observed 2026-12-20T15:10:00Z UTC",
    );
    assert.equal(
      formatObservationTime("recent", ""),
      "Observed recent",
    );
  });
});

describe("formatLocationTitle", () => {
  it("includes state when present and omits comma or zip when absent", () => {
    assert.equal(
      formatLocationTitle("New York City", "NY", "10001"),
      "New York City, NY 10001",
    );
    assert.equal(formatLocationTitle("Someplace", "", "12345"), "Someplace 12345");
    assert.equal(formatLocationTitle("Custom Conditions", "", ""), "Custom Conditions");
  });
});

describe("formatTempSummary", () => {
  it("includes feels-like and daily high/low when both are available", () => {
    assert.equal(
      formatTempSummary(29.2, 43.1, 28.9, "F"),
      "Feels like 29°  ·  H: 43°  L: 29°",
    );
    assert.equal(
      formatTempSummary(32, 50, 14, "C"),
      "Feels like 0°  ·  H: 10°  L: -10°",
    );
  });

  it("omits high/low when either bound is null", () => {
    assert.equal(formatTempSummary(29.2, null, null, "F"), "Feels like 29°");
    assert.equal(formatTempSummary(29.2, 43.1, null, "F"), "Feels like 29°");
    assert.equal(formatTempSummary(29.2, null, 28.9, "F"), "Feels like 29°");
  });
});

describe("describeMoonPhase & moonPhaseToIllumination", () => {
  it("maps lunar phase fractions to the 8 standard phase names", () => {
    assert.equal(describeMoonPhase(0), "New Moon");
    assert.equal(describeMoonPhase(0.99), "New Moon");
    assert.equal(describeMoonPhase(0.12), "Waxing Crescent");
    assert.equal(describeMoonPhase(0.25), "First Quarter");
    assert.equal(describeMoonPhase(0.38), "Waxing Gibbous");
    assert.equal(describeMoonPhase(0.5), "Full Moon");
    assert.equal(describeMoonPhase(0.62), "Waning Gibbous");
    assert.equal(describeMoonPhase(0.75), "Last Quarter");
    assert.equal(describeMoonPhase(0.88), "Waning Crescent");
  });

  it("derives illuminated fraction from phase angle", () => {
    assert.ok(Math.abs(moonPhaseToIllumination(0) - 0) < 1e-6);
    assert.ok(Math.abs(moonPhaseToIllumination(0.25) - 0.5) < 1e-6);
    assert.ok(Math.abs(moonPhaseToIllumination(0.5) - 1) < 1e-6);
    assert.ok(Math.abs(moonPhaseToIllumination(0.75) - 0.5) < 1e-6);
  });
});

describe("formatAltitude, formatAzimuth, formatCelestialTime", () => {
  it("formats altitude with one decimal place and avoids negative zero", () => {
    assert.equal(formatAltitude(25.34), "25.3°");
    assert.equal(formatAltitude(-8.16), "-8.2°");
    assert.equal(formatAltitude(-0.02), "0.0°");
  });

  it("formats azimuth normalized to 0..359 with compass label", () => {
    assert.equal(formatAzimuth(189.4, "S"), "189° S");
    assert.equal(formatAzimuth(359.8, "N"), "0° N");
    assert.equal(formatAzimuth(-90, "W"), "270° W");
  });

  it("formats celestial timestamps in the requested IANA timezone", () => {
    assert.equal(
      formatCelestialTime("2026-12-20T12:16:08.040Z", "America/New_York"),
      "7:16 AM",
    );
    assert.equal(
      formatCelestialTime("2026-12-20T21:31:11.757Z", "America/New_York"),
      "4:31 PM",
    );
    assert.equal(
      formatCelestialTime("2026-12-20T21:31:11.757Z", "America/Los_Angeles"),
      "1:31 PM",
    );
    assert.equal(formatCelestialTime(null, "America/New_York"), "—");
    assert.equal(formatCelestialTime("not-a-date", "America/New_York"), "—");
  });
});
