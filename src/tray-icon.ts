import { deflateSync } from "node:zlib";

interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  typeBuf.copy(chunk, 4);
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(chunk, 8);

  const crcInput = chunk.subarray(4, 8 + data.length);
  chunk.writeUInt32BE(crc32(crcInput), 8 + data.length);
  return chunk;
}

/**
 * Encodes an 8-bit RGBA pixel buffer into a PNG using Node's built-in zlib (filter type None).
 * Exists so Snowglobe can generate tray and window icons procedurally without shipping binary assets.
 */
export function encodePng(
  width: number,
  height: number,
  rgba: Uint8Array,
): Buffer {
  if (width <= 0 || height <= 0 || !Number.isInteger(width) || !Number.isInteger(height)) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  if (rgba.length !== width * height * 4) {
    throw new Error(
      `Expected ${width * height * 4} RGBA bytes, got ${rgba.length}`,
    );
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type: None
    const srcOffset = y * stride;
    raw.set(rgba.subarray(srcOffset, srcOffset + stride), rowStart + 1);
  }

  const compressed = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / abLenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function blendOver(dst: RgbaColor, src: RgbaColor): RgbaColor {
  const sa = src.a;
  if (sa <= 0) {
    return dst;
  }
  const outA = sa + dst.a * (1 - sa);
  if (outA <= 0) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  return {
    r: (src.r * sa + dst.r * dst.a * (1 - sa)) / outA,
    g: (src.g * sa + dst.g * dst.a * (1 - sa)) / outA,
    b: (src.b * sa + dst.b * dst.a * (1 - sa)) / outA,
    a: outA,
  };
}

/** Evaluates the procedural snowglobe icon color at normalized `24×24` design coordinates `(u, v)`. */
function sampleSnowglobe(u: number, v: number): RgbaColor {
  // Sample in normalized 24x24 design coordinates matching the Snowglobe logo.
  const cx = 12;
  const cy = 10.3;
  const globeRadius = 8.4;
  const ringHalfWidth = 1.05;

  let color: RgbaColor = { r: 0, g: 0, b: 0, a: 0 };

  // Pedestal base underneath the globe
  if (v >= 17.9 && v <= 22.1) {
    const t = (v - 17.9) / (22.1 - 17.9);
    const halfWidth = 4.6 + t * 2.1;
    if (Math.abs(u - cx) <= halfWidth) {
      const isHighlight = v <= 19.2;
      color = isHighlight
        ? { r: 125, g: 211, b: 252, a: 1 } // sky-300
        : { r: 2, g: 132, b: 199, a: 1 }; // sky-600
    }
  }

  // Dark circular globe fill so the icon has strong contrast on light & dark taskbars
  const distFromCenter = Math.hypot(u - cx, v - cy);
  if (distFromCenter <= globeRadius) {
    const glow = Math.max(0, 1 - Math.hypot(u - (cx - 2.4), v - (cy - 2.8)) / 11);
    const fill: RgbaColor = {
      r: 15 + glow * 22,
      g: 23 + glow * 45,
      b: 42 + glow * 68,
      a: 0.96,
    };
    color = blendOver(color, fill);
  }

  // Sky-blue circular globe rim
  if (Math.abs(distFromCenter - globeRadius) <= ringHalfWidth) {
    color = blendOver(color, { r: 56, g: 189, b: 248, a: 1 }); // sky-400
  }

  // Crisp 6-spoke snowflake inside the globe
  const armLen = 4.3;
  const strokeHalfWidth = 0.92;
  let minSnowflakeDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 3; i += 1) {
    const angle = (i * Math.PI) / 3;
    const dx = Math.sin(angle) * armLen;
    const dy = Math.cos(angle) * armLen;
    const d = distToSegment(u, v, cx - dx, cy - dy, cx + dx, cy + dy);
    if (d < minSnowflakeDist) {
      minSnowflakeDist = d;
    }
  }

  if (minSnowflakeDist <= strokeHalfWidth) {
    color = blendOver(color, { r: 240, g: 249, b: 255, a: 1 }); // sky-50
  }

  return color;
}

/**
 * Rasterizes the snowglobe icon into a `size × size` RGBA buffer using 4×4 supersampling
 * with premultiplied alpha averaging so 16px and 32px tray icons have clean anti-aliased edges.
 */
export function renderSnowglobeIconRgba(size: number): Uint8Array {
  if (size <= 0 || !Number.isInteger(size)) {
    throw new Error(`Invalid icon size: ${size}`);
  }

  const rgba = new Uint8Array(size * size * 4);
  const subSamples = 4;
  const sampleWeight = 1 / (subSamples * subSamples);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let premulR = 0;
      let premulG = 0;
      let premulB = 0;
      let alphaSum = 0;

      for (let sy = 0; sy < subSamples; sy += 1) {
        for (let sx = 0; sx < subSamples; sx += 1) {
          const u = ((x + (sx + 0.5) / subSamples) / size) * 24;
          const v = ((y + (sy + 0.5) / subSamples) / size) * 24;
          const s = sampleSnowglobe(u, v);
          premulR += s.r * s.a * sampleWeight;
          premulG += s.g * s.a * sampleWeight;
          premulB += s.b * s.a * sampleWeight;
          alphaSum += s.a * sampleWeight;
        }
      }

      const idx = (y * size + x) * 4;
      if (alphaSum > 0) {
        rgba[idx] = Math.min(255, Math.round(premulR / alphaSum));
        rgba[idx + 1] = Math.min(255, Math.round(premulG / alphaSum));
        rgba[idx + 2] = Math.min(255, Math.round(premulB / alphaSum));
        rgba[idx + 3] = Math.min(255, Math.round(alphaSum * 255));
      }
    }
  }

  return rgba;
}

export function createSnowglobeTrayIconPng(size = 32): Buffer {
  const rgba = renderSnowglobeIconRgba(size);
  return encodePng(size, size, rgba);
}
