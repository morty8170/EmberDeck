// run() of the real DeckProvider (happy-dom, the bridge replaced): a background reload asked with { quiet: true } that
// fails shows no message (the widget shows the failure itself), an action the person started still does; one asked with
// { failed } hands its text to the caller instead.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("./bridge", async (original) => ({
  ...(await original<typeof import("./bridge")>()),
  nativeAvailable: () => false,
  subscribe: () => () => undefined,
  call: vi.fn(async () => { throw new Error("Open-Meteo ist nicht erreichbar."); }),
}));

import { DeckProvider, useDeckActions, useToastState, type DeckActions } from "./DeckContext";

let actions: DeckActions | undefined;
const place = { enabled: true, name: "Example", latitude: 52.5, longitude: 13.4, unit: "celsius" as const };
function Probe() {
  actions = useDeckActions();
  const { toasts } = useToastState();
  return <output>{toasts.map((item) => item.text).join("|")}</output>;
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

it("keeps a failed background reload quiet and still reports a failed action", async () => {
  await act(async () => { root.render(<DeckProvider><Probe /></DeckProvider>); });
  await act(async () => { await Promise.resolve(); });
  let result: unknown = "unset";
  await act(async () => { result = await actions!.run("weather.read", place, { quiet: true }); });
  expect(result).toBeUndefined();
  expect(container.querySelector("output")?.textContent).toBe("");
  await act(async () => { await actions!.run("weather.read", place); });
  expect(container.querySelector("output")?.textContent).toBe("Open-Meteo ist nicht erreichbar.");
});

it("hands a failure to a caller that shows it itself, without a message", async () => {
  await act(async () => { root.render(<DeckProvider><Probe /></DeckProvider>); });
  await act(async () => { await Promise.resolve(); });
  const failed = vi.fn();
  let result: unknown = "unset";
  await act(async () => { result = await actions!.run("weather.read", place, { failed }); });
  expect(result).toBeUndefined();
  expect(failed).toHaveBeenCalledExactlyOnceWith("Open-Meteo ist nicht erreichbar.");
  expect(container.querySelector("output")?.textContent).toBe("");
});
