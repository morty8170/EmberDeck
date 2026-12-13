// Component tests (happy-dom): the places that leave steps for "Problem melden". A page change leaves the page's number,
// never the name the person gave it; a dialog leaves its id. Page names are invented and personal on purpose.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { act } from "react";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import { defaultProfile, uid } from "../profile";
import { usePages } from "../shell/usePages";
import type { Profile } from "../types";
import { clearBreadcrumbs, snapshot } from "./breadcrumbs";

let goTo: (index: number) => void = () => undefined;
function Pages({ profile }: { profile: Profile }) {
  goTo = usePages(profile, "standard").goToPage;
  return null;
}

beforeEach(() => clearBreadcrumbs());
afterEach(cleanup);

describe("steps of the shell", () => {
  it("name a page by its number, never by its name", async () => {
    const profile = defaultProfile();
    profile.layouts.standard = [
      { id: uid(), name: "Lenas Zimmer", widgets: [] },
      { id: uid(), name: "Arbeit bei Beispiel GmbH", widgets: [] },
      { id: uid(), name: "x", widgets: [] },
    ];
    fakeDeck.reset({ profile });
    await render(<Pages profile={profile} />);
    await act(async () => { goTo(1); });
    await act(async () => { goTo(2); });
    const pages = snapshot().filter((crumb) => crumb.area === "nav" && crumb.key === "page").map((crumb) => crumb.value);
    expect(pages).toEqual(["1", "2", "3"]);
    const all = JSON.stringify(snapshot());
    for (const name of profile.layouts.standard.map((page) => page.name)) expect(all).not.toContain(`"${name}"`);
    expect(all).not.toContain("Lenas");
  });

  it("leave nothing for a single page", async () => {
    const profile = defaultProfile();
    profile.layouts.standard = [{ id: uid(), name: "Nur eine", widgets: [] }];
    fakeDeck.reset({ profile });
    await render(<Pages profile={profile} />);
    expect(snapshot().filter((crumb) => crumb.key === "page")).toEqual([]);
  });
});
