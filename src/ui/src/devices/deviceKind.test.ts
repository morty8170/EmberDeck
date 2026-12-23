// What a paired device is called (deviceKind.ts): by what it said about itself, never by its name, and what was chosen in the
// setup only until it has said something.
import { afterEach, describe, expect, it } from "vitest";
import type { DeviceScreenSide, RemoteDeviceInfo } from "../commands";
import { setLanguage } from "../i18n";
import { deviceKind, deviceKindName, kindBeside, type DeviceKind } from "./deviceKind";
import { displayOf, platformOf } from "./displayOf";

type Said = Pick<RemoteDeviceInfo, "form" | "viewport" | "lastClient">;
const side = (w: number, h: number, top = 0): DeviceScreenSide => ({ w, h, top, right: 0, bottom: 0, left: 0 });
/** A device paired as `form`, with this page and, when it said it, its whole screen. */
const device = (form: Said["form"], platform: "ios" | "android" | undefined, [w, h]: [number, number], screen?: [number, number], bars = false): Said => ({
  form, lastClient: null,
  viewport: { w, h, dpr: 2, ...(platform ? { platform } : {}), ...(screen ? { screen: { w: screen[0], h: screen[1], bars, ...(h >= w ? { portrait: side(w, h) } : { landscape: side(w, h) }) } } : {}) },
});

const kinds: [name: string, device: Said, kind: DeviceKind, german: string, english: string][] = [
  ["an iPhone", device("phone", "ios", [393, 852], [393, 852]), "iphone", "iPhone", "iPhone"],
  ["an iPad", device("tablet", "ios", [1180, 820], [820, 1180]), "ipad", "iPad", "iPad"],
  ["an Android phone", device("phone", "android", [412, 785], [412, 915], true), "android-phone", "Android-Handy", "Android phone"],
  ["an Android tablet", device("tablet", "android", [1280, 800], [800, 1280]), "android-tablet", "Android-Tablet", "Android tablet"],
  ["a phone that did not say what it is", device("phone", undefined, [393, 852], [393, 852]), "phone", "Handy", "Phone"],
  ["a tablet that did not say what it is", device("tablet", undefined, [1280, 800]), "tablet", "Tablet", "Tablet"],
  // Paired by an older version: only the app is known by its own name.
  ["the app from before", { form: "phone", viewport: null, lastClient: "app 1.0.0 · WebView 140" }, "android-phone", "Android-Handy", "Android phone"],
  ["anything else from before", { form: "phone", viewport: null, lastClient: null }, "phone", "Handy", "Phone"],
  // The pairing keeps what the device was taken for then; its screen says it better now.
  ["an iPhone that was paired with desktop pages", device("tablet", "ios", [980, 1643], [393, 852], true), "iphone", "iPhone", "iPhone"],
  ["a foldable phone, open", device("phone", "android", [701, 841], [701, 841]), "android-phone", "Android-Handy", "Android phone"],
  ["the same, paired while it was open", device("tablet", "android", [701, 841], [701, 841]), "android-phone", "Android-Handy", "Android phone"],
];

describe("what a paired device is", () => {
  afterEach(() => setLanguage("de"));

  it.each(kinds)("%s", (_name, said, kind, german, english) => {
    expect(deviceKind(said)).toBe(kind);
    expect(deviceKindName(kind)).toBe(german);
    setLanguage("en");
    expect(deviceKindName(kind)).toBe(english);
  });

  it("stands beside the name only where the name does not say it", () => {
    expect(kindBeside("Küche", "ipad")).toBe("iPad");
    expect(kindBeside("Demo-iPhone", "iphone")).toBeNull();
    expect(kindBeside("Mein IPHONE", "iphone")).toBeNull();
    // Said wrongly by its name: the kind it really is stands there.
    expect(kindBeside("Mein iPhone", "android-phone")).toBe("Android-Handy");
    expect(kindBeside("Handy", "phone")).toBeNull();
    expect(kindBeside("Handy", "android-phone")).toBe("Android-Handy");
  });
});

describe("chosen in the setup", () => {
  it("counts only until the device has said something", () => {
    expect(platformOf(null, "iphone")).toBe("ios");
    expect(platformOf({ viewport: null }, "ipad")).toBe("ios");
    expect(platformOf({ viewport: null }, "android")).toBe("android");
    expect(platformOf(device("tablet", "android", [1280, 800]), "iphone")).toBe("android");
    // It told its size but no platform: none of them.
    expect(platformOf(device("tablet", undefined, [1280, 800]), "iphone")).toBeUndefined();
    expect(platformOf({ viewport: { w: 393, h: 852, dpr: 3 }, lastClient: "app 1.0.0 · WebView 140" }, "iphone")).toBe("android");
  });

  it("“iPhone” chosen, an Android tablet connected: the preview shows the tablet, held as it is", () => {
    const tablet = { ...device("tablet", "android", [1280, 800], [800, 1280]), name: "Tablet" } as RemoteDeviceInfo, shown = displayOf(tablet, "iphone");
    expect(shown.orientation).toBe("landscape");
    expect(shown.reported).toMatchObject({ width: 800, height: 1280, form: "tablet", look: "android" });
    expect(shown.reported!.screen).toEqual(tablet.viewport!.screen);
  });
});
