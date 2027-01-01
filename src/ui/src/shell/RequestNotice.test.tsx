// Where a waiting request is said (happy-dom draws nothing: `data-box` says where things stand, "left top width height"). No notice only
// when a person can press the button of exactly that request right now; in the menu bar nothing moves for it; and what does change the
// page's height waits until no finger is down.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showsRequest } from "../agents/open";
import { cleanup, click, render } from "../test/dom";
import type { PendingRequest } from "../types";
import { calmMs, freeStretches, RequestNotice, type DockAsks } from "./RequestNotice";

const request = (key: string, agent = "Claude Code", command = "npm test") => ({ key, agent, connectionId: "c", sessionId: key, method: "PermissionRequest", payload: { tool_name: "Bash", tool_input: { command } }, choices: ["accept"], stale: false }) as unknown as PendingRequest;
const onOpen = vi.fn();
const pill = () => document.querySelector<HTMLButtonElement>(".pending-float"), entry = () => document.querySelector<HTMLButtonElement>("[data-dock=agents]");
/** What lies above everything else. */
let above: Element | null;
const Card = ({ of, box = "100 100 300 52", ...more }: { of: string; box?: string; disabled?: boolean }) => <button type="button" {...showsRequest(of)} data-box={box} {...more}>Ansehen und entscheiden</button>;

/** The app as far as it matters: a menu bar whose entry becomes the request, perhaps a window above it. */
function Deck({ requests, quiet = "", bar = ["agents", "notifications"], window: head, children }: { requests: PendingRequest[]; quiet?: "open" | "standby" | ""; /** Its entries. */ bar?: ("agents" | "notifications")[]; /** Where its title stands, and itself. */ window?: { title: string; frame?: string }; children?: React.ReactNode }) {
  const [asks, setAsks] = useState<DockAsks | null>(null);
  return <div className="app">
    {children}
    <div className="deck-dock">{bar.map((item, i) => { const ask = asks?.item === item && asks, name = { agents: "KI-Center", notifications: "Meldungen" }[item]; return <button key={item} type="button" data-dock={item} data-box={`${200 + i * 150} 700 140 56`} aria-label={ask ? ask.spoken : name} onClick={ask ? ask.open : undefined}>{ask ? ask.face : name}</button>; })}</div>
    {head && <div className="dialog-backdrop" data-box="0 0 1024 768"><section data-box={head.frame ?? "100 50 800 700"}><input data-box={head.title} /><button aria-label="Schließen" data-box="840 60 48 48" /></section></div>}
    <RequestNotice requests={requests} quiet={quiet} onOpen={onOpen} onEntry={setAsks} />
  </div>;
}
const boxOf = (element: Element) => { const [left = 0, top = 0, width = 0, height = 0] = (element.getAttribute("data-box") ?? "").split(" ").map(Number); return { left, top, width, height, right: left + width, bottom: top + height }; };
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const finger = (type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", on: Element = document.body) => act(async () => { on.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, buttons: 1 }), { pointerId: 7, pointerType: "touch" })); });

beforeEach(() => {
  vi.useFakeTimers();
  above = null;
  onOpen.mockClear();
  Object.assign(window, { innerWidth: 1024, innerHeight: 768 });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) { return { ...boxOf(this), x: 0, y: 0, toJSON: () => null } as DOMRect; });
  document.elementsFromPoint = (x, y) => [...(above ? [above] : []), ...[...document.querySelectorAll("[data-box]")].reverse().filter((one) => { const r = boxOf(one); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }), document.body];
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); delete (document as { elementsFromPoint?: unknown }).elementsFromPoint; });

