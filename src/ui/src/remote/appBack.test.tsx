// The Android app's back button on the phone page (remote/appBack.ts, review INT2 I1 and RC M-4): back closes what is
// open on top – every Dialog (the placeholder sheet, a confirmation over it), the device sheet, the opened audio island –
// and says it handled it (preventDefault), so the app neither shows its hint nor closes. Nothing open: the app's own back.
// Invented data.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import type { DeviceNav } from "../App";
import { Dialog } from "../dialogs/Dialog";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { setTransport } from "../transport";
import type { Media, Snapshot, Widget } from "../types";
import { APP_BACK_EVENT, listenAppBack } from "./appBack";
import { DeviceIsland } from "./DeviceIsland";
import { DeviceSheet } from "./DeviceSheet";
import { RemotePlaceholder } from "./RemoteWidgets";

let stop: () => void = () => undefined;
/** The app's back press: true when the page took it (the app then does nothing else). */
async function back() {
  const event = new Event(APP_BACK_EVENT, { cancelable: true });
  await act(async () => { window.dispatchEvent(event); });
  return event.defaultPrevented;
}
/** Renders inside the page's root (.app), as the dashboard does. */
async function onPage(node: Parameters<typeof render>[0]) {
  const app = document.createElement("div");
  app.className = "app";
  document.body.append(app);
  app.append(await render(node));
}

beforeEach(() => {
  const profile = defaultProfile();
  profile.settings.reducedMotion = true;
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot } as Snapshot });
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
  stop = listenAppBack();
});
afterEach(() => { stop(); cleanup(); document.body.replaceChildren(); });

describe("the Android app's back on the phone page", () => {
  it("closes the top Dialog first, then the one below, then leaves back to the app", async () => {
    function Asking() {
      const [outer, setOuter] = useState(true);
      const [inner, setInner] = useState(false);
      return <>{outer && <Dialog title="Außen" onClose={() => setOuter(false)}><button onClick={() => setInner(true)}>Löschen</button>
        {inner && <Dialog title="Wirklich?" onClose={() => setInner(false)}><p>Rückfrage</p></Dialog>}
      </Dialog>}</>;
    }
    await onPage(<Asking />);
    // The confirmation opens from the dialog (later, so above it).
    await click(getByRole("button", "Löschen"));
    expect(queryByRole("dialog", "Wirklich?")).not.toBeNull();
    expect(await back()).toBe(true);
    expect(queryByRole("dialog", "Wirklich?")).toBeNull();
    expect(queryByRole("dialog", "Außen")).not.toBeNull();
    expect(await back()).toBe(true);
    expect(queryByRole("dialog", "Außen")).toBeNull();
    expect(await back()).toBe(false);
  });

  it("closes the placeholder sheet (a Dialog, review RC M-4)", async () => {
    const widget: Widget = { id: "w-x", kind: "windows", x: 0, y: 0, w: 3, h: 2, config: {} };
    await onPage(<RemotePlaceholder shown={{ kind: "pc-only", reason: "Dieser Teil bleibt am PC." }} widget={widget} />);
    await click(document.querySelector<HTMLButtonElement>(".remote-placeholder")!);
    expect(document.querySelector(".remote-placeholder-sheet")).not.toBeNull();
    expect(await back()).toBe(true);
    expect(document.querySelector(".remote-placeholder-sheet")).toBeNull();
  });

  it("closes the device sheet", async () => {
    const nav: DeviceNav = { pages: [], pageIndex: 0, goToPage: () => undefined, mode: "standard", selectMode: () => undefined, views: [] };
    function Sheet() {
      const [open, setOpen] = useState(true);
      return <>{open && <DeviceSheet nav={nav} platform="android" wake={{ available: false, held: false, toggle: () => undefined }} onClose={() => setOpen(false)} />}</>;
    }
    await onPage(<Sheet />);
    expect(getByRole("dialog", "Dieses Gerät")).toBeTruthy();
    expect(await back()).toBe(true);
    expect(queryByRole("dialog", "Dieses Gerät")).toBeNull();
    expect(await back()).toBe(false);
  });

  it("closes the opened audio island", async () => {
    const media = { available: true, source: "Demo-Player", title: "Slow Ember", artist: "Demo Ensemble", playing: false, duration: 200, position: 30,
      controls: { play: true, previous: true, next: true, seek: true } } as Media;
    fakeDeck.reset({ snapshot: { ...emptySnapshot, media } as Snapshot });
    await onPage(<DeviceIsland />);
    await click(document.querySelector<HTMLButtonElement>(".di-pill")!);
    expect(document.querySelector(".device-island.open")).not.toBeNull();
    expect(await back()).toBe(true);
    expect(document.querySelector(".device-island.open")).toBeNull();
    expect(await back()).toBe(false);
  });

  it("leaves a back that a sheet already answered alone", async () => {
    const onClose = vi.fn();
    await onPage(<Dialog title="Außen" onClose={onClose}><p>Text</p></Dialog>);
    const event = new Event(APP_BACK_EVENT, { cancelable: true });
    event.preventDefault();
    await act(async () => { window.dispatchEvent(event); });
    expect(onClose).not.toHaveBeenCalled();
  });
});
