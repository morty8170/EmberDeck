// remote.html: the page a phone opens from the PC (and the device center's preview frame). Its own Content Security
// Policy matches the server's header (RemoteSecurity.Headers) wherever the host is not known in advance: only its own
// scripts, no frames, no workers, no forms; the socket to its own host. The panel's picture hosts are allowed for the
// preview frame only in effect (on a phone the header, which applies as well, allows its own pictures alone).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const html = readFileSync(join(__dirname, "..", "..", "remote.html"), "utf8");
const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";
const directive = (name: string) => csp.split(";").map((part) => part.trim()).find((part) => part.startsWith(name + " "))?.slice(name.length + 1).split(/\s+/) ?? null;

describe("remote.html", () => {
  it("has a strict policy like the server's header", () => {
    expect(directive("default-src")).toEqual(["'none'"]);
    expect(directive("script-src")).toEqual(["'self'"]);
    expect(directive("connect-src")).toEqual(["'self'", "ws:"]);
    for (const name of ["frame-src", "worker-src", "object-src", "base-uri", "form-action"]) expect([name, directive(name)]).toEqual([name, ["'none'"]]);
    expect(directive("manifest-src")).toEqual(["'self'"]);
    expect(csp).not.toMatch(/unsafe-eval|'unsafe-inline'[^;]*script|\*/);
    // Only the dashboard's picture hosts besides its own pictures; never Wallpaper Engine's web hosts.
    expect((directive("img-src") ?? []).filter((source) => !["'self'", "data:", "blob:"].includes(source))
      .every((source) => /^https:\/\/(media|slides|photos|cover|icons|games)\.emberdeck\.local$/.test(source))).toBe(true);
  });

  it("is made for the home screen: full screen with the notch, own manifest and icon, its own entry", () => {
    expect(html).toContain('content="width=device-width,initial-scale=1,viewport-fit=cover"');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes"/>');
    expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest"/>');
    expect(html).toContain('src="/src/remoteMain.tsx"');
    const manifest = JSON.parse(readFileSync(join(__dirname, "..", "..", "public", "manifest.webmanifest"), "utf8")) as { display: string; start_url: string; icons: { src: string; sizes: string; purpose: string }[] };
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("./");
    expect(manifest.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable", "180x180 any"]);
    // Each icon is a PNG of its size (IHDR width and height).
    for (const icon of manifest.icons) {
      const png = readFileSync(join(__dirname, "..", "..", "public", icon.src));
      expect([icon.src, png.subarray(1, 4).toString("ascii"), png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([icon.src, "PNG", ...icon.sizes.split("x").map(Number)]);
    }
  });
});
