import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCustomWeatherData } from "./custom.js";
import {
  WEATHER_REFRESH_INTERVAL_MS,
  buildOverlayRenderFrames,
  computeFogDensity,
  computePrecipitationTarget,
  computeTemperatureTarget,
  computeWindHorizontalVelocity,
  createOverlaySimulation,
  easeTowards,
  getTargetParticleCount,
  mapCelestialToEdge,
  setOverlayWeatherTarget,
  shouldContinueAnimating,
  stepOverlaySimulation,
} from "./overlay-logic.js";

const VIEWPORT = { width: 1920, height: 1080 };

describe("overlay refresh cadence", () => {
  it("fetches weather every 10–15 minutes independently of animation", () => {
    const minutes = WEATHER_REFRESH_INTERVAL_MS / 60_000;
    assert.ok(minutes >= 10 && minutes <= 15, `expected 10..15 min, got ${minutes}`);
  });
});

describe("mapCelestialToEdge (sun and moon)", () => {
  it("hides bodies when below the horizon", () => {
    const hidden = mapCelestialToEdge(
      "sun",
      { azimuthDeg: 180, altitudeDeg: -5, isAboveHorizon: false },
      VIEWPORT,
      0,
      false,
    );
    assert.equal(hidden.visible, false);
    assert.equal(hidden.glowStrength, 0);
    assert.equal(hidden.rayVisibility, 0);
  });

  it("maps compass direction to screen edge for an ostensibly south-facing view", () => {
    const east = mapCelestialToEdge(
      "sun",
      { azimuthDeg: 90, altitudeDeg: 15, isAboveHorizon: true },
      VIEWPORT,
      0,
      true,
    );
    const south = mapCelestialToEdge(
      "sun",
      { azimuthDeg: 180, altitudeDeg: 60, isAboveHorizon: true },
      VIEWPORT,
      0,
      true,
    );
    const west = mapCelestialToEdge(
      "sun",
      { azimuthDeg: 270, altitudeDeg: 15, isAboveHorizon: true },
      VIEWPORT,
      0,
      true,
    );

    assert.equal(east.edge, "left");
    assert.equal(east.x, 0);
    assert.equal(south.edge, "top");
    assert.ok(Math.abs(south.x - VIEWPORT.width / 2) < 1);
    assert.equal(south.y, 0);
    assert.equal(west.edge, "right");
    assert.equal(west.x, VIEWPORT.width);
  });

  it("uses elevation to control ray angle from shallow at low altitude to steep at high altitude", () => {
    const lowEast = mapCelestialToEdge(
      "sun",
      { azimuthDeg: 90, altitudeDeg: 10, isAboveHorizon: true },
      VIEWPORT,
      0,
      true,
    );
    const highEast = mapCelestialToEdge(
      "sun",
      { azimuthDeg: 90, altitudeDeg: 70, isAboveHorizon: true },
      VIEWPORT,
      0,
      true,
    );

    // From left edge (East), rays point right-and-down; higher altitude points more steeply downward (larger angle toward PI/2).
    assert.ok(lowEast.rayAngleRad > 0 && lowEast.rayAngleRad < Math.PI / 4);
    assert.ok(highEast.rayAngleRad > lowEast.rayAngleRad);
    assert.ok(highEast.rayAngleRad < Math.PI / 2);
  });

  it("hides rays and softens the sun and moon glow under heavy cloud cover", () => {
    const body = { azimuthDeg: 180, altitudeDeg: 45, isAboveHorizon: true };
    for (const kind of ["sun", "moon"] as const) {
      const clear = mapCelestialToEdge(kind, body, VIEWPORT, 0, kind === "sun");
      const overcast = mapCelestialToEdge(kind, body, VIEWPORT, 1, kind === "sun");

      assert.ok(clear.rayVisibility > 0.9);
      assert.equal(clear.glowStrength, 1);
      assert.equal(overcast.rayVisibility, 0);
      assert.ok(overcast.glowStrength > 0.5 && overcast.glowStrength < 0.65);
    }
  });
});

