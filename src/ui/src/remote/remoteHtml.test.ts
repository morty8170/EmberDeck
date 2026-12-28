// remote.html: the page a phone opens from the PC (and the device center's preview frame). Its own Content Security
// Policy matches the server's header (RemoteSecurity.Headers) wherever the host is not known in advance: only its own
// scripts, no frames, no workers, no forms; the socket to its own host. The panel's picture hosts are allowed for the
// preview frame only in effect (on a phone the header, which applies as well, allows its own pictures alone).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ICON_SEARCH } from "./pairing";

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
    // Only the dashboard's picture hosts besides its own pictures; never Wallpaper Engine's web hosts. (The PC opens it for
    // the pictures of its VPN address in the copy for phones alone, where the header names them: RemoteStatic.PhonePictures.)
    expect((directive("img-src") ?? []).filter((source) => !["'self'", "data:", "blob:"].includes(source))
      .every((source) => /^https:\/\/(media|slides|photos|cover|icons|games)\.emberdeck\.local$/.test(source))).toBe(true);
  });

  it("is dark and says it is loading before any script runs, and guards the start without an inline script", () => {
    // Dark at once (no white page that a browser's own dark mode turns black), readable text.
    expect(html).toContain('<meta name="color-scheme" content="dark"/>');
    expect(html).toMatch(/<style>[\s\S]*html,body\{[^}]*background:#101114;[^}]*color:#f1f1f3;[^}]*font:16px/);
    // The mark and the loading text in #root (the interface replaces them), and a note without JavaScript.
    const root = /<div id="root">([\s\S]*?)<\/div><script/.exec(html)?.[1] ?? "";
    expect(root).toMatch(/^<main id="boot" role="status"/);
    expect(root).toContain('<svg width="72" height="72" viewBox="0 0 120 120" aria-hidden="true">');
    expect(root).toContain('<p id="boot-text">EmberDeck lädt …</p>');
    expect(root).toMatch(/<noscript>.*JavaScript.*<\/noscript>/);
    // The start guard: a classic script of its own (script-src 'self'), before the entry module; no inline script at all.
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts.map(([, attrs]) => attrs.trim())).toEqual(['src="/assets/boot.js"', 'type="module" src="/src/remoteMain.tsx"']);
    expect(scripts.every(([, , content]) => content === "")).toBe(true);
  });

  it("has a start picture for each iPhone and iPad screen, in exactly its pixels, and none for another", () => {
    const icons = join(__dirname, "..", "..", "public", "icons");
    const links = [...html.matchAll(/<link rel="apple-touch-startup-image" media="screen and \(device-width:(\d+)px\) and \(device-height:(\d+)px\) and \(-webkit-device-pixel-ratio:(\d)\) and \(orientation:(portrait|landscape)\)" href="\.\/icons\/([^"]+)"\/>/g)]
      .map(([, w, h, ratio, way, file]) => ({ w: Number(w), h: Number(h), ratio: Number(ratio), way, file }));
    expect(links.length).toBe(html.split("apple-touch-startup-image").length - 1);
    for (const { w, h, ratio, way, file } of links) {
      const [across, down] = way === "portrait" ? [w * ratio, h * ratio] : [h * ratio, w * ratio];
      const png = readFileSync(join(icons, file));
      expect([file, png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([`start-${across}x${down}.png`, across, down]);
      // The server hands out icons by this pattern only (RemoteStatic.IconName); small, since a phone loads one of them.
      expect(file).toMatch(/^[a-z0-9-]{1,64}\.png$/);
      expect(png.length).toBeLessThan(12_000);
    }
    expect(new Set(links.map(({ file, ratio }) => `${file} ${ratio}`)).size).toBe(links.length);
    expect(readdirSync(icons).filter((name) => name.startsWith("start-")).sort()).toEqual(links.map(({ file }) => file).sort());
    // An iPad is turned on its Home Screen, too.
    const tablets = links.filter(({ w }) => w >= 600);
    expect(tablets.filter(({ way }) => way === "landscape")).toHaveLength(tablets.length / 2);
    expect(links.filter(({ w, way }) => w < 600 && way === "landscape")).toEqual([]);
  });

  it("is made for the home screen: full screen with the notch, own manifest and icon, its own entry", () => {
    expect(html).toContain('content="width=device-width,initial-scale=1,viewport-fit=cover"');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes"/>');
    expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest"/>');
    expect(html).toContain('src="/src/remoteMain.tsx"');
    const manifest = JSON.parse(readFileSync(join(__dirname, "..", "..", "public", "manifest.webmanifest"), "utf8")) as { display: string; id: string; start_url: string; icons: { src: string; sizes: string; purpose: string }[] };
    expect(manifest.display).toBe("standalone");
    // The icon's own address: opened in a browser it says that the icon was added without "Open as Web App" (PairScreen.tsx
    // ICON_SEARCH). The app stays the same one as before (id).
    expect(manifest.start_url).toBe("./" + ICON_SEARCH);
    expect(manifest.id).toBe("/");
    expect(manifest.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable", "180x180 any"]);
    // Each icon is a PNG of its size (IHDR width and height).
    for (const icon of manifest.icons) {
      const png = readFileSync(join(__dirname, "..", "..", "public", icon.src));
      expect([icon.src, png.subarray(1, 4).toString("ascii"), png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([icon.src, "PNG", ...icon.sizes.split("x").map(Number)]);
    }
  });
});
