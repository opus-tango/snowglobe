import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeCelestialData, getUtcOffsetMinutes } from "./astronomy.js";

describe("getUtcOffsetMinutes", () => {
  it("uses explicit utcOffsetSeconds when provided", () => {
    const date = new Date("2026-12-20T17:30:00.000Z");
    assert.equal(getUtcOffsetMinutes(date, "America/New_York", -18000), -300);
    assert.equal(getUtcOffsetMinutes(date, undefined, 19800), 330);
  });

  it("resolves offset from IANA timezone across standard and daylight time", () => {
    const winter = new Date("2026-12-20T17:30:00.000Z");
    const summer = new Date("2026-06-21T17:30:00.000Z");

    assert.equal(getUtcOffsetMinutes(winter, "America/New_York"), -300);
    assert.equal(getUtcOffsetMinutes(summer, "America/New_York"), -240);
    assert.equal(getUtcOffsetMinutes(winter, "America/Los_Angeles"), -480);
  });

  it("returns undefined when timezone is absent or invalid", () => {
    const date = new Date("2026-12-20T17:30:00.000Z");
    assert.equal(getUtcOffsetMinutes(date), undefined);
    assert.equal(getUtcOffsetMinutes(date, "Not/A_Timezone"), undefined);
  });
});

describe("computeCelestialData", () => {
  it("computes accurate winter solstice sun and moon positions for New York City", () => {
    const date = new Date("2026-12-20T17:30:00.000Z"); // 12:30 PM EST
    const data = computeCelestialData(date, 40.7484, -73.9967, {
      timezone: "America/New_York",
    });

    assert.equal(data.computedAt, "2026-12-20T17:30:00.000Z");

    // Near winter solstice noon in NYC: Sun is ~25° high, just past due South (~189°)
    assert.equal(data.sun.isAboveHorizon, true);
    assert.ok(data.sun.altitudeDeg > 24 && data.sun.altitudeDeg < 27);
    assert.ok(data.sun.azimuthDeg > 185 && data.sun.azimuthDeg < 195);
    assert.equal(data.sun.azimuthCompass, "S");
    assert.equal(data.sun.alwaysUp, false);
    assert.equal(data.sun.alwaysDown, false);
    assert.ok(data.sun.sunrise !== null);
    assert.ok(data.sun.sunset !== null);
    assert.ok(data.sun.solarNoon !== null);

    // Moon is below the NE horizon, Waxing Gibbous (~84% lit)
    assert.equal(data.moon.isAboveHorizon, false);
    assert.ok(data.moon.altitudeDeg < 0);
    assert.equal(data.moon.azimuthCompass, "NE");
    assert.equal(data.moon.phaseLabel, "Waxing Gibbous");
    assert.equal(data.moon.waxing, true);
    assert.ok(
      data.moon.illuminationFraction > 0.8 &&
        data.moon.illuminationFraction < 0.9,
    );
    assert.ok(
      data.moon.distanceKm !== null &&
        data.moon.distanceKm > 350_000 &&
        data.moon.distanceKm < 410_000,
    );
    assert.ok(data.moon.moonrise !== null);
    assert.ok(data.moon.moonset !== null);

    // 24-hour trajectory paths sampled every 30 minutes (49 points)
    assert.equal(data.sun.path.length, 49);
    assert.equal(data.moon.path.length, 49);
    for (const point of [...data.sun.path, ...data.moon.path]) {
      assert.ok(point.azimuthDeg >= 0 && point.azimuthDeg < 360);
      assert.ok(point.altitudeDeg >= -90 && point.altitudeDeg <= 90);
    }
  });

  it("handles polar day and polar night cleanly at high northern latitudes", () => {
    // Utqiagvik (Barrow), Alaska: 71.2906° N, 156.7886° W
    const polarDay = computeCelestialData(
      new Date("2026-06-21T20:00:00.000Z"),
      71.2906,
      -156.7886,
      { timezone: "America/Anchorage" },
    );
    assert.equal(polarDay.sun.alwaysUp, true);
    assert.equal(polarDay.sun.alwaysDown, false);
    assert.equal(polarDay.sun.sunrise, null);
    assert.equal(polarDay.sun.sunset, null);
    assert.equal(polarDay.sun.isAboveHorizon, true);

    const polarNight = computeCelestialData(
      new Date("2026-12-21T20:00:00.000Z"),
      71.2906,
      -156.7886,
      { timezone: "America/Anchorage" },
    );
    assert.equal(polarNight.sun.alwaysUp, false);
    assert.equal(polarNight.sun.alwaysDown, true);
    assert.equal(polarNight.sun.sunrise, null);
    assert.equal(polarNight.sun.sunset, null);
    assert.equal(polarNight.sun.isAboveHorizon, false);
  });
});
