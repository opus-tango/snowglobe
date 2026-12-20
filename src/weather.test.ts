import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  degreesToCompass,
  describeWmoCode,
  fetchWeatherByZip,
  normalizeZipCode,
} from "./weather.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const SAMPLE_ZIPPOPOTAM_10001 = {
  "post code": "10001",
  places: [
    {
      "place name": "New York City",
      longitude: "-73.9967",
      latitude: "40.7484",
      state: "New York",
      "state abbreviation": "NY",
    },
  ],
};

const SAMPLE_FORECAST = {
  timezone: "America/New_York",
  timezone_abbreviation: "GMT-5",
  current: {
    time: "2026-12-20T12:15",
    temperature_2m: 39.7,
    relative_humidity_2m: 43,
    apparent_temperature: 29.2,
    is_day: 1,
    precipitation: 0,
    weather_code: 0,
    cloud_cover: 9,
    wind_speed_10m: 11.9,
    wind_direction_10m: 254,
    visibility: 24140,
  },
  daily: {
    temperature_2m_max: [43.1],
    temperature_2m_min: [28.9],
  },
};

describe("normalizeZipCode", () => {
  it("accepts valid 5-digit US ZIP codes including leading zeros", () => {
    assert.equal(normalizeZipCode("10001"), "10001");
    assert.equal(normalizeZipCode("02138"), "02138");
    assert.equal(normalizeZipCode("  94107 \t\n"), "94107");
  });

  it("extracts the 5-digit prefix from ZIP+4 codes", () => {
    assert.equal(normalizeZipCode("94107-1234"), "94107");
    assert.equal(normalizeZipCode(" 02138-0001 "), "02138");
  });

  it("returns null for invalid ZIP code formats", () => {
    assert.equal(normalizeZipCode(""), null);
    assert.equal(normalizeZipCode("   "), null);
    assert.equal(normalizeZipCode("1234"), null);
    assert.equal(normalizeZipCode("123456"), null);
    assert.equal(normalizeZipCode("12345-123"), null);
    assert.equal(normalizeZipCode("12345-12345"), null);
    assert.equal(normalizeZipCode("12345-"), null);
    assert.equal(normalizeZipCode("abcde"), null);
    assert.equal(normalizeZipCode("1000a"), null);
  });
});

describe("degreesToCompass", () => {
  it("maps all 16 cardinal and intercardinal bearings accurately", () => {
    const cases: Array<[number, string]> = [
      [0, "N"],
      [22.5, "NNE"],
      [45, "NE"],
      [67.5, "ENE"],
      [90, "E"],
      [112.5, "ESE"],
      [135, "SE"],
      [157.5, "SSE"],
      [180, "S"],
      [202.5, "SSW"],
      [225, "SW"],
      [247.5, "WSW"],
      [270, "W"],
      [292.5, "WNW"],
      [315, "NW"],
      [337.5, "NNW"],
      [360, "N"],
    ];

    for (const [deg, expected] of cases) {
      assert.equal(degreesToCompass(deg), expected, `expected ${deg}° -> ${expected}`);
    }
  });

  it("handles boundary rounding, negative angles, and angles above 360", () => {
    assert.equal(degreesToCompass(11.2), "N");
    assert.equal(degreesToCompass(11.3), "NNE");
    assert.equal(degreesToCompass(348.7), "NNW");
    assert.equal(degreesToCompass(348.8), "N");
    assert.equal(degreesToCompass(-90), "W");
    assert.equal(degreesToCompass(450), "E");
  });
});

describe("describeWmoCode", () => {
  it("distinguishes day and night for clear and partly cloudy codes", () => {
    assert.deepEqual(describeWmoCode(0, true), {
      label: "Clear Sky",
      category: "clear-day",
    });
    assert.deepEqual(describeWmoCode(0, false), {
      label: "Clear Night",
      category: "clear-night",
    });
    assert.deepEqual(describeWmoCode(1, true), {
      label: "Mainly Clear",
      category: "clear-day",
    });
    assert.deepEqual(describeWmoCode(1, false), {
      label: "Mainly Clear",
      category: "clear-night",
    });
    assert.deepEqual(describeWmoCode(2, true), {
      label: "Partly Cloudy",
      category: "partly-cloudy-day",
    });
    assert.deepEqual(describeWmoCode(2, false), {
      label: "Partly Cloudy",
      category: "partly-cloudy-night",
    });
  });

  it("maps precipitation, fog, snow, storm, and unknown codes", () => {
    assert.deepEqual(describeWmoCode(3, true), { label: "Overcast", category: "cloudy" });
    assert.deepEqual(describeWmoCode(45, true), { label: "Fog", category: "fog" });
    assert.deepEqual(describeWmoCode(48, false), { label: "Rime Fog", category: "fog" });
    assert.deepEqual(describeWmoCode(51, true), { label: "Light Drizzle", category: "drizzle" });
    assert.deepEqual(describeWmoCode(56, true), { label: "Light Freezing Drizzle", category: "drizzle" });
    assert.deepEqual(describeWmoCode(63, true), { label: "Moderate Rain", category: "rain" });
    assert.deepEqual(describeWmoCode(82, false), { label: "Heavy Rain Showers", category: "rain" });
    assert.deepEqual(describeWmoCode(73, true), { label: "Moderate Snow", category: "snow" });
    assert.deepEqual(describeWmoCode(86, false), { label: "Heavy Snow Showers", category: "snow" });
    assert.deepEqual(describeWmoCode(95, true), { label: "Thunderstorm", category: "thunderstorm" });
    assert.deepEqual(describeWmoCode(99, false), {
      label: "Severe Thunderstorm with Hail",
      category: "thunderstorm",
    });
    assert.deepEqual(describeWmoCode(999, true), {
      label: "Unknown Conditions",
      category: "cloudy",
    });
  });
});

