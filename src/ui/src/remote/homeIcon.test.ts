// The icon that carries the pairing (homeIcon.ts): prepared behind a switch that is off. These tests hold what it would do,
// and that the switch and the two content policies only change together.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import vector from "./protocol-vector-v1.json";
import { FRAGMENT_REACHES_HOME_SCREEN, type DeviceInfo } from "./device";
import { carryingManifest, iconSecret } from "./homeIcon";

const ui = join(__dirname, "..", ".."), ORIGIN = "http://192.0.2.10:47823", secret = vector.secretS;
const read = (path: string) => readFileSync(join(ui, path), "utf8");
const manifestOf = (url: string) => JSON.parse(decodeURIComponent(url.slice("data:application/manifest+json,".length))) as Record<string, unknown> & { icons: { src: string }[] };
const safari: DeviceInfo = { platform: "iphone", form: "phone", standalone: false }, app: DeviceInfo = { ...safari, standalone: true };
const memory = () => { const items = new Map<string, string>(); return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); } }; };
const nothing = { pairSecret: null, held: null };

describe("the icon that carries the pairing", () => {
  it("is off until a test on iOS exists, and no policy allows a manifest of the page's own meanwhile", () => {
    expect(FRAGMENT_REACHES_HOME_SCREEN).toBe(false);
    const header = readFileSync(join(ui, "..", "EmberDeck", "Services", "Remote", "RemoteSecurity.cs"), "utf8");
    for (const policy of [read("remote.html"), header]) expect(/manifest-src ([^;]+);/.exec(policy)![1]).toBe(FRAGMENT_REACHES_HOME_SCREEN ? "'self' data:" : "'self'");
  });

  it("says the same as the PC's manifest, with whole addresses and the secret in the fragment alone", () => {
    const own = JSON.parse(read("public/manifest.webmanifest")) as Record<string, unknown> & { id: string; start_url: string; scope: string; icons: { src: string }[] };
    const whole = (path: string) => new URL(path, `${ORIGIN}/`).href;
    const carried = manifestOf(carryingManifest(ORIGIN, secret));
    expect(carried).toEqual({ ...own, id: whole(own.id), scope: whole(own.scope), start_url: `${whole(own.start_url)}#pair=${secret}`, icons: own.icons.map((icon) => ({ ...icon, src: whole(icon.src) })) });
  });

  it("goes into the page's manifest link in the browser, and the browser still has the code for itself", () => {
    const link = { setAttribute: vi.fn() }, page = { querySelector: () => link } as unknown as Document;
    expect(iconSecret({ pairSecret: secret, held: null }, safari, page, ORIGIN, memory())).toEqual({ pairSecret: secret, held: null });
    expect(link.setAttribute).toHaveBeenCalledExactlyOnceWith("href", carryingManifest(ORIGIN, secret));
    // Nothing without a code, and nothing on another device.
    iconSecret(nothing, safari, page, ORIGIN, memory());
    iconSecret({ pairSecret: secret, held: null }, { platform: "android", form: "phone", standalone: false }, page, ORIGIN, memory());
    expect(link.setAttribute).toHaveBeenCalledOnce();
  });

  it("pairs by itself the first time the app opens, and never offers the same code again", () => {
    const store = memory(), page = { querySelector: () => { throw new Error("not in the app"); } } as unknown as Document;
    const open = () => iconSecret({ pairSecret: secret, held: null }, app, page, ORIGIN, store);
    expect(open()).toEqual({ pairSecret: null, held: { secret, name: "iPhone", go: true, again: false } });
    expect(open()).toEqual(nothing);
    // What is kept says nothing about the secret.
    expect([...store.items.values()].join()).not.toContain(secret.slice(0, 8));
    // No storage: like a scanned code, with a tap.
    expect(iconSecret({ pairSecret: secret, held: null }, app, page, ORIGIN, { getItem: () => { throw new Error("blocked"); }, setItem: () => undefined })).toEqual({ pairSecret: secret, held: null });
  });
});
