// The QR code read from a photo of the PC's screen (qrPhoto.ts). The pictures are drawn here: the pairing dialog's own code
// on a dim screen, turned, small, seen from the side, with noise, and codes that are none of EmberDeck's.
import encodeQR from "qr";
import { describe, expect, it } from "vitest";
import vector from "./protocol-vector-v1.json";
import { readPixels, sizesToTry } from "./qrPhoto";

const ORIGIN = "http://192.0.2.10:47823";
const link = (origin = ORIGIN) => `${origin}/#pair=${vector.secretS}`;

/** The plane's coordinates (0…1) for a picture's pixel, from where the plane's corners are in the picture. */
function planeOf(corners: [number, number][]) {
  const rows: number[][] = corners.flatMap(([x, y], i) => {
    const [u, v] = [[0, 0], [1, 0], [1, 1], [0, 1]][i];
    return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
  });
  for (let i = 0; i < 8; i++) {
    let top = i;
    for (let j = i; j < 8; j++) if (Math.abs(rows[j][i]) > Math.abs(rows[top][i])) top = j;
    [rows[i], rows[top]] = [rows[top], rows[i]];
    for (let j = 0; j < 8; j++) if (j !== i) { const f = rows[j][i] / rows[i][i]; for (let k = i; k < 9; k++) rows[j][k] -= f * rows[i][k]; }
  }
  const h = rows.map((row, i) => row[8] / row[i]);
  return (x: number, y: number) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
}
/** A photo of `text` as a QR code: `width` × `height`, the code `side` px wide in its middle. In degrees: `angle` how the phone
 * is turned, `beside` and `above` from where it looks, from four times the code's width away; `dark`/`light`: the grey
 * of its modules and of its ground. */
function photo(text: string, { width = 900, height = 1200, side = 520, angle = 0, beside = 0, above = 0, dark = 20, light = 235, noise = 0 } = {}) {
  const modules = encodeQR(text, "raw", { ecc: "medium", border: 4 }), n = modules.length;
  const data = new Uint8ClampedArray(width * height * 4);
  const [turn, yaw, pitch] = [angle, beside, above].map((degrees) => (degrees * Math.PI) / 180), far = 4;
  const plane = planeOf([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => {
    const X = x * Math.cos(turn) - y * Math.sin(turn), Y = x * Math.sin(turn) + y * Math.cos(turn), away = far - X * Math.sin(yaw) + Y * Math.sin(pitch);
    return [width / 2 + (side * far * X * Math.cos(yaw)) / away, height / 2 + (side * far * Y * Math.cos(pitch)) / away];
  }));
  let random = 1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [across, down] = plane(x, y);
    const inside = across >= 0 && across < 1 && down >= 0 && down < 1;
    random = (random * 1103515245 + 12345) & 0x7fffffff;
    const grey = (inside ? (modules[Math.floor(down * n)][Math.floor(across * n)] ? dark : light) : 70) + (random / 0x7fffffff - 0.5) * noise;
    const at = (y * width + x) * 4;
    data[at] = data[at + 1] = data[at + 2] = grey;
    data[at + 3] = 255;
  }
  return { width, height, data };
}

describe("the QR code on a photo", () => {
  it("gives the pairing secret, however the phone was held", () => {
    const views = { straight: {}, "on its side": { angle: 90 }, "upside down": { angle: 180 }, crooked: { angle: 17 }, "from the side": { beside: 40 }, "from above": { above: 40 }, "from a corner": { beside: 20, above: 20, angle: 12 }, "from below, turned": { beside: 20, above: -35, angle: 8 }, small: { side: 240 },
      dim: { dark: 30, light: 120 }, "in bad light": { noise: 60 }, "held across": { width: 1600, height: 900 } };
    for (const [view, how] of Object.entries(views)) expect([view, readPixels(photo(link(), how), ORIGIN)]).toEqual([view, { secret: vector.secretS }]);
  });

  it("takes a code of this page's own address only, and says what else it saw", () => {
    const seen = (text: string) => readPixels(photo(text), ORIGIN);
    // The PC at a new address, another PC, the PC's address for the road.
    for (const origin of ["http://192.0.2.77:47823", "http://192.0.2.10:47824", "http://198.51.100.7:47823"]) expect([origin, seen(link(origin))]).toEqual([origin, { problem: "address" }]);
    // No code of EmberDeck: a web page, one that only looks like it, a Wi-Fi, a text.
    for (const text of ["https://example.com/", `https://192.0.2.10:47823/#pair=${vector.secretS}`, `${ORIGIN}/other#pair=${vector.secretS}`, `${ORIGIN}/?x=1#pair=${vector.secretS}`,
      `http://user@192.0.2.10:47823/#pair=${vector.secretS}`, `${ORIGIN}/#pair=short`, `${ORIGIN}/#diag`, "WIFI:S:Demo;T:WPA;P:example;;", "Hallo"]) expect([text, seen(text)]).toEqual([text, { problem: "other" }]);
  });

  it("says when there is no code on it", () => {
    const { width, height } = { width: 400, height: 300 };
    expect(readPixels({ width, height, data: new Uint8ClampedArray(width * height * 4).fill(200) }, ORIGIN)).toEqual({ problem: "none" });
    expect(readPixels({ width: 4, height: 4, data: new Uint8ClampedArray(64) }, ORIGIN)).toEqual({ problem: "none" });
  });

  it("looks at a large photo smaller first, then once more in detail, never larger than it is", () => {
    expect(sizesToTry(4032, 3024)).toEqual([{ width: 1600, height: 1200 }, { width: 2800, height: 2100 }]);
    expect(sizesToTry(1000, 2000)).toEqual([{ width: 800, height: 1600 }, { width: 1000, height: 2000 }]);
    expect(sizesToTry(640, 480)).toEqual([{ width: 640, height: 480 }]);
    expect(sizesToTry(0, 480)).toEqual([]);
  });
});