describe("fetchWeatherByZip", () => {
  it("rejects invalid ZIP codes without making network requests", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      throw new Error("should not be called");
    };

    const result = await fetchWeatherByZip("abc", { fetchImpl });

    assert.equal(calls, 0);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /valid 5-digit US ZIP code/i);
    }
  });

  it("fetches ZIP coordinates from Zippopotam and weather from Open-Meteo", async () => {
    const requestedUrls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);

      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return jsonResponse(SAMPLE_ZIPPOPOTAM_10001);
      }
      if (url.startsWith("https://api.open-meteo.com/v1/forecast")) {
        return jsonResponse(SAMPLE_FORECAST);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const fixedNow = new Date("2026-12-20T17:30:00.000Z");
    const result = await fetchWeatherByZip(" 10001-5555 ", {
      fetchImpl,
      now: () => fixedNow,
    });

    assert.equal(requestedUrls.length, 2);
    assert.equal(requestedUrls[0], "https://api.zippopotam.us/us/10001");

    const forecastUrl = new URL(requestedUrls[1] ?? "");
    assert.equal(forecastUrl.searchParams.get("latitude"), "40.7484");
    assert.equal(forecastUrl.searchParams.get("longitude"), "-73.9967");
    assert.equal(forecastUrl.searchParams.get("temperature_unit"), "fahrenheit");
    assert.equal(forecastUrl.searchParams.get("wind_speed_unit"), "mph");
    assert.equal(forecastUrl.searchParams.get("precipitation_unit"), "inch");

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.deepEqual(result.data.location, {
        zip: "10001",
        city: "New York City",
        state: "NY",
        latitude: 40.7484,
        longitude: -73.9967,
      });
      assert.deepEqual(result.data.current, {
        temperatureF: 39.7,
        feelsLikeF: 29.2,
        highF: 43.1,
        lowF: 28.9,
        humidityPercent: 43,
        windSpeedMph: 11.9,
        windDirectionDeg: 254,
        windCompass: "WSW",
        cloudCoverPercent: 9,
        precipitationInches: 0,
        visibilityMeters: 24140,
        weatherCode: 0,
        conditionLabel: "Clear Sky",
        category: "clear-day",
        isDay: true,
        observedAt: "2026-12-20T12:15",
        timezone: "America/New_York",
        timezoneAbbreviation: "GMT-5",
      });
      assert.equal(result.data.fetchedAt, "2026-12-20T17:30:00.000Z");
      assert.equal(result.data.astronomy.computedAt, "2026-12-20T17:30:00.000Z");
      assert.equal(result.data.astronomy.sun.isAboveHorizon, true);
      assert.equal(result.data.astronomy.sun.azimuthCompass, "S");
      assert.ok(result.data.astronomy.sun.altitudeDeg > 24 && result.data.astronomy.sun.altitudeDeg < 27);
      assert.ok(result.data.astronomy.sun.sunrise !== null);
      assert.ok(result.data.astronomy.sun.sunset !== null);
      assert.equal(result.data.astronomy.moon.isAboveHorizon, false);
      assert.equal(result.data.astronomy.moon.phaseLabel, "Waxing Gibbous");
      assert.equal(result.data.astronomy.sun.path.length, 49);
      assert.equal(result.data.astronomy.moon.path.length, 49);
    }
  });

  it("handles missing daily high/low and night-time conditions", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return jsonResponse({
          places: [
            {
              "place name": "Fairbanks",
              longitude: "-147.7164",
              latitude: "64.8378",
              state: "Alaska",
              "state abbreviation": "",
            },
          ],
        });
      }
      return jsonResponse({
        timezone: "America/Anchorage",
        timezone_abbreviation: "GMT-9",
        current: {
          time: "2026-12-20T22:00",
          temperature_2m: -12.4,
          relative_humidity_2m: 70,
          apparent_temperature: -22.1,
          is_day: 0,
          precipitation: 0.1,
          weather_code: 0,
          cloud_cover: 5,
          wind_speed_10m: 6.2,
          wind_direction_10m: 0,
        },
      });
    };

    const result = await fetchWeatherByZip("99701", { fetchImpl });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.location.state, "Alaska");
      assert.equal(result.data.current.highF, null);
      assert.equal(result.data.current.lowF, null);
      assert.equal(result.data.current.isDay, false);
      assert.equal(result.data.current.conditionLabel, "Clear Night");
      assert.equal(result.data.current.category, "clear-night");
    }
  });

  it("falls back to Open-Meteo geocoding when Zippopotam returns 404", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return new Response("Not Found", { status: 404 });
      }
      if (url.startsWith("https://geocoding-api.open-meteo.com/v1/search")) {
        return jsonResponse({
          results: [
            {
              name: "Washington D.C.",
              latitude: 38.8951,
              longitude: -77.0364,
              admin1: "District of Columbia",
              country_code: "US",
            },
          ],
        });
      }
      return jsonResponse(SAMPLE_FORECAST);
    };

    const result = await fetchWeatherByZip("20500", { fetchImpl });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.location.city, "Washington D.C.");
      assert.equal(result.data.location.state, "DC");
    }
  });

  it("falls back to Open-Meteo geocoding when Zippopotam fails with a 500", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return new Response("Server Error", { status: 500 });
      }
      if (url.startsWith("https://geocoding-api.open-meteo.com/v1/search")) {
        return jsonResponse({
          results: [
            {
              name: "Austin",
              latitude: 30.2672,
              longitude: -97.7431,
              admin1: "Texas",
              country_code: "US",
            },
          ],
        });
      }
      return jsonResponse(SAMPLE_FORECAST);
    };

    const result = await fetchWeatherByZip("78701", { fetchImpl });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.location.city, "Austin");
      assert.equal(result.data.location.state, "TX");
    }
  });

  it("returns not-found error when neither geocoder finds the ZIP code", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return new Response("Not Found", { status: 404 });
      }
      return jsonResponse({});
    };

    const result = await fetchWeatherByZip("00000", { fetchImpl });

    assert.deepEqual(result, {
      ok: false,
      error: "No US location found for ZIP code 00000.",
    });
  });

  it("treats malformed Zippopotam coordinates as missing and falls back cleanly", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return jsonResponse({
          places: [
            {
              "place name": "Broken",
              longitude: "not-a-number",
              latitude: "40.0",
              state: "New York",
              "state abbreviation": "NY",
            },
          ],
        });
      }
      return jsonResponse({ results: [] });
    };

    const result = await fetchWeatherByZip("12345", { fetchImpl });

    assert.deepEqual(result, {
      ok: false,
      error: "No US location found for ZIP code 12345.",
    });
  });

  it("reports a service error if Zippopotam errors and Open-Meteo has no match", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return new Response("Service Unavailable", { status: 503 });
      }
      return jsonResponse({});
    };

    const result = await fetchWeatherByZip("96753", { fetchImpl });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /Unable to reach the weather service/i);
    }
  });

  it("returns a timeout error message when fetch rejects with TimeoutError", async () => {
    const fetchImpl: typeof fetch = async () => {
      const timeoutErr = new Error("The operation was aborted due to timeout");
      timeoutErr.name = "TimeoutError";
      throw timeoutErr;
    };

    const result = await fetchWeatherByZip("10001", { fetchImpl });

    assert.deepEqual(result, {
      ok: false,
      error:
        "Weather service timed out. Please check your connection and try again.",
    });
  });

  it("returns a service error when Open-Meteo forecast returns a non-OK status", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return jsonResponse(SAMPLE_ZIPPOPOTAM_10001);
      }
      return new Response("Bad Gateway", { status: 502 });
    };

    const result = await fetchWeatherByZip("10001", { fetchImpl });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /Unable to reach the weather service/i);
    }
  });

  it("returns a service error when Open-Meteo forecast omits current conditions", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.zippopotam.us/us/")) {
        return jsonResponse(SAMPLE_ZIPPOPOTAM_10001);
      }
      return jsonResponse({
        timezone: "America/New_York",
        timezone_abbreviation: "GMT-5",
      });
    };

    const result = await fetchWeatherByZip("10001", { fetchImpl });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /Unable to reach the weather service/i);
    }
  });
});
