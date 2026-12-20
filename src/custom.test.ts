import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_CUSTOM_CONDITIONS,
  DEFAULT_SEASON_PRESETS,
  MAX_PRESET_NAME_LENGTH,
  MEASUREMENT_BOUNDS,
  buildCustomWeatherData,
  conditionsEqual,
  deleteUserPreset,
  extractCustomConditionsFromWeather,
  findMatchingPreset,
  parseStoredCustomConditions,
  parseStoredUserPresets,
  sanitizeCustomConditions,
  saveUserPreset,
} from "./custom.js";
import type { ConditionPreset, CustomConditionsInput, WeatherData } from "./types.js";

describe("DEFAULT_SEASON_PRESETS", () => {
  it("provides built-in default presets for all four seasons with valid measurements", () => {
    const seasons = DEFAULT_SEASON_PRESETS.map((preset) => preset.season);
    assert.deepEqual(seasons, ["spring", "summer", "autumn", "winter"]);

    const ids = new Set<string>();
    for (const preset of DEFAULT_SEASON_PRESETS) {
      assert.equal(preset.builtIn, true);
      assert.equal(ids.has(preset.id), false);
      ids.add(preset.id);
      assert.deepEqual(
        sanitizeCustomConditions(preset.conditions),
        preset.conditions,
      );
    }
  });
});

describe("sanitizeCustomConditions", () => {
  it("clamps out-of-range measurements and rounds precipitation to two decimals", () => {
    const result = sanitizeCustomConditions({
      temperatureF: 500,
      feelsLikeF: -999,
      highF: 200,
      lowF: -100,
      humidityPercent: 140,
      windSpeedMph: -12,
      windDirectionDeg: 400,
      cloudCoverPercent: -5,
      precipitationInches: 1.236,
      weatherCode: 63,
      isDay: false,
      sunAltitudeDeg: 140,
      sunAzimuthDeg: -20,
      moonAltitudeDeg: -120,
      moonAzimuthDeg: 500,
      moonPhase: 1.5,
    });

    assert.deepEqual(result, {
      temperatureF: MEASUREMENT_BOUNDS.temperatureF.max,
      feelsLikeF: MEASUREMENT_BOUNDS.feelsLikeF.min,
      highF: MEASUREMENT_BOUNDS.highF.max,
      lowF: MEASUREMENT_BOUNDS.lowF.min,
      humidityPercent: 100,
      windSpeedMph: 0,
      windDirectionDeg: 359,
      cloudCoverPercent: 0,
      precipitationInches: 1.24,
      weatherCode: 63,
      isDay: false,
      sunAltitudeDeg: 90,
      sunAzimuthDeg: 0,
      moonAltitudeDeg: -90,
      moonAzimuthDeg: 359,
      moonPhase: 1,
    });
  });

  it("falls back gracefully on missing, NaN, or unsupported values", () => {
    const result = sanitizeCustomConditions({
      temperatureF: Number.NaN,
      humidityPercent: "not-a-number" as unknown as number,
      weatherCode: 999,
      isDay: "yes" as unknown as boolean,
      precipitationInches: -0.001,
    });

    assert.equal(result.temperatureF, DEFAULT_CUSTOM_CONDITIONS.temperatureF);
    assert.equal(result.humidityPercent, DEFAULT_CUSTOM_CONDITIONS.humidityPercent);
    assert.equal(result.weatherCode, DEFAULT_CUSTOM_CONDITIONS.weatherCode);
    assert.equal(result.isDay, DEFAULT_CUSTOM_CONDITIONS.isDay);
    assert.equal(result.precipitationInches, 0);
    assert.equal(Object.is(result.precipitationInches, -0), false);
    assert.equal(result.sunAltitudeDeg, DEFAULT_CUSTOM_CONDITIONS.sunAltitudeDeg);
    assert.equal(result.sunAzimuthDeg, DEFAULT_CUSTOM_CONDITIONS.sunAzimuthDeg);
    assert.equal(result.moonAltitudeDeg, DEFAULT_CUSTOM_CONDITIONS.moonAltitudeDeg);
    assert.equal(result.moonAzimuthDeg, DEFAULT_CUSTOM_CONDITIONS.moonAzimuthDeg);
    assert.equal(result.moonPhase, DEFAULT_CUSTOM_CONDITIONS.moonPhase);
  });
});

