// run() of the real DeckProvider (happy-dom, the bridge replaced) when the person says no to the PC's own question: the
// message says so and nothing more. It is no error, so it offers no report; a real failure of the same command still does.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { csharpTexts } from "./test/shownTexts";

const host = vi.hoisted(() => ({ error: "" }));
vi.mock("./bridge", async (original) => ({
  ...(await original<typeof import("./bridge")>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  call: vi.fn(async (method: string) => {
    if (method === "init") return { profile: null, snapshot: {}, requests: [], notifications: [], version: "1.0.0", app: null };
    if (method !== "games.launch") return null;
    throw new Error(host.error);
  }),
}));

import { DeckProvider, useDeckActions, useToastState, type DeckActions } from "./DeckContext";
import { needsNewer } from "./newer";
import { cancelledMessages } from "./startCancelled";
import type { ToastItem } from "./toastQueue";

let actions: DeckActions | undefined, toasts: ToastItem[] = [];
function Probe() {
  actions = useDeckActions();
  toasts = useToastState().toasts;
  return null;
}
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

it("says that a start was cancelled without offering a report", async () => {
  await act(async () => { root.render(<DeckProvider><Probe /></DeckProvider>); });
  await act(async () => { await Promise.resolve(); });
  const launch = async (error: string) => {
    host.error = error;
    await act(async () => { await actions!.run("games.launch", { id: "g" }); });
    return toasts.at(-1)!;
  };
  for (const text of ["Aktion abgebrochen.", "Start abgebrochen.", "Dieser Shortcut läuft gerade noch."]) {
    const shown = await launch(text);
    expect(shown.text).toBe(text);
    expect(shown.errorKey).toBeUndefined();
  }
  // The same for a shortcut of a later version (newer.ts): the sentence says all there is to do.
  expect(await launch("Braucht ein neueres EmberDeck.")).toMatchObject({ text: "Braucht ein neueres EmberDeck." });
  expect(toasts.at(-1)!.errorKey).toBeUndefined();
  expect(await launch("Unbekannter Aktionstyp.")).toMatchObject({ text: "Unbekannter Aktionstyp.", errorKey: "games.launch" });
});

it("knows exactly the texts the host cancels a start with", () => {
  const host = csharpTexts("src/EmberDeck").map(({ text }) => text);
  expect(cancelledMessages.length).toBeGreaterThan(0);
  expect([...cancelledMessages, needsNewer].filter((text) => !host.includes(text))).toEqual([]);
});
