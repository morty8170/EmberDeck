// The marks of a foreign profile load with the first file (fileMarks.ts). Should that part be missing, nothing of the file is taken over:
// its shortcuts would start without ever asking.
import { afterEach, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("./fileMarks", () => { throw new Error("missing file"); });

import { defaultProfile } from "../profile";
import { cleanup, click, getByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { LoadErrorDialog } from "./Recovery";

afterEach(cleanup);

it("a file whose marks cannot be loaded is not taken over, and that is said", async () => {
  const profile = defaultProfile();
  profile.shortcuts = [{ id: "f", label: "Fremd", type: "url", target: "https://example.com/" }];
  fakeDeck.reset();
  fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "profile.import" ? { file: 7, data: profile } : method === "backups.list" ? [] : method === "profiles.list" ? undefined : true));
  await render(<LoadErrorDialog reason="Die Profildatei ist beschädigt oder nicht lesbar." />);
  await settle();
  await click(getByRole("button", "Datei importieren …"));
  await vi.waitFor(() => expect(fakeDeck.actions.fileDone).toHaveBeenCalledWith(7));
  expect(fakeDeck.actions.replace).not.toHaveBeenCalled();
  expect(fakeDeck.profile.shortcuts.map(({ label }) => label)).not.toContain("Fremd");
  expect(fakeDeck.actions.toast).toHaveBeenCalledOnce();
});