describe("buildCustomWeatherData", () => {
  it("builds WeatherData with derived compass direction, condition label, category, and astronomy", () => {
    const fixedNow = new Date("2026-12-20T18:00:00.000Z");
    const input: CustomConditionsInput = {
      temperatureF: 72,
      feelsLikeF: 74,
      highF: 78,
      lowF: 61,
      humidityPercent: 50,
      windSpeedMph: 10,
      windDirectionDeg: 270,
      cloudCoverPercent: 20,
      precipitationInches: 0,
      weatherCode: 0,
      isDay: false,
      sunAltitudeDeg: -24,
      sunAzimuthDeg: 315,
      moonAltitudeDeg: 42,
      moonAzimuthDeg: 180,
      moonPhase: 0.5,
    };

    const weather = buildCustomWeatherData(input, "Starry Night", () => fixedNow);

    assert.equal(weather.location.city, "Starry Night");
    assert.equal(weather.location.zip, "");
    assert.equal(weather.current.windCompass, "W");
    assert.equal(weather.current.conditionLabel, "Clear Night");
    assert.equal(weather.current.category, "clear-night");
    assert.equal(weather.current.temperatureF, 72);
    assert.equal(weather.current.highF, 78);
    assert.equal(weather.current.lowF, 61);
    assert.equal(weather.astronomy.sun.altitudeDeg, -24);
    assert.equal(weather.astronomy.sun.azimuthDeg, 315);
    assert.equal(weather.astronomy.sun.azimuthCompass, "NW");
    assert.equal(weather.astronomy.sun.isAboveHorizon, false);
    assert.equal(weather.astronomy.moon.altitudeDeg, 42);
    assert.equal(weather.astronomy.moon.azimuthDeg, 180);
    assert.equal(weather.astronomy.moon.azimuthCompass, "S");
    assert.equal(weather.astronomy.moon.isAboveHorizon, true);
    assert.equal(weather.astronomy.moon.phaseLabel, "Full Moon");
    assert.equal(weather.astronomy.moon.illuminationFraction, 1);
    assert.equal(weather.fetchedAt, "2026-12-20T18:00:00.000Z");
  });

  it("defaults location title to Custom Conditions when preset name is blank", () => {
    const weather = buildCustomWeatherData(DEFAULT_CUSTOM_CONDITIONS, "   ");
    assert.equal(weather.location.city, "Custom Conditions");
  });
});

describe("extractCustomConditionsFromWeather", () => {
  it("extracts measurements and celestial values and provides sensible bounds when high/low are null", () => {
    const liveData: WeatherData = {
      location: {
        zip: "10001",
        city: "New York City",
        state: "NY",
        latitude: 40.7484,
        longitude: -73.9967,
      },
      current: {
        temperatureF: 40.4,
        feelsLikeF: 33.2,
        highF: null,
        lowF: null,
        humidityPercent: 60,
        windSpeedMph: 12.6,
        windDirectionDeg: 225,
        windCompass: "SW",
        cloudCoverPercent: 75,
        precipitationInches: 0.125,
        visibilityMeters: 12000,
        weatherCode: 61,
        conditionLabel: "Light Rain",
        category: "rain",
        isDay: true,
        observedAt: "2026-12-20T12:15",
        timezone: "America/New_York",
        timezoneAbbreviation: "GMT-5",
      },
      astronomy: {
        computedAt: "2026-12-20T17:30:00.000Z",
        sun: {
          azimuthDeg: 189.2,
          azimuthCompass: "S",
          altitudeDeg: 25.3,
          isAboveHorizon: true,
          sunrise: "2026-12-20T12:16:08.000Z",
          sunset: "2026-12-20T21:31:11.000Z",
          solarNoon: "2026-12-20T16:53:40.000Z",
          alwaysUp: false,
          alwaysDown: false,
          path: [],
        },
        moon: {
          azimuthDeg: 54.6,
          azimuthCompass: "NE",
          altitudeDeg: -8.2,
          isAboveHorizon: false,
          illuminationFraction: 0.84,
          phase: 0.371,
          phaseLabel: "Waxing Gibbous",
          waxing: true,
          distanceKm: 368559,
          moonrise: "2026-12-20T18:19:26.000Z",
          moonset: "2026-12-20T08:17:45.000Z",
          alwaysUp: false,
          alwaysDown: false,
          path: [],
        },
      },
      fetchedAt: "2026-12-20T17:30:00.000Z",
    };

    const extracted = extractCustomConditionsFromWeather(liveData);
    assert.deepEqual(extracted, {
      temperatureF: 40,
      feelsLikeF: 33,
      highF: 46,
      lowF: 34,
      humidityPercent: 60,
      windSpeedMph: 13,
      windDirectionDeg: 225,
      cloudCoverPercent: 75,
      precipitationInches: 0.13,
      weatherCode: 61,
      isDay: true,
      sunAltitudeDeg: 25,
      sunAzimuthDeg: 189,
      moonAltitudeDeg: -8,
      moonAzimuthDeg: 55,
      moonPhase: 0.37,
    });
  });
});

describe("conditionsEqual & findMatchingPreset", () => {
  it("matches identical conditions and detects measurement differences", () => {
    const winter = DEFAULT_SEASON_PRESETS[3]!;
    assert.equal(conditionsEqual(winter.conditions, { ...winter.conditions }), true);
    assert.equal(
      findMatchingPreset({ ...winter.conditions }, DEFAULT_SEASON_PRESETS)?.id,
      winter.id,
    );

    const tweaked: CustomConditionsInput = {
      ...winter.conditions,
      temperatureF: winter.conditions.temperatureF + 1,
    };
    assert.equal(conditionsEqual(winter.conditions, tweaked), false);
    assert.equal(findMatchingPreset(tweaked, DEFAULT_SEASON_PRESETS), null);
  });
});

