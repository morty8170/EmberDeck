// The pairing QR code (happy-dom): drawn as one SVG path from the encoder's modules, dark on white whatever the theme,
// with a quiet zone, named for screen readers. The address is invented (documentation range).
import encodeQR from "qr";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, getByRole, render } from "../test/dom";
import { PairingQr, qrModules, qrPath } from "./PairingQr";

afterEach(cleanup);

const url = "http://192.0.2.5:47823/#p=AbCdEfGhIjKlMnOpQrStUv";

describe("pairing QR code", () => {
  it("draws every dark module of the code, and only those", () => {
    const modules = qrModules(url)!;
    expect(modules).toEqual(encodeQR(url, "raw", { ecc: "medium", border: 4 }));
    const dark = modules.flat().filter(Boolean).length;
    // One rectangle per run of dark modules: the runs' widths add up to the dark modules.
    const covered = [...qrPath(modules).matchAll(/M\d+ \d+h(\d+)v1h-\d+z/g)].reduce((sum, m) => sum + Number(m[1]), 0);
    expect(covered).toBe(dark);
    expect(qrPath([[false, true, true, false, true]])).toBe("M1 0h2v1h-2zM4 0h1v1h-1z");
  });

  it("is an image with its name, dark on white with a quiet zone of four modules", async () => {
    const shown = await render(<PairingQr value={url} size={240} label="QR-Code zum Koppeln" />);
    const img = getByRole("img", "QR-Code zum Koppeln", shown);
    expect(img.tagName.toLowerCase()).toBe("svg");
    expect(img.getAttribute("width")).toBe("240");
    const side = encodeQR(url, "raw", { ecc: "medium", border: 4 }).length;
    expect(img.getAttribute("viewBox")).toBe(`0 0 ${side} ${side}`);
    expect(img.querySelector("rect")?.getAttribute("fill")).toBe("#fff");
    expect(img.querySelector("path")?.getAttribute("fill")).toBe("#000");
  });

  it("shows nothing it cannot encode", async () => {
    expect(qrModules("x".repeat(5000))).toBeNull();
    const shown = await render(<PairingQr value={"x".repeat(5000)} label="QR-Code zum Koppeln" />);
    expect(shown.querySelector("svg")).toBeNull();
  });
});
