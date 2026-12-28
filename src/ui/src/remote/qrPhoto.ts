// Reads the PC's pairing code from a photo (PairScreen.tsx on an iPhone or iPad): over plain HTTP a page gets no live camera,
// but a picture from the camera or the photo library it does. The picture stays in this page's memory: drawn smaller on a
// canvas, searched for a QR code by the library that draws the PC's own one, and let go. Only a code of this very page's
// address counts, so a photographed code never leads anywhere else. Loaded when the first photo is chosen.
import decodeQR from "qr/decode.js";
import { pairSecretOf } from "./pairing";

/** "none": no code to be seen; "other": a code, but none of EmberDeck's pairing; "address": EmberDeck's, but of another
 * address than this page's (the PC has a new one, or it is another PC); "unreadable": no picture the browser can show. */
export type PhotoProblem = "none" | "other" | "address" | "unreadable";
export type PhotoResult = { secret: string } | { problem: PhotoProblem };
interface Pixels { width: number; height: number; data: Uint8ClampedArray }

/** The long side a photo is searched at first, and once more when nothing was found (a code far away). */
const SIDES = [1_600, 2_800];
/** How long a search may take beyond its first pass. */
const SEARCH_MS = 900;

export function sizesToTry(width: number, height: number): { width: number; height: number }[] {
  const long = Math.max(width, height);
  if (!(Math.min(width, height) > 0)) return [];
  return [...new Set(SIDES.map((side) => Math.min(side, long)))].map((side) => ({ width: Math.round((width * side) / long), height: Math.round((height * side) / long) }));
}

/** The secret in a code's text, for a page at `origin`. */
function secretIn(text: string, origin: string): PhotoResult {
  let url: URL;
  try { url = new URL(text); } catch { return { problem: "other" }; }
  const secret = pairSecretOf(url.hash);
  if (!secret || url.protocol !== "http:" || url.pathname !== "/" || url.search || url.username || url.password) return { problem: "other" };
  return url.origin === origin ? { secret } : { problem: "address" };
}

/** The picture in grey, turned by `degrees` and stretched upwards by `tall`, about its middle. */
function seen({ width, height, data }: Pixels, degrees: number, tall: number): Pixels {
  const turn = (degrees * Math.PI) / 180, c = Math.cos(turn), s = Math.sin(turn);
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
  const w = Math.round(Math.abs(width * c) + Math.abs(height * s)), h = Math.round((Math.abs(width * s) + Math.abs(height * c)) * tall);
  const out = new Uint32Array(w * h).fill(0xff808080);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x - w / 2, Y = (y - h / 2) / tall, u = X * c + Y * s + width / 2 - 0.5, v = Y * c - X * s + height / 2 - 0.5, left = Math.floor(u), top = Math.floor(v);
    if (left < 0 || top < 0 || left >= width - 1 || top >= height - 1) continue;
    const at = top * width + left, a = u - left, b = v - top;
    const value = Math.round((grey[at] * (1 - a) + grey[at + 1] * a) * (1 - b) + (grey[at + width] * (1 - a) + grey[at + width + 1] * a) * b);
    out[y * w + x] = 0xff000000 | (value * 0x010101);
  }
  return { width: w, height: h, data: new Uint8ClampedArray(out.buffer) };
}

/** Nobody holds a phone exactly before the screen, and the library misses some codes it sees at an angle: it finds them on the
 * same picture turned or stretched. Measured with drawn photos from 150 directions, up to 35° beside and above the code, the
 * phone turned up to 20°: 93 are read as they are, 125 with the first of these, 147 with all four. */
const views: readonly (readonly [degrees: number, tall: number])[] = [[90, 1], [0, 1.3], [30, 1], [45, 1.4]];

/** `brief`: as it is and on its side only (a large picture, which was searched smaller already). */
export function readPixels(image: Pixels, origin: string, brief = false): PhotoResult {
  const look = (picture: Pixels) => { try { return secretIn(decodeQR(picture, { format: "RGBA", effort: 8, timeLimit: SEARCH_MS }), origin); } catch { return null; } };
  let result = look(image);
  for (const [degrees, tall] of brief ? views.slice(0, 1) : views) result ??= look(seen(image, degrees, tall));
  return result ?? { problem: "none" };
}

function shown(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), image = new Image();
    const end = (done: () => void) => { URL.revokeObjectURL(url); done(); };
    image.onload = () => end(() => resolve(image));
    image.onerror = () => end(() => reject(new Error("no picture")));
    image.src = url;
  });
}

export async function readPhoto(file: Blob, origin: string): Promise<PhotoResult> {
  let image: HTMLImageElement;
  try { image = await shown(file); } catch { return { problem: "unreadable" }; }
  const canvas = document.createElement("canvas");
  const paper = canvas.getContext("2d", { willReadFrequently: true });
  let result: PhotoResult = { problem: "unreadable" };
  for (const [round, { width, height }] of (paper ? sizesToTry(image.naturalWidth, image.naturalHeight) : []).entries()) {
    canvas.width = width; canvas.height = height;
    paper!.drawImage(image, 0, 0, width, height);
    result = readPixels(paper!.getImageData(0, 0, width, height), origin, round > 0);
    if (!("problem" in result) || result.problem !== "none") break;
  }
  // iOS counts a canvas's memory until it is small again.
  canvas.width = canvas.height = 0;
  return result;
}
