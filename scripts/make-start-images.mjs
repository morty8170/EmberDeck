// Draws the pictures an iPhone or iPad shows between the tap on EmberDeck's icon and the page (apple-touch-startup-image):
// the ground and the mark of the page's own start screen (src/ui/remote.html), at the same place, so nothing moves when the
// page takes over. iOS wants one real PNG file for each screen in exactly its pixels, and scales none.
//
//   node scripts/make-start-images.mjs            draws src/ui/public/icons/start-<w>x<h>.png and prints the lines for remote.html
//
// A new device: add its screen here, run it, and put the printed lines into remote.html. remoteHtml.test.ts holds both
// together. Until then a new device shows the plain ground of the system for that moment.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

/** Screens of the devices that run iOS or iPadOS 17 and later: CSS pixels upright, pixels per CSS pixel. */
const phones = [[375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2], [414, 896, 3], [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3]];
const tablets = [[744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2], [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2]];
// An iPhone's Home Screen is always upright, an iPad's is not.
const screens = [...phones.map((s) => ({ s, turned: false })), ...tablets.flatMap((s) => [{ s, turned: false }, { s, turned: true }])];

const ground = [0x10, 0x11, 0x14];
/** The mark as in remote.html: nine squares on a field of 120, 72 CSS px large. */
const cells = [["ff7a59", 0, 0], ["f56b67", 1, 0], ["eb5c74", 2, 0], ["f56b67", 0, 1], ["eb5c74", 1, 1], ["3a2f40", 2, 1], ["eb5c74", 0, 2], ["e04c82", 1, 2], ["d63d8f", 2, 2]]
  .map(([hex, x, y]) => ({ rgb: [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)), x: 7.5 + 37.5 * x, y: 7.5 + 37.5 * y }));
const MARK = 72, FIELD = 120, SIDE = 30, ROUND = 8.75;
/** The start screen's column (mark 72, name 24 × 1.45, text 16 × 1.45, two gaps of 12) stands in the middle of the page. */
const ABOVE_MIDDLE = (MARK + 24 * 1.45 + 16 * 1.45 + 24) / 2;
const STEPS = 4;

/** How much of the pixel at (x, y) of the mark's field the square at `cell` covers, in steps of 1/16. */
function covered(cell, x, y, size) {
  let inside = 0;
  for (let i = 0; i < STEPS; i++) for (let j = 0; j < STEPS; j++) {
    const px = x + ((i + 0.5) / STEPS) * size - cell.x, py = y + ((j + 0.5) / STEPS) * size - cell.y;
    if (px < 0 || py < 0 || px > SIDE || py > SIDE) continue;
    const dx = Math.max(ROUND - px, px - (SIDE - ROUND), 0), dy = Math.max(ROUND - py, py - (SIDE - ROUND), 0);
    if (dx * dx + dy * dy <= ROUND * ROUND) inside++;
  }
  return inside / (STEPS * STEPS);
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]), out = Buffer.alloc(body.length + 8);
  let crc = 0xffffffff;
  for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

function picture(width, height, ratio) {
  const palette = new Map([[ground.join(), 0]]), rows = Buffer.alloc((width + 1) * height);
  const size = Math.round(MARK * ratio), left = Math.round((width - size) / 2), top = Math.round(height / 2 - ABOVE_MIDDLE * ratio), step = FIELD / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x * step, fy = y * step;
    const cell = cells.find((c) => fx + step > c.x && fx < c.x + SIDE && fy + step > c.y && fy < c.y + SIDE);
    const share = cell ? covered(cell, fx, fy, step) : 0;
    if (!share) continue;
    const colour = ground.map((g, i) => Math.round(g + (cell.rgb[i] - g) * share)).join();
    if (!palette.has(colour)) palette.set(colour, palette.size);
    rows[(top + y) * (width + 1) + 1 + left + x] = palette.get(colour);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4);
  head.set([8, 3, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head),
    chunk("PLTE", Buffer.from([...palette.keys()].flatMap((c) => c.split(",").map(Number)))), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const folder = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "ui", "public", "icons");
mkdirSync(folder, { recursive: true });
for (const name of readdirSync(folder)) if (/^start-\d+x\d+\.png$/.test(name)) rmSync(join(folder, name));
for (const { s: [w, h, ratio], turned } of screens) {
  const [across, down] = turned ? [h, w] : [w, h], name = `start-${across * ratio}x${down * ratio}.png`;
  writeFileSync(join(folder, name), picture(across * ratio, down * ratio, ratio));
  console.log(`<link rel="apple-touch-startup-image" media="screen and (device-width:${w}px) and (device-height:${h}px) and (-webkit-device-pixel-ratio:${ratio}) and (orientation:${turned ? "landscape" : "portrait"})" href="./icons/${name}"/>`);
}
