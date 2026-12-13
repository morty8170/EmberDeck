// run() of the real DeckProvider (happy-dom, the bridge replaced) for "Problem melden": a failed action the person
// started becomes an error message with the command as its report key and leaves a step "host.failed" with that command
// (never the message); a quiet background reload leaves neither; the browser preview (no host) offers no report.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({ native: true }));
vi.mock("../bridge", async (original) => ({
  ...(await original<typeof import("../bridge")>()),
  nativeAvailable: () => bridge.native,
  subscribe: () => () => undefined,
  call: vi.fn(async () => { throw new Error("Home Assistant hat den Zugang abgelehnt (C:\\Users\\<user>)."); }),
}));

import { DeckProvider, useDeckActions, useToastState, type DeckActions } from "../DeckContext";
import type { ToastItem } from "../toastQueue";
import { clearBreadcrumbs, snapshot } from "./breadcrumbs";

let actions: DeckActions | undefined;
let toasts: ToastItem[] = [];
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
  clearBreadcrumbs();
});
afterEach(() => { act(() => root.unmount()); container.remove(); bridge.native = true; });

async function start() {
  await act(async () => { root.render(<DeckProvider><Probe /></DeckProvider>); });
  await act(async () => { await Promise.resolve(); });
  // The failed start of this fake host is not part of these checks.
  await act(async () => { actions!.toast(""); });
}

it("marks a failed action as an error with its command and remembers only the command", async () => {
  await start();
  await act(async () => { await actions!.run("ha.test"); });
  expect(toasts.map((item) => [item.text, item.errorKey])).toEqual([["Home Assistant hat den Zugang abgelehnt (C:\\Users\\<user>).", "ha.test"]]);
  expect(snapshot().filter((crumb) => crumb.area === "host")).toEqual([expect.objectContaining({ key: "failed", value: "ha.test" })]);
  expect(JSON.stringify(snapshot())).not.toContain("Zugang");
});

it("keeps a quiet reload out of both, and offers no report in the browser preview", async () => {
  await start();
  await act(async () => { await actions!.run("weather.read", { enabled: true, name: "Example", latitude: 1, longitude: 2, unit: "celsius" }, { quiet: true }); });
  expect(toasts).toEqual([]);
  expect(snapshot().filter((crumb) => crumb.area === "host")).toEqual([]);
  bridge.native = false;
  await act(async () => { await actions!.run("ha.test"); });
  expect(toasts).toHaveLength(1);
  expect(toasts[0].errorKey).toBeUndefined();
});