describe("the menu bar", () => {
  it("has the request in place of „KI-Center“, no pill, and opens exactly it", async () => {
    await render(<Deck requests={[request("a")]} />);
    expect(pill()).toBeNull();
    expect(entry()!.getAttribute("aria-label")).toBe("Freigabe wartet: Claude Code, Befehl ausführen: npm test");
    expect(entry()!.querySelector(".dock-asks-word")!.textContent).toBe("Freigabe wartet");
    // The bar goes on measuring the entry's own name, so its neighbours keep theirs (dockFit.ts).
    expect(entry()!.querySelector("span")!.textContent).toBe("KI-Center");
    await click(entry()!);
    expect(onOpen).toHaveBeenCalledWith("a");
  });
  it("stays itself while a card shows exactly this request with its button", async () => {
    await render(<Deck requests={[request("a")]}><Card of="a" /></Deck>);
    expect([pill(), entry()!.getAttribute("aria-label")]).toEqual([null, "KI-Center"]);
  });
  it("names and opens the one nobody shows, and counts them", async () => {
    await render(<Deck requests={[request("a"), request("b", "Codex", "git push")]}><Card of="a" /></Deck>);
    expect(entry()!.getAttribute("aria-label")).toBe("Freigabe wartet: Codex, Befehl ausführen: git push");
    await click(entry()!);
    expect(onOpen).toHaveBeenCalledWith("b");
    cleanup();
    await render(<Deck requests={[request("a"), request("b", "Codex")]} />);
    expect(entry()!.textContent).toContain("2 Freigaben warten");
    expect(entry()!.querySelector(".dock-asks-count")!.textContent).toBe("2");
  });
  it("is itself again once it is answered, while its dialog is open and in Standby", async () => {
    await render(<Deck requests={[request("a")]} />);
    for (const over of [{ requests: [] }, { requests: [request("a")], quiet: "open" }, { requests: [request("a")], quiet: "standby" }] as const) {
      await render(<Deck {...over} requests={[...over.requests]} />);
      expect([pill(), entry()!.getAttribute("aria-label")]).toEqual([null, "KI-Center"]);
      await render(<Deck requests={[request("a")]} />);
      expect(entry()!.getAttribute("aria-label")).toContain("Freigabe wartet");
    }
  });
  it("does not change under the finger that is on it", async () => {
    await render(<Deck requests={[]} />);
    await finger("pointerdown", entry()!);
    await render(<Deck requests={[request("a")]} />);
    await later(900);
    expect(entry()!.getAttribute("aria-label")).toBe("KI-Center");
    await finger("pointerup", entry()!);
    await later(calmMs + 10);
    expect(entry()!.getAttribute("aria-label")).toContain("Freigabe wartet");
  });
  it("is not left for a message that passes by", async () => {
    await render(<Deck requests={[request("a")]}><div className="toast-stack"><p className="toast" /></div></Deck>);
    above = document.querySelector(".toast");
    await later(900);
    expect([pill(), entry()!.getAttribute("aria-label")]).toEqual([null, expect.stringContaining("Freigabe wartet")]);
  });
});

describe("a bar without „KI-Center“", () => {
  const messages = () => document.querySelector<HTMLButtonElement>("[data-dock=notifications]")!;
  it("has the request at „Meldungen“, which opens exactly it and is itself again afterwards", async () => {
    await render(<Deck bar={["notifications"]} requests={[request("a")]} />);
    expect([pill(), messages().getAttribute("aria-label"), messages().querySelector("span")!.textContent]).toEqual([null, "Freigabe wartet: Claude Code, Befehl ausführen: npm test", "Meldungen"]);
    await click(messages());
    expect(onOpen).toHaveBeenCalledWith("a");
    await render(<Deck bar={["notifications"]} requests={[]} />);
    expect(messages().getAttribute("aria-label")).toBe("Meldungen");
  });
  it("where both are, „Meldungen“ stays itself", async () => {
    await render(<Deck requests={[request("a")]} />);
    expect([entry()!.getAttribute("aria-label"), messages().getAttribute("aria-label")]).toEqual([expect.stringContaining("Freigabe wartet"), "Meldungen"]);
  });
  it("goes from one to the other when the bar changes", async () => {
    await render(<Deck bar={["notifications"]} requests={[request("a")]} />);
    await render(<Deck requests={[request("a")]} />);
    expect([entry()!.getAttribute("aria-label"), messages().getAttribute("aria-label")]).toEqual([expect.stringContaining("Freigabe wartet"), "Meldungen"]);
  });
});

describe("in doubt it is said", () => {
  const cases: Record<string, [of: string, box: string]> = {
    "the button of another request": ["other", "100 100 300 52"],
    "a card on another page": ["a", "1400 100 300 52"],
    "a button that is cut by the edge": ["a", "100 740 300 52"],
    "a card too small for its button": ["a", "100 100 300 12"],
    "a card that is not drawn": ["a", ""],
  };
  for (const [name, [of, box]] of Object.entries(cases)) it(name, async () => {
    await render(<Deck requests={[request("a")]}><Card of={of} box={box} /></Deck>);
    expect(entry()!.getAttribute("aria-label")).toContain("Freigabe wartet");
  });
  it("a button that cannot be pressed, something above it", async () => {
    await render(<Deck requests={[request("a")]}><Card of="a" disabled /></Deck>);
    expect(entry()!.getAttribute("aria-label")).toContain("Freigabe wartet");
    cleanup();
    await render(<Deck requests={[request("a")]}><div inert><Card of="a" /></div></Deck>);
    expect(entry()!.getAttribute("aria-label")).toContain("Freigabe wartet");
    cleanup();
    // Everything is covered, the bar as well: the pill.
    above = document.createElement("div");
    await render(<Deck requests={[request("a")]}><Card of="a" /></Deck>);
    expect(pill()!.dataset.in).toBe("row");
  });
  it("a page that says nothing about places", async () => {
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    await render(<Deck requests={[request("a")]}><Card of="a" /></Deck>);
    expect(pill()!.textContent).toContain("Freigabe wartet");
  });
});