describe("sun rays in calm weather", () => {
  function sample(cloudDensity: number) {
    const sim = createOverlaySimulation(VIEWPORT);
    sim.target.hasWeather = true;
    sim.target.sun = { azimuthDeg: 180, altitudeDeg: 45, isAboveHorizon: true };
    sim.target.cloudDensity = sim.eased.cloudDensity = cloudDensity;
    sim.eased.sunGlowMultiplier = 1;
    const animating = shouldContinueAnimating(sim);
    let peak = 0;
    let visible = 0;
    let breaks = 0;
    let previous = 0;
    for (let i = 0; i < 1200; i++) {
      const { rayVisibility } = buildOverlayRenderFrames(sim).celestial.sun;
      if (rayVisibility > 0) {
        visible++;
        if (previous === 0) breaks++;
      }
      peak = Math.max(peak, rayVisibility);
      previous = rayVisibility;
      stepOverlaySimulation(sim, 0.1);
    }
    return { animating, peak, visible, breaks };
  }

  it("keeps rays steady through 30% and off at 100% without redrawing", () => {
    for (const cover of [0, 0.29, 0.3]) {
      assert.deepEqual(sample(cover), { animating: false, peak: 1, visible: 1200, breaks: 1 });
    }
    assert.deepEqual(sample(1), { animating: false, peak: 0, visible: 0, breaks: 0 });
  });

  it("produces dimmer, shorter and less frequent breaks as cloud cover rises", () => {
    const scattered = sample(0.5);
    const mostlyCloudy = sample(0.85);
    assert.ok(scattered.animating && mostlyCloudy.animating);
    assert.ok(scattered.peak < 1 && scattered.peak > mostlyCloudy.peak && mostlyCloudy.peak > 0);
    assert.ok(scattered.visible < 1200 && scattered.visible > mostlyCloudy.visible);
    assert.ok(scattered.breaks > mostlyCloudy.breaks && mostlyCloudy.breaks > 1);
    assert.ok(sample(0.99).peak > 0);
  });
});

describe("computeTemperatureTarget", () => {
  it("shows strictly no indication from 38°F through 68°F inclusive", () => {
    for (const tempF of [38, 45, 55, 68]) {
      const result = computeTemperatureTarget(tempF, 95);
      assert.equal(result.tone, "none", `expected no tone at ${tempF}°F`);
      assert.equal(result.intensity, 0);
      assert.equal(result.humidityAccent, 0);
    }
  });

  it("scales hot orange glow above 68°F and includes water drop accent when humidity is high", () => {
    const warmDry = computeTemperatureTarget(78, 35);
    const scorchingHumid = computeTemperatureTarget(100, 88);

    assert.equal(warmDry.tone, "hot");
    assert.ok(warmDry.intensity > 0 && warmDry.intensity < 0.5);
    assert.equal(warmDry.humidityAccent, 0);

    assert.equal(scorchingHumid.tone, "hot");
    assert.ok(scorchingHumid.intensity > warmDry.intensity);
    assert.ok(scorchingHumid.humidityAccent > 0.7);
  });

  it("scales cold light blue glow below 38°F and includes frost crystal accent when humidity is high", () => {
    const chillyDry = computeTemperatureTarget(30, 40);
    const frigidHumid = computeTemperatureTarget(5, 90);

    assert.equal(chillyDry.tone, "cold");
    assert.ok(chillyDry.intensity > 0 && chillyDry.intensity < 0.5);
    assert.equal(chillyDry.humidityAccent, 0);

    assert.equal(frigidHumid.tone, "cold");
    assert.ok(frigidHumid.intensity > chillyDry.intensity);
    assert.ok(frigidHumid.humidityAccent > 0.8);
  });
});

describe("computeWindHorizontalVelocity (ostensibly south view)", () => {
  it("maps east wind to rightward (+x) and west wind to leftward (-x)", () => {
    const eastWind = computeWindHorizontalVelocity(15, 90);
    const westWind = computeWindHorizontalVelocity(15, 270);
    const fasterEast = computeWindHorizontalVelocity(30, 90);

    assert.ok(eastWind.vxPxPerSec > 0);
    assert.ok(westWind.vxPxPerSec < 0);
    assert.ok(Math.abs(eastWind.vxPxPerSec + westWind.vxPxPerSec) < 0.01);
    assert.ok(fasterEast.vxPxPerSec > eastWind.vxPxPerSec);
  });

  it("retains visible horizontal speed for N/S winds and returns 0 when calm", () => {
    const northWind = computeWindHorizontalVelocity(20, 0);
    const calm = computeWindHorizontalVelocity(0, 90);

    assert.ok(Math.abs(northWind.vxPxPerSec) > 20);
    assert.equal(calm.vxPxPerSec, 0);
    assert.equal(calm.directionSign, 0);
  });
});

describe("computeFogDensity", () => {
  it("detects fog from WMO codes 45/48 and from low API visibility", () => {
    assert.equal(computeFogDensity(0, 24000), 0);
    assert.equal(computeFogDensity(0, null), 0);
    assert.ok(computeFogDensity(45, null) > 0.6);
    assert.ok(computeFogDensity(48, null) > computeFogDensity(45, null));
    assert.ok(computeFogDensity(0, 800) > 0.5);
    assert.equal(computeFogDensity(0, 150), 1);
  });
});

