// "Mitteilungen am PC zeigen" in the page's menu: only in the Android app, only from 1.2 on and only on a phone that can. It
// opens the app's own screen and switches nothing itself; whether the PC allows it the page does not know (contract-notify 10),
// so it says what is needed in words that are true either way.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../i18n";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import type { RawAppBridge } from "./appBridge";
import { NoticeRow } from "./NoticeEntry";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";

const info = { api: 1, version: "1.2.0", code: 20, webview: "140", via: "wifi" };
let notices: unknown;
const app = (bridge: Partial<RawAppBridge> = {}) => { vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify({ ...info, ...(notices === undefined ? {} : { notices }) }), ...bridge }); };
const show = (form: "phone" | "tablet" = "phone") => {
  const state = { role: "remote", name: "Testgerät" } as LinkState;
  const link = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: vi.fn(), forget: vi.fn() };
  return render(<RemoteLinkContext.Provider value={link}><NoticeRow form={form} /></RemoteLinkContext.Provider>);
};
beforeEach(() => { notices = "off"; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); setLanguage("de"); });

describe("the way to the phone's notifications", () => {
  it("opens the app's own screen, and says what happens and what the PC needs", async () => {
    const open = vi.fn();
    app({ openNotificationSetup: open });
    await show();
    const button = getByRole("button");
    expect(button.querySelector("strong")!.textContent).toBe("Mitteilungen am PC zeigen");
    expect(button.querySelector("small")!.textContent).toBe("Der PC zeigt, was auf diesem Handy ankommt, von den Apps, die du wählst. Am PC muss „Mitteilungen dieses Handys zeigen“ an sein.");
    await click(button);
    expect(open).toHaveBeenCalledOnce();
  });
  it("calls a tablet a tablet, as the PC's switch does", async () => {
    app({ openNotificationSetup: vi.fn() });
    await show("tablet");
    expect(getByRole("button").textContent).toContain("was auf diesem Tablet ankommt");
    expect(getByRole("button").textContent).toContain("„Mitteilungen dieses Tablets zeigen“");
  });
  it("in English", async () => {
    setLanguage("en");
    app({ openNotificationSetup: vi.fn() });
    await show();
    expect(getByRole("button").textContent).toBe("Show notifications on the PCThe PC shows what arrives on this phone, from the apps you choose. “Show this phone's notifications” has to be on at the PC.");
  });
  it("says that it is on, also when that changed on the app's own screen meanwhile", async () => {
    app({ openNotificationSetup: vi.fn() });
    await show();
    expect(getByRole("button").textContent).not.toContain("Eingeschaltet");
    notices = "on";
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(getByRole("button").querySelector("small")!.textContent).toMatch(/^Auf diesem Handy eingeschaltet\. Am PC muss .* an sein\.$/);
  });
  it.each([
    ["a browser", () => undefined],
    ["an app from before 1.2, which cannot open it", () => { notices = undefined; app(); }],
    ["a phone that cannot share notifications", () => { notices = "none"; app({ openNotificationSetup: vi.fn() }); }],
  ])("is not there in %s", async (_, set) => {
    set();
    await show();
    expect(queryByRole("button")).toBeNull();
    expect(document.body.textContent).toBe("");
  });
  it("a bridge that throws from the app breaks nothing", async () => {
    app({ openNotificationSetup: () => { throw new Error("from Java"); } });
    await show();
    await click(getByRole("button"));
    expect(getByRole("button")).toBeTruthy();
  });
});
