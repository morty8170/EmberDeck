// Component tests (happy-dom, no host): the sign and the word of a paired device's kind – drawn per kind, and said in the
// studio's top bar and in the device's settings only where its name does not say it. Devices and names are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { setLanguage } from "../i18n";
import { allByRole, cleanup, nameOf, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { labelsMissingInName } from "../test/labelInName";
import type { DeviceKind } from "./deviceKind";
import { DeviceSign } from "./DeviceSign";
import { displayOf } from "./displayOf";
import { ManageGroup } from "./studio/settings/ManageGroup";
import type { GroupProps } from "./studio/settings/shared";
import { StudioRoomContext, type StudioRoom } from "./studio/store";
import { TopBar } from "./studio/TopBar";

const device = (name: string, change: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: `d-${name}`, name, form: "phone", tier: "control", scopes: [], haScripts: false, pcActions: false, layoutId: null, connected: true, secure: false, pairedAt: "", lastSeen: "",
  viewport: { w: 393, h: 852, dpr: 3, platform: "ios" }, ...change });
const kitchen = device("Küche", { form: "tablet", viewport: { w: 1280, h: 800, dpr: 2, platform: "android" } });

beforeEach(() => { setLanguage("de"); fakeDeck.reset(); });
afterEach(() => { cleanup(); setLanguage("de"); });

describe("the sign of a device", () => {
  const forms: Record<DeviceKind, RemoteDeviceInfo["form"]> = { "phone": "phone", "tablet": "tablet", "iphone": "phone", "ipad": "tablet", "android-phone": "phone", "android-tablet": "tablet" };
  const kinds = Object.keys(forms) as DeviceKind[];

  it.each([28, 72])("looks different for every kind, upright and turned (%i px)", async (size) => {
    for (const orientation of ["portrait", "landscape"] as const) {
      const shown = await render(<>{kinds.map((kind) => <DeviceSign key={kind} form={forms[kind]} kind={kind} size={size} orientation={orientation} />)}</>);
      const signs = [...shown.querySelectorAll("svg")];
      expect(new Set(signs.map((sign) => sign.innerHTML)).size).toBe(kinds.length);
      // As long as asked for, held the way it was asked for, and nothing drawn outside of it.
      for (const sign of signs) {
        const [w, h] = [Number(sign.getAttribute("width")), Number(sign.getAttribute("height"))], [, , right, bottom] = sign.getAttribute("viewBox")!.split(" ").map(Number);
        expect([Math.max(w, h), h > w]).toEqual([size, orientation === "portrait"]);
        for (const part of sign.querySelectorAll("rect")) {
          const [x, y, width, height] = ["x", "y", "width", "height"].map((name) => Number(part.getAttribute(name)));
          expect([x >= 0, y >= 0, width > 0, height > 0, x + width <= right, y + height <= bottom]).toEqual(Array(6).fill(true));
        }
      }
      cleanup();
    }
  });

  it("is a picture only, unless it is given something to say", async () => {
    const shown = await render(<><DeviceSign form="phone" /><DeviceSign form="tablet" kind="ipad" label="iPad" /><DeviceSign form="phone" kind="iphone" label={null} /></>);
    expect([...shown.querySelectorAll("svg")].map((sign) => [sign.getAttribute("role"), sign.getAttribute("aria-label"), sign.getAttribute("aria-hidden")])).toEqual([[null, null, "true"], ["img", "iPad", null], [null, null, "true"]]);
  });
});

describe("the kind in the top bar", () => {
  const bar = (devices: RemoteDeviceInfo[]) => {
    const display = displayOf(devices[0]);
    const room = { studio: { device: { form: devices[0].form }, side: "portrait" }, devices, device: devices[0], choice: { kind: "device", id: devices[0].id }, half: "design", display, size: display.reported, sizeChoice: null, paused: false, withPc: true } as unknown as StudioRoom;
    return render(<StudioRoomContext.Provider value={room}><TopBar /></StudioRoomContext.Provider>);
  };

  it("is said once: by the name, or by the sign and the tooltip", async () => {
    await bar([device("Annas iPhone"), kitchen]);
    const chips = [...document.querySelectorAll<HTMLElement>(".st-device")];
    expect(chips.map((chip) => chip.title)).toEqual(["Annas iPhone · Verbunden", "Küche · Android-Tablet · Verbunden"]);
    expect(chips.map((chip) => chip.querySelector("svg")!.getAttribute("aria-label"))).toEqual([null, "Android-Tablet"]);
    // What stands on them stays as short as it was, and is part of their names.
    expect(chips.map((chip) => chip.textContent)).toEqual(["Annas iPhoneVerbunden", "KücheVerbunden"]);
    expect(labelsMissingInName(document.body)).toEqual([]);
  });

  it("is said in English too", async () => {
    setLanguage("en");
    await bar([kitchen]);
    expect(document.querySelector<HTMLElement>(".st-device")!.title).toBe("Küche · Android tablet · Connected");
  });
});

describe("the kind in the device's settings", () => {
  const facts = async (shown: RemoteDeviceInfo) => {
    const props = { device: shown, status: { devices: [shown], usb: { devices: [] } } as unknown as RemoteStatus, take: () => undefined, edit: { layout: null, setDevice: vi.fn(), resetDevice: vi.fn() } as unknown as GroupProps["edit"], shown: {} as GroupProps["shown"], others: [], pcShows: true, paused: false };
    const root = await render(<ManageGroup {...props} />), list = root.querySelector("dl")!;
    const all = Object.fromEntries([...list.querySelectorAll("dt")].map((word) => [word.textContent, word.nextElementSibling!.textContent]));
    cleanup();
    return all;
  };

  it("stands there as recognised, unless the name says it already", async () => {
    expect((await facts(kitchen))["Erkannt als"]).toBe("Android-Tablet");
    expect(await facts(device("Annas iPhone"))).not.toHaveProperty("Erkannt als");
    // It never said what it is: only its form.
    expect((await facts(device("Flur", { viewport: null })))["Erkannt als"]).toBe("Handy");
    setLanguage("en");
    expect((await facts(kitchen))["Detected as"]).toBe("Android tablet");
  });

  it("leaves everything else as it was", async () => {
    await render(<ManageGroup {...{ device: kitchen, status: { devices: [kitchen], usb: { devices: [] } } as unknown as RemoteStatus, take: () => undefined, edit: { layout: null } as unknown as GroupProps["edit"], shown: {} as GroupProps["shown"], others: [], pcShows: true, paused: false }} />);
    expect(allByRole("button").map(nameOf)).toContain("Gerät entfernen");
    expect(queryByRole("alert")).toBeNull();
  });
});
