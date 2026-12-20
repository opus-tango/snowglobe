import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createSnowglobeTrayIconPng,
  encodePng,
  renderSnowglobeIconRgba,
} from "./tray-icon.js";

describe("tray-icon", () => {
  it("renders a snowglobe icon with transparent corners and visible center", () => {
    const size = 32;
    const rgba = renderSnowglobeIconRgba(size);
    assert.equal(rgba.length, size * size * 4);

    // Top-left corner should be transparent
    assert.equal(rgba[3], 0);

    // Center pixel inside the globe should be opaque (snowflake center)
    const centerIdx = (Math.floor(size * 0.43) * size + Math.floor(size / 2)) * 4;
    assert.ok((rgba[centerIdx + 3] ?? 0) > 200);
  });

  it("encodes a valid PNG with expected IHDR dimensions and chunks", () => {
    const png = createSnowglobeTrayIconPng(16);

    // PNG signature
    assert.deepEqual(
      png.subarray(0, 8),
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );

    // IHDR chunk length (13) and type
    assert.equal(png.readUInt32BE(8), 13);
    assert.equal(png.subarray(12, 16).toString("ascii"), "IHDR");

    // Width and height
    assert.equal(png.readUInt32BE(16), 16);
    assert.equal(png.readUInt32BE(20), 16);

    // Ends with IEND chunk
    assert.equal(png.subarray(png.length - 8, png.length - 4).toString("ascii"), "IEND");
  });

  it("rejects invalid PNG dimensions or buffer sizes", () => {
    assert.throws(() => encodePng(0, 16, new Uint8Array(0)));
    assert.throws(() => encodePng(4, 4, new Uint8Array(10)));
    assert.throws(() => renderSnowglobeIconRgba(0));
  });
});
