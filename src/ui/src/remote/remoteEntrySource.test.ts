// The phone page (remote.html) talks to the PC only through its transport: the socket on a phone or tablet, the panel
// window in the device center's preview. In the preview the page is of the panel's own origin, so it could reach
// WebView2 itself (chrome.webview exists in its frame) or the panel's (parent.chrome). The host ignores the preview
// frame (BridgeDispatcher.Admit); this source check keeps the remote entry from even trying. The bridge module chooses
// the transport and is reached through it, never imported here directly. remoteApi.ts is the PC side (device center)
// and may use the bridge.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "..");
/** PC-side helpers that live in this folder and are never loaded by remote.html. */
const pcSide = new Set(["remoteApi.ts"]);

function remoteFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return remoteFiles(join(dir, e.name));
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !pcSide.has(e.name) ? [join(dir, e.name)] : [];
  });
}
const strip = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

/** What the remote entry must not contain. */
const forbidden: [string, RegExp][] = [
  ["imports the bridge", /(?:from\s*|import\s*\(\s*)["'](?:\.\.?\/)+bridge(?:\.ts)?["']/],
  ["touches chrome.webview", /\bchrome\s*[?!]?\.\s*webview\b|\bchrome\s*[?!]?\.?\s*\[\s*["'`]webview["'`]\s*\]/],
  ["touches parent.chrome", /\b(?:parent|top|opener)\s*[?!]?\.\s*chrome\b|\b(?:parent|top|opener)\s*[?!]?\.?\s*\[\s*["'`]chrome["'`]\s*\]/],
];
const violations = (code: string) => forbidden.filter(([, pattern]) => pattern.test(strip(code))).map(([what]) => what);

describe("remote entry", () => {
  it("remote entry does not import bridge or touch chrome.webview or parent.chrome", () => {
    const files = [...remoteFiles(join(src, "remote")), ...[join(src, "remoteMain.tsx")].filter(existsSync)];
    const names = files.map((file) => file.slice(src.length + 1).replace(/\\/g, "/"));
    // Not an empty check: at least the preview transport is there.
    expect(names).toContain("remote/previewTransport.ts");
    const found = files.flatMap((file, i) => violations(readFileSync(file, "utf8")).map((what) => `${names[i]}: ${what}`));
    expect(found).toEqual([]);
  });

  it("notices each forbidden pattern (the check itself)", () => {
    expect(violations('import { call } from "../bridge";')).toEqual(["imports the bridge"]);
    expect(violations('const b = await import("../../bridge.ts");')).toEqual(["imports the bridge"]);
    expect(violations("window.chrome?.webview?.postMessage(x);")).toEqual(["touches chrome.webview"]);
    expect(violations('window.chrome!["webview"].postMessage(x);')).toEqual(["touches chrome.webview"]);
    expect(violations("window.parent.chrome.webview.postMessage(x);")).toEqual(["touches chrome.webview", "touches parent.chrome"]);
    expect(violations("top?.chrome")).toEqual(["touches parent.chrome"]);
    expect(violations('parent["chrome"]')).toEqual(["touches parent.chrome"]);
    expect(violations("// never chrome.webview here\nconst ok = 1;")).toEqual([]);
    expect(violations('import { msg } from "../i18n";\nwindow.parent.postMessage(m, location.origin);')).toEqual([]);
  });
});
