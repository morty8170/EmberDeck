// The stylesheets as the build delivers them (vite.config.ts), not as written: what Safari of iOS 17 needs is there, and
// WebView2 loses nothing. The page is allowed on iOS 17 (remote/device.ts), which knows backdrop-filter and user-select
// only with their prefix; the minifier drops a prefix no target needs, and the standard property when it stands first.
import { join } from "node:path";
import { build, type Rolldown } from "vite";
import { beforeAll, describe, expect, it } from "vitest";

let css = "";
beforeAll(async () => {
  const root = join(__dirname, "..");
  const result = await build({ root, configFile: join(root, "vite.config.ts"), logLevel: "silent", build: { write: false } }) as Rolldown.RolldownOutput;
  css = result.output.flatMap((file) => file.type === "asset" && file.fileName.endsWith(".css") ? [String(file.source)] : []).join("\n");
}, 120_000);

/** The innermost declaration blocks that set the property in either form, as [selector, prefixed value, standard value]. */
const pairs = (property: string) => [...css.matchAll(/([^{};]*)\{([^{}]*)/g)].flatMap(([, selector, block]) => {
  const value = (name: string) => block.split(";").filter((d) => d.startsWith(`${name}:`)).at(-1)?.slice(name.length + 1);
  const prefixed = value(`-webkit-${property}`), standard = value(property);
  return prefixed === undefined && standard === undefined ? [] : [[selector.trim(), prefixed, standard] as const];
});

describe("built stylesheets", () => {
  it.each(["backdrop-filter", "user-select"])("sets %s with and without its prefix, with the same value", (property) => {
    const all = pairs(property);
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter(([, prefixed, standard]) => prefixed !== standard)).toEqual([]);
  });
  it("keeps the blur of the notification banner in WebView2", () => {
    const banner = pairs("backdrop-filter").filter(([selector]) => selector === ".notification-banner");
    expect(banner[0]?.[2]).toBe("blur(28px)saturate(170%)");
  });
  it("carries the text on a dense fill where no backdrop filter exists at all", () => {
    expect(css).toMatch(/@supports not \([^{]*backdrop-filter[^{]*\)\{[^{]*\{--pane-fill:rgb\(from var\(--u-base\) r g b ?\/ ?\.9\d\)!important/);
  });
  it("leaves relative colours and nesting to the browser", () => {
    expect(css).toContain("oklch(from ");
    expect(css).toMatch(/&\s?\.dialog/);
  });
});
