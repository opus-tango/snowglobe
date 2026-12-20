import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSnowglobeTrayIconPng } from "../dist/tray-icon.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outPath = path.join(rootDir, "build", "icon.ico");

const ICON_SIZES = [16, 24, 32, 48, 64, 128, 256];

/**
 * Packs multiple PNG frames into a standard Windows `.ico` container.
 */
function buildIco(sizes) {
  const pngs = sizes.map((size) => ({
    size,
    data: createSnowglobeTrayIconPng(size),
  }));

  const headerSize = 6;
  const dirEntrySize = 16;
  const header = Buffer.alloc(headerSize + dirEntrySize * pngs.length);

  // ICONDIR header
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = ICO
  header.writeUInt16LE(pngs.length, 4); // image count

  let offset = header.length;
  for (let i = 0; i < pngs.length; i += 1) {
    const { size, data } = pngs[i];
    const entryOffset = headerSize + i * dirEntrySize;
    header.writeUInt8(size >= 256 ? 0 : size, entryOffset); // width (0 = 256)
    header.writeUInt8(size >= 256 ? 0 : size, entryOffset + 1); // height (0 = 256)
    header.writeUInt8(0, entryOffset + 2); // palette color count
    header.writeUInt8(0, entryOffset + 3); // reserved
    header.writeUInt16LE(1, entryOffset + 4); // color planes
    header.writeUInt16LE(32, entryOffset + 6); // bits per pixel
    header.writeUInt32LE(data.length, entryOffset + 8); // image data size
    header.writeUInt32LE(offset, entryOffset + 12); // image data offset
    offset += data.length;
  }

  return Buffer.concat([header, ...pngs.map((entry) => entry.data)]);
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, buildIco(ICON_SIZES));
console.log(`Generated ${path.relative(rootDir, outPath)} (${ICON_SIZES.join(", ")}px)`);