describe("saveUserPreset & deleteUserPreset", () => {
  const sampleConditions: CustomConditionsInput = {
    temperatureF: 65,
    feelsLikeF: 64,
    highF: 70,
    lowF: 55,
    humidityPercent: 90,
    windSpeedMph: 4,
    windDirectionDeg: 90,
    cloudCoverPercent: 100,
    precipitationInches: 0,
    weatherCode: 45,
    isDay: true,
    sunAltitudeDeg: 18,
    sunAzimuthDeg: 105,
    moonAltitudeDeg: -20,
    moonAzimuthDeg: 290,
    moonPhase: 0.25,
  };

  it("saves a new user preset with normalized name", () => {
    const result = saveUserPreset(
      [],
      "  Foggy   Morning  ",
      sampleConditions,
      () => "user-1",
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.updated, false);
      assert.equal(result.saved.id, "user-1");
      assert.equal(result.saved.name, "Foggy Morning");
      assert.equal(result.saved.builtIn, false);
      assert.equal(result.presets.length, 1);
      assert.deepEqual(result.saved.conditions, sampleConditions);
    }
  });

  it("updates an existing user preset when saving with a matching name (case-insensitive)", () => {
    const existing: ConditionPreset[] = [
      {
        id: "user-1",
        name: "Foggy Morning",
        builtIn: false,
        conditions: sampleConditions,
      },
    ];

    const updatedConditions: CustomConditionsInput = {
      ...sampleConditions,
      temperatureF: 52,
    };

    const result = saveUserPreset(existing, "foggy morning", updatedConditions);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.updated, true);
      assert.equal(result.presets.length, 1);
      assert.equal(result.saved.id, "user-1");
      assert.equal(result.saved.name, "foggy morning");
      assert.equal(result.saved.conditions.temperatureF, 52);
    }
  });

  it("rejects empty names, overly long names, and built-in seasonal preset names", () => {
    const empty = saveUserPreset([], "   ", sampleConditions);
    assert.equal(empty.ok, false);

    const tooLong = saveUserPreset(
      [],
      "a".repeat(MAX_PRESET_NAME_LENGTH + 1),
      sampleConditions,
    );
    assert.equal(tooLong.ok, false);

    const builtInCollision = saveUserPreset(
      [],
      "winter blizzard",
      sampleConditions,
    );
    assert.equal(builtInCollision.ok, false);
  });

  it("deletes a user preset by id without mutating the original list", () => {
    const existing: ConditionPreset[] = [
      {
        id: "user-1",
        name: "One",
        builtIn: false,
        conditions: sampleConditions,
      },
      {
        id: "user-2",
        name: "Two",
        builtIn: false,
        conditions: sampleConditions,
      },
    ];

    const after = deleteUserPreset(existing, "user-1");
    assert.equal(existing.length, 2);
    assert.deepEqual(
      after.map((p) => p.id),
      ["user-2"],
    );
  });
});

describe("parseStoredUserPresets & parseStoredCustomConditions", () => {
  it("parses valid user presets and drops malformed or colliding entries", () => {
    const raw = JSON.stringify([
      {
        id: "user-1",
        name: "  Coastal Breeze ",
        builtIn: true,
        conditions: {
          temperatureF: 68,
          feelsLikeF: 67,
          highF: 72,
          lowF: 59,
          humidityPercent: 70,
          windSpeedMph: 15,
          windDirectionDeg: 270,
          cloudCoverPercent: 30,
          precipitationInches: 0,
          weatherCode: 1,
          isDay: true,
        },
      },
      {
        id: "user-2",
        name: "Summer Heatwave",
        conditions: DEFAULT_CUSTOM_CONDITIONS,
      },
      {
        id: "user-1",
        name: "Duplicate Id",
        conditions: DEFAULT_CUSTOM_CONDITIONS,
      },
      { id: "", name: "Missing Id", conditions: DEFAULT_CUSTOM_CONDITIONS },
      "not-an-object",
    ]);

    const parsed = parseStoredUserPresets(raw);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0]?.id, "user-1");
    assert.equal(parsed[0]?.name, "Coastal Breeze");
    assert.equal(parsed[0]?.builtIn, false);
    assert.equal(parsed[0]?.conditions.temperatureF, 68);
  });

  it("returns empty array or null for corrupt or empty storage payloads", () => {
    assert.deepEqual(parseStoredUserPresets(null), []);
    assert.deepEqual(parseStoredUserPresets("{bad json"), []);
    assert.deepEqual(parseStoredUserPresets("{}"), []);

    assert.equal(parseStoredCustomConditions(null), null);
    assert.equal(parseStoredCustomConditions("{bad json"), null);
    assert.equal(parseStoredCustomConditions("[]"), null);

    const valid = parseStoredCustomConditions(
      JSON.stringify({ temperatureF: 80, weatherCode: 95, isDay: false }),
    );
    assert.notEqual(valid, null);
    assert.equal(valid?.temperatureF, 80);
    assert.equal(valid?.weatherCode, 95);
    assert.equal(valid?.isDay, false);
  });
});
