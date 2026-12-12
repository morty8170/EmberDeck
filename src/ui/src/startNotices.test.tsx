// Component test (happy-dom, the bridge replaced): the messages at start (repaired profile, profile from the previous
// version) come in the language of the loaded profile, also when the remembered language is another one (an imported
// profile, emptied WebView2 data). The profile is invented.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({ language: "en" as "de" | "en" }));
vi.mock("./bridge", async (original) => ({
  ...(await original<typeof import("./bridge")>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  call: vi.fn(async (method: string) => {
    if (method === "init") {
      const { defaultProfile } = await import("./profile");
      const { emptySnapshot } = await import("./snapshotStore");
      const profile = defaultProfile();
      profile.settings.language = host.language;
      // Incomplete evening profile: left out on loading, which is one repair.
      (profile.settings as Record<string, unknown>).evening = { enabled: true };
      return { profile, profileRecovered: Date.UTC(2026, 10, 3, 9, 30), snapshot: emptySnapshot, requests: [], notifications: [], version: "0.25.2" };
    }
    return true;
  }),
}));

import { DeckProvider, useToastState } from "./DeckContext";
import { language, setLanguage } from "./i18n";

function Probe() {
  const { toasts } = useToastState();
  return <output>{toasts.map((item) => item.text).join("|")}</output>;
}
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); setLanguage("de"); });

const start = async () => {
  await act(async () => { root.render(<DeckProvider><Probe /></DeckProvider>); });
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
  return container.querySelector("output")?.textContent ?? "";
};

it("writes the start messages in the profile's language, not in the remembered one", async () => {
  host.language = "en";
  localStorage.setItem("emberdeck-language", "de");
  setLanguage("de");
  const text = await start();
  expect(language()).toBe("en");
  expect(text).toContain("Profile loaded from the previous version of");
  expect(text).toContain("Profile loaded: 1 invalid entries were left out");
  expect(text).not.toContain("Profil geladen");
  expect(text).not.toContain("Vorversion");
});

it("keeps German for a German profile after an English session", async () => {
  host.language = "de";
  localStorage.setItem("emberdeck-language", "en");
  setLanguage("en");
  const text = await start();
  expect(language()).toBe("de");
  expect(text).toContain("Profil geladen: 1 ungültige Einträge");
  expect(text).toContain("Profil aus der Vorversion vom");
});
