// Component tests (happy-dom, no host) of the glass strength: a tap saves it, "Normal" leaves nothing saved, solid cards have no
// such choice; and of the music apps a phone's media card offers, chosen in its options. Invented apps.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { GlassStrengthChoice } from "./GlassStrength";
import { MusicAppsChoice } from "./dialogs/MusicAppsChoice";
import { setLanguage } from "./i18n";
import { defaultProfile, loadRepairedProfile, newWidget } from "./profile";
import { shareableProfile } from "./profileShare";
import { fakeDeck } from "./test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, render } from "./test/dom";
import type { Profile } from "./types";

beforeEach(() => fakeDeck.reset());
afterEach(() => { cleanup(); setLanguage("de"); });

describe("the glass strength", () => {
  const chosen = () => allByRole("radio").filter((b) => b.getAttribute("aria-checked") === "true").map(nameOf);

  it("is normal until a tap says otherwise, and going back leaves nothing saved", async () => {
    await render(<GlassStrengthChoice />);
    expect(chosen()).toEqual(["Normal"]);
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    for (const [name, saved] of [["Klar", "clear"], ["Milchig", "frosted"], ["Dicht", "dense"]] as const) {
      await click(getByRole("radio", name));
      expect([fakeDeck.profile.settings.glassStrength, chosen()]).toEqual([saved, [name]]);
    }
    await click(getByRole("radio", "Normal"));
    expect(Object.hasOwn(fakeDeck.profile.settings, "glassStrength")).toBe(false);
  });

  it("has English names", async () => {
    setLanguage("en");
    await render(<GlassStrengthChoice />);
    expect(allByRole("radio").map(nameOf)).toEqual(["Clear", "Normal", "Frosted", "Dense"]);
  });

  it("is not offered while the cards are solid", async () => {
    for (const make of [(p: Profile) => { p.settings.reducedTransparency = true; }, (p: Profile) => { p.settings.style = "flat"; }]) {
      const profile = defaultProfile();
      make(profile);
      fakeDeck.reset({ profile });
      await render(<GlassStrengthChoice />);
      expect(allByRole("radio")).toEqual([]);
      cleanup();
    }
  });
});

describe("the music apps of a media card", () => {
  const apps = [{ id: "spotify", name: "Demo Music", running: false }, { id: "itunes", name: "Sample Radio", running: false }];

  it("are all on it until one is tapped off, and a second tap brings it back", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : undefined);
    const seen: (string[] | undefined)[] = [];
    const show = (hidden?: string[]) => act(async () => { cleanup(); await render(<MusicAppsChoice hidden={hidden} onChange={(next) => seen.push(next)} />); });
    await show();
    expect(allByRole("button").map((b) => [nameOf(b), b.getAttribute("aria-pressed")])).toEqual([["Demo Music", "true"], ["Sample Radio", "true"]]);
    await click(getByRole("button", "Sample Radio"));
    await show(["itunes"]);
    expect(getByRole("button", "Sample Radio").getAttribute("aria-pressed")).toBe("false");
    await click(getByRole("button", "Demo Music"));
    await click(getByRole("button", "Sample Radio"));
    // An app that is not installed any more stays off when it comes back.
    expect(seen).toEqual([["itunes"], ["itunes", "spotify"], undefined]);
  });

  it("say nothing on a PC without one", async () => {
    fakeDeck.actions.run.mockImplementation(async () => []);
    await render(<MusicAppsChoice onChange={() => undefined} />);
    expect(document.querySelector(".field")).toBeNull();
  });
});

describe("in the saved profile", () => {
  const saved = (glassStrength: unknown, musicAppsHidden: unknown) => {
    const profile = defaultProfile(), card = { ...newWidget("media", 0, 0), config: { musicAppsHidden } };
    profile.layouts.standard = [{ ...profile.layouts.standard[0], widgets: [card as never] }];
    profile.settings.glassStrength = glassStrength as never;
    return JSON.parse(JSON.stringify(profile)) as Profile;
  };

  it("both come back as they were, and a damaged one costs only itself", () => {
    const good = loadRepairedProfile(saved("frosted", ["itunes"]));
    expect([good.repairs, good.profile.settings.glassStrength, good.profile.layouts.standard[0].widgets[0].config]).toEqual([[], "frosted", { musicAppsHidden: ["itunes"] }]);
    const strange = loadRepairedProfile(saved(7, ["itunes"]));
    expect([strange.repairs, strange.profile.settings.glassStrength, strange.profile.layouts.standard[0].widgets[0].config]).toEqual([["setting:glassStrength"], undefined, { musicAppsHidden: ["itunes"] }]);
    expect(loadRepairedProfile(saved("dense", "itunes")).profile.settings.glassStrength).toBe("dense");
  });

  it("a profile for sharing does not say which apps are there", () => {
    expect(shareableProfile(saved("dense", ["itunes"])).layouts.standard[0].widgets[0].config).toEqual({});
  });
});