describe("precipitation classification & modest counts", () => {
  it("classifies rain and snow and keeps particle counts modest", () => {
    const rain = computePrecipitationTarget({
      weatherCode: 61,
      precipitationInches: 0.1,
      temperatureF: 52,
    });
    const snow = computePrecipitationTarget({
      weatherCode: 73,
      precipitationInches: 0.2,
      temperatureF: 26,
    });
    const clear = computePrecipitationTarget({
      weatherCode: 0,
      precipitationInches: 0,
      temperatureF: 60,
    });

    assert.equal(rain.kind, "rain");
    assert.equal(snow.kind, "snow");
    assert.equal(clear.kind, "none");

    const rainCount = getTargetParticleCount("rain", rain.intensity);
    const snowCount = getTargetParticleCount("snow", snow.intensity);
    assert.ok(rainCount >= 40 && rainCount <= 46);
    assert.ok(snowCount >= 44 && snowCount <= 50);
    assert.equal(getTargetParticleCount("rain", 1), 76);
    assert.equal(getTargetParticleCount("snow", 1), 67);
    assert.equal(getTargetParticleCount("none", 0), 0);
  });
});

describe("cloud easing & idle animation stopping", () => {
  it("keeps cloud spacing comparable on wide displays", () => {
    const standard = createOverlaySimulation(VIEWPORT);
    const wide = createOverlaySimulation({ width: 3840, height: 1080 });
    const ratio = wide.clouds.length / standard.clouds.length;
    assert.ok(ratio >= 1.5 && ratio <= 2);
  });

  it("eases cloud cover smoothly instead of jumping abruptly", () => {
    const sim = createOverlaySimulation(VIEWPORT);
    const cloudy = buildCustomWeatherData({
      temperatureF: 55,
      feelsLikeF: 55,
      highF: 60,
      lowF: 50,
      humidityPercent: 50,
      windSpeedMph: 10,
      windDirectionDeg: 90,
      cloudCoverPercent: 100,
      precipitationInches: 0,
      weatherCode: 3,
      isDay: true,
      sunAltitudeDeg: 40,
      sunAzimuthDeg: 180,
      moonAltitudeDeg: -20,
      moonAzimuthDeg: 0,
      moonPhase: 0.5,
    });

    setOverlayWeatherTarget(sim, cloudy);
    stepOverlaySimulation(sim, 0.1);
    assert.ok(
      sim.eased.cloudDensity > 0 && sim.eased.cloudDensity < 0.3,
      `expected gradual ease, got ${sim.eased.cloudDensity}`,
    );

    // Step multiple seconds to converge
    for (let i = 0; i < 80; i += 1) {
      stepOverlaySimulation(sim, 0.1);
    }
    assert.equal(sim.eased.cloudDensity, 1);
  });

  it("stops animating completely once eased values settle and nothing is moving", () => {
    const sim = createOverlaySimulation(VIEWPORT);
    const calmClear = buildCustomWeatherData({
      temperatureF: 58,
      feelsLikeF: 58,
      highF: 65,
      lowF: 50,
      humidityPercent: 45,
      windSpeedMph: 0,
      windDirectionDeg: 180,
      cloudCoverPercent: 0,
      precipitationInches: 0,
      weatherCode: 0,
      isDay: true,
      sunAltitudeDeg: 50,
      sunAzimuthDeg: 180,
      moonAltitudeDeg: -10,
      moonAzimuthDeg: 0,
      moonPhase: 0.5,
    });

    setOverlayWeatherTarget(sim, calmClear);
    assert.equal(shouldContinueAnimating(sim), true, "animates while easing sun glow in");

    for (let i = 0; i < 120; i += 1) {
      stepOverlaySimulation(sim, 0.1);
    }
    assert.equal(
      shouldContinueAnimating(sim),
      false,
      "must stop redrawing once calm clear scene has settled",
    );

    const frames = buildOverlayRenderFrames(sim);
    assert.equal(frames.celestial.sun.visible, true);
    assert.equal(frames.temperature.tone, "none");
    assert.equal(frames.precipitation.kind, "none");
  });

  it("continues animating while rain/snow or wind-driven clouds/fog are active", () => {
    const sim = createOverlaySimulation(VIEWPORT);
    const rainy = buildCustomWeatherData({
      temperatureF: 50,
      feelsLikeF: 48,
      highF: 55,
      lowF: 44,
      humidityPercent: 85,
      windSpeedMph: 12,
      windDirectionDeg: 270,
      cloudCoverPercent: 80,
      precipitationInches: 0.2,
      weatherCode: 61,
      isDay: true,
      sunAltitudeDeg: 30,
      sunAzimuthDeg: 160,
      moonAltitudeDeg: -10,
      moonAzimuthDeg: 0,
      moonPhase: 0.2,
    });

    setOverlayWeatherTarget(sim, rainy);
    for (let i = 0; i < 100; i += 1) {
      stepOverlaySimulation(sim, 0.1);
    }

    assert.equal(shouldContinueAnimating(sim), true);
    assert.ok(sim.particles.length > 0);
  });

  it("easeTowards snaps cleanly within epsilon", () => {
    assert.equal(easeTowards(0.999, 1, 1.5, 0.016), 1);
  });
});
