// Component test (happy-dom, no host): the setup's file is missing (an incomplete installation, removed by an
// antivirus). Its layer says so with "Erneut versuchen" and the way out, so the dashboard is never locked by it, also not
// over restarts: a first run is put off, a re-run is cancelled (finding C2-4).
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
vi.mock("./onboarding/Setup", () => { throw new Error("Failed to fetch dynamically imported module: ./Setup-AbCdEfGh.js"); });
vi.mock("./decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "./App";
import { defaultProfile } from "./profile";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, render, settle } from "./test/dom";
import type { Onboarding } from "./types";
import { soon } from "./test/soon";

async function start(onboarding: Onboarding) {
  const profile = defaultProfile();
  profile.settings.autoMode = false;
  profile.settings.onboarding = onboarding;
  fakeDeck.reset({ profile });
  vi.stubGlobal("reportError", vi.fn());
  await render(<App />);
  await settle();
  await soon(() => expect(document.querySelector(".setup [role=alert]")).not.toBeNull());
  return document.querySelector<HTMLElement>(".setup [role=alert]")!;
}
const button = (scope: HTMLElement, name: string) => [...scope.querySelectorAll("button")].find((b) => b.textContent === name);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("a missing setup file", () => {
  it("a first run can be put off: the dashboard is free, the setup stays in the help", async () => {
    const alert = await start({ step: "welcome", path: "custom", remoteDevice: "android", remoteVia: "usb", pairedDevice: "dev-1" });
    expect(button(alert, "Erneut versuchen")).toBeTruthy();
    await act(async () => { button(alert, "Später einrichten")!.click(); });
    await settle();
    expect(fakeDeck.profile.settings.onboarding).toMatchObject({ setup: "skipped" });
    expect(fakeDeck.profile.settings.onboarding?.step).toBeUndefined();
    // The device choice is the setup's own memory: a later run asks again (types.ts).
    expect(fakeDeck.profile.settings.onboarding?.remoteDevice).toBeUndefined();
    expect(fakeDeck.profile.settings.onboarding?.remoteVia).toBeUndefined();
    expect(fakeDeck.profile.settings.onboarding?.pairedDevice).toBeUndefined();
    expect(document.querySelector(".setup")).toBeNull();
  });

  it("a re-run can be cancelled", async () => {
    const alert = await start({ step: "usage", path: "remote", rerun: true, usage: "both", rerunBefore: { usage: "panel", enabled: false }, remoteDevice: "ipad" });
    expect(button(alert, "Später einrichten")).toBeUndefined();
    await act(async () => { button(alert, "Abbrechen")!.click(); });
    await settle();
    expect(fakeDeck.profile.settings.onboarding).toMatchObject({ setup: "done" });
    expect(fakeDeck.profile.settings.onboarding?.rerun).toBeUndefined();
    expect(fakeDeck.profile.settings.onboarding?.rerunBefore).toBeUndefined();
    expect(fakeDeck.profile.settings.onboarding?.remoteDevice).toBeUndefined();
    expect(document.querySelector(".setup")).toBeNull();
  });
});
