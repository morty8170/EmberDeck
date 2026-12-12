// EmberDeck's own repository comes from the host ("init", app.repository; one source: EmberDeck.csproj). Component
// tests (happy-dom, no host): the GitHub widget's example, its default and the feedback form use that value and name
// no repository by themselves. "octo/demo" is an invented repository.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "0.26.0", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});

import { appRepository, setAppRepository } from "./appRepository";
import { defaultProfile, newWidget } from "./profile";
import { FeedbackDialog, GitHubWidget } from "./GitHubWidget";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  deck.value = {
    profile: defaultProfile(),
    snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] } },
    run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn(),
  };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setAppRepository(undefined);
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  await act(async () => { await Promise.resolve(); });
}

describe("the repository from the host", () => {
  it("takes only owner/name and is empty until the host sent it", () => {
    expect(appRepository()).toBe("");
    setAppRepository("octo/demo");
    expect(appRepository()).toBe("octo/demo");
    for (const wrong of ["", "octo", "https://github.com/octo/demo", "octo/demo.git", 42, null]) {
      setAppRepository(wrong);
      expect(appRepository()).toBe("");
    }
  });

  it("is where a new GitHub widget starts, and without it the widget starts empty", () => {
    expect(newWidget("github").config).toEqual({});
    setAppRepository("octo/demo");
    expect(newWidget("github").config).toEqual({ githubRepos: ["octo/demo"] });
  });

  it("is the example of an empty GitHub widget, which names none without it", async () => {
    await render(<GitHubWidget widget={{ ...newWidget("github"), config: {} }} />);
    expect(container.textContent).toContain("Noch kein Repository");
    expect(container.textContent).not.toContain("Zum Beispiel");
    setAppRepository("octo/demo");
    await render(<GitHubWidget widget={{ ...newWidget("github"), id: "other", config: {} }} />);
    expect(container.textContent).toContain("Zum Beispiel octo/demo oder ein eigenes Repository.");
  });

  it("is where feedback goes", async () => {
    setAppRepository("octo/demo");
    await render(<FeedbackDialog onClose={() => undefined} />);
    const title = document.body.querySelector<HTMLInputElement>(".issue-composer input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, "Absturz beim Start");
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const preview = [...document.body.querySelectorAll("button")].find((b) => b.textContent?.includes("Vorschau"))!;
    await act(async () => { preview.click(); });
    expect(document.body.textContent).toContain("Repository: octo/demo");
  });
});
