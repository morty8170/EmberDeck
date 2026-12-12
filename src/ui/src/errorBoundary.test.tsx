// Component tests (happy-dom, no host): an error while drawing one part replaces only that part with a notice. A
// dialog keeps its frame and can still be closed; around the whole interface a last notice offers to load it again
// instead of an empty window. (The raster's widget cards: widgetGrid.test.tsx.)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render } from "./test/dom";
import { RootBoundary, WidgetBoundary } from "./ErrorBoundary";
import { Dialog } from "./dialogs";

const state = { broken: true };
function Part({ name }: { name: string }) {
  if (state.broken) throw new TypeError("Cannot read properties of undefined (reading 'filter')");
  return <p>{name}</p>;
}

beforeEach(() => {
  fakeDeck.reset();
  state.broken = true;
  // React reports caught errors on the console; main.tsx sends them to the host log instead.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("widget boundary", () => {
  it("keeps its neighbours and draws the part again after Try again", async () => {
    await render(<main><WidgetBoundary><Part name="Teil" /></WidgetBoundary><p>Nachbar</p></main>);
    expect(getByRole("alert").textContent).toContain("Widget konnte nicht angezeigt werden.");
    expect(document.body.textContent).toContain("Nachbar");
    state.broken = false;
    await click(getByRole("button", "Erneut versuchen"));
    expect(queryByRole("alert")).toBeNull();
    expect(document.body.textContent).toContain("Teil");
  });
});

describe("dialog boundary", () => {
  it("keeps the dialog with its title and close button around the notice", async () => {
    const onClose = vi.fn();
    await render(<Dialog title="Mixer" onClose={onClose}><Part name="Inhalt" /></Dialog>);
    const dialog = getByRole("dialog", "Mixer");
    expect(getByRole("alert", undefined, dialog).textContent).toContain("Dieser Bereich konnte nicht angezeigt werden.");
    await click(getByRole("button", "Schließen", dialog));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("root boundary", () => {
  it("shows what happened and a way to load the interface again instead of an empty window", async () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload } as Location);
    await render(<RootBoundary><nav>Dock</nav><Part name="App" /></RootBoundary>);
    expect(getByRole("heading", "Die Oberfläche hat einen Fehler")).toBeTruthy();
    expect(getByRole("alert").textContent).toContain("Deine Einstellungen sind gespeichert.");
    await click(getByRole("button", "Neu laden"));
    expect(reload).toHaveBeenCalled();
  });
});
