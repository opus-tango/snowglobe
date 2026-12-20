import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSkyPathData,
  renderMoonPhaseSvg,
  renderSkyDiagramSvg,
} from "./sky-visual.js";
import type { CelestialData } from "./types.js";

describe("buildSkyPathData", () => {
  it("returns empty string for fewer than 2 points", () => {
    assert.equal(buildSkyPathData([]), "");
    assert.equal(buildSkyPathData([{ azimuthDeg: 180, altitudeDeg: 30 }]), "");
  });

  it("breaks the SVG path when azimuth wraps across North (360° -> 0°)", () => {
    const path = buildSkyPathData([
      { azimuthDeg: 340, altitudeDeg: -10 },
      { azimuthDeg: 355, altitudeDeg: -12 },
      { azimuthDeg: 10, altitudeDeg: -11 },
      { azimuthDeg: 25, altitudeDeg: -8 },
    ]);

    const moveCount = (path.match(/M/g) ?? []).length;
    const lineCount = (path.match(/L/g) ?? []).length;
    assert.equal(moveCount, 2);
    assert.equal(lineCount, 2);
  });
});

describe("renderMoonPhaseSvg", () => {
  it("renders valid SVG for new, partial, and full moon phases", () => {
    const newMoon = renderMoonPhaseSvg(0, true);
    assert.ok(newMoon.includes("<svg"));
    assert.equal(newMoon.includes("<path"), false);

    const fullMoon = renderMoonPhaseSvg(1, false);
    assert.ok(fullMoon.includes('fill="#e2e8f0"'));

    const waxingCrescent = renderMoonPhaseSvg(0.2, true);
    assert.ok(waxingCrescent.includes("<path"));

    const firstQuarter = renderMoonPhaseSvg(0.5, true);
    assert.ok(firstQuarter.includes("<path"));

    const waningGibbous = renderMoonPhaseSvg(0.8, false);
    assert.ok(waningGibbous.includes("<path"));
  });
});

describe("renderSkyDiagramSvg", () => {
  const sampleAstronomy: CelestialData = {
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
      path: [
        { azimuthDeg: 120, altitudeDeg: 0 },
        { azimuthDeg: 180, altitudeDeg: 26 },
        { azimuthDeg: 240, altitudeDeg: 0 },
      ],
    },
    moon: {
      azimuthDeg: 54.6,
      azimuthCompass: "NE",
      altitudeDeg: -8.2,
      isAboveHorizon: false,
      illuminationFraction: 0.84,
      phase: 0.37,
      phaseLabel: "Waxing Gibbous",
      waxing: true,
      distanceKm: 368559,
      moonrise: "2026-12-20T18:19:26.000Z",
      moonset: "2026-12-20T08:17:45.000Z",
      alwaysUp: false,
      alwaysDown: false,
      path: [],
    },
  };

  it("renders accessible sky SVG with compass markers, horizon, and sun/moon indicators", () => {
    const svg = renderSkyDiagramSvg(sampleAstronomy);
    assert.ok(svg.includes('role="img"'));
    assert.ok(svg.includes(">horizon<"));
    assert.ok(svg.includes(">Sun<"));
    assert.ok(svg.includes(">Moon<"));
    assert.ok(svg.includes("25.3 degrees altitude"));
    assert.ok(svg.includes("-8.2 degrees altitude"));
    // Includes sun trajectory path, omits moon path when empty
    assert.equal((svg.match(/<path /g) ?? []).length, 1);
  });
});
