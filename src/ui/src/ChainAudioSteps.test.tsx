// Component test (happy-dom, no host): the shortcut editor offers saved audio profiles as a step of the action chain,
// appends the step to the chain's JSON and names the audio steps (a deleted profile is marked). The WebView bridge is
// never reached: DeckContext is replaced.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => ({
  useDeckActions: () => deck.value,
  useProfile: () => (deck.value as { profile: Profile }).profile,
}));

import { defaultProfile } from "./profile";
import { ChainAudioSteps } from "./ChainAudioSteps";

let container: HTMLDivElement;
let root: Root;
let chain: string;
const onChange = vi.fn((next: string) => { chain = next; root.render(<ChainAudioSteps chain={chain} onChange={onChange} />); });
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const profile = defaultProfile();
  profile.settings.audioProfiles = [{ id: "p-headset", name: "Headset" }, { id: "p-quiet", name: "Leise" }];
  deck.value = { profile, toast: vi.fn() };
  onChange.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function render(text: string) {
  chain = text;
  await act(async () => { root.render(<ChainAudioSteps chain={chain} onChange={onChange} />); });
}
const button = () => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Als Schritt anhängen"))!;

describe("audio profile as a chain step in the shortcut editor", () => {
  it("appends the chosen profile as a step and then names it", async () => {
    await render('[{"type":"url","target":"https://example.com"}]');
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="Audioprofil für den Schritt"]')!;
    await act(async () => { select.value = "p-quiet"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => { button().click(); });
    expect(JSON.parse(chain)).toEqual([{ type: "url", target: "https://example.com" }, { type: "audio", target: "p-quiet" }]);
    expect(container.textContent).toContain("Schritt 2: Audioprofil „Leise“");
  });

  it("marks a step whose profile was deleted and keeps a broken chain unchanged", async () => {
    await render('[{"type":"audio","target":"p-gone"}]');
    expect(container.querySelector(".warning")?.textContent).toBe("Schritt 1: Dieses Audioprofil gibt es nicht mehr. So startet die Kette nicht.");
    await render("[{");
    await act(async () => { button().click(); });
    expect(onChange).not.toHaveBeenCalled();
    expect(deck.value.toast).toHaveBeenCalledWith("Die Aktionskette ist kein gültiges JSON. Bitte zuerst korrigieren.");
  });

  it("points to the mixer while there is no audio profile yet", async () => {
    (deck.value.profile as Profile).settings.audioProfiles = [];
    await render("");
    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).toContain("Audioprofile legst du im Mixer an.");
  });
});