describe("a window above the bar", () => {
  it("has it in the free room of its head line, where nothing moves", async () => {
    await render(<Deck requests={[request("a")]} window={{ title: "120 60 200 48" }} />);
    expect([pill()!.dataset.in, pill()!.style.top, pill()!.style.right]).toEqual(["head", "62px", `${1024 - 840 + 8}px`]);
    expect(pill()!.textContent).toContain("Freigabe wartet");
    await click(pill()!);
    expect(onOpen).toHaveBeenCalledWith("a");
  });
  it("has the number there when the words have no room, and a row of its own when nothing has", async () => {
    await render(<Deck requests={[request("a")]} window={{ title: "120 60 600 48" }} />);
    expect([pill()!.dataset.in, pill()!.textContent!.trim(), pill()!.getAttribute("aria-label")]).toEqual(["head", "1", "Freigabe wartet: Claude Code, Befehl ausführen: npm test"]);
    await render(<Deck requests={[request("a")]} window={{ title: "120 60 700 48" }} />);
    await later(900);
    expect(pill()!.dataset.in).toBe("row");
  });
  it("has it below a small window without room in its head line: the page keeps its height", async () => {
    await render(<Deck requests={[request("a")]} window={{ title: "120 60 700 48", frame: "100 50 800 600" }} />);
    expect(pill()!.dataset.in).toBe("below");
  });
  it("gives it back to the bar at once when it closes", async () => {
    await render(<Deck requests={[request("a")]} window={{ title: "120 60 200 48" }} />);
    await finger("pointerdown");
    await finger("pointerup");
    await render(<Deck requests={[request("a")]} />);
    expect([pill(), entry()!.getAttribute("aria-label")]).toEqual([null, expect.stringContaining("Freigabe wartet")]);
  });
  it("finds free room from the right", () => {
    expect(freeStretches([[120, 320], [500, 560]], 100, 840)).toEqual([[560, 840], [320, 500], [100, 120]]);
    expect(freeStretches([[90, 900]], 100, 840)).toEqual([]);
  });
});

describe("a row of its own moves the page, so it waits for the finger", () => {
  const bare = (requests: PendingRequest[], quiet: "open" | "standby" | "" = "") => render(<Deck bar={[]} requests={requests} quiet={quiet} />);
  it("comes only when none is down and 600 ms after the last touch", async () => {
    await bare([]);
    await finger("pointerdown");
    await bare([request("a")]);
    for (let i = 0; i < 6; i++) { await later(500); await finger("pointermove"); }
    expect(pill()).toBeNull();
    await finger("pointerup");
    await later(calmMs - 50);
    expect(pill()).toBeNull();
    await later(60);
    expect(pill()!.dataset.in).toBe("row");
  });
  it("goes the same way", async () => {
    await bare([request("a")]);
    expect(pill()).not.toBeNull();
    await finger("pointerdown");
    await bare([]);
    await later(900);
    expect(pill()).not.toBeNull();
    // A tap on what is no longer there opens nothing.
    await click(pill()!);
    expect(onOpen).not.toHaveBeenCalled();
    await finger("pointercancel");
    await later(calmMs + 10);
    expect(pill()).toBeNull();
  });
  it("keeps its place below the dialog it opened, unseen, and makes way for Standby at once", async () => {
    await bare([request("a")]);
    await finger("pointerdown", pill()!);
    await finger("pointerup", pill()!);
    await bare([request("a")], "open");
    await later(2000);
    expect([pill()!.dataset.in, pill()!.hasAttribute("inert")]).toEqual(["row", true]);
    await bare([request("a")], "standby");
    expect(pill()).toBeNull();
  });
  it("does not wait for ever for a finger whose end was lost", async () => {
    await bare([]);
    await finger("pointerdown");
    await bare([request("a")]);
    await later(9_000);
    expect(pill()).toBeNull();
    await later(1_500);
    expect(pill()).not.toBeNull();
  });
});
