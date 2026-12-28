// "Vom Handy": one card for the phone's notifications and the files that came from it. Whoever uses only one of them sees
// only that one, and it has the whole card. The two parts are stand-ins here.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { setLanguage } from "../i18n";
import type { PartState } from "./phoneFace";

const parts = vi.hoisted(() => ({ notices: "empty" as string, files: "empty" as string }));
vi.mock("./PhoneNotices", () => ({ usePhoneNotices: () => parts.notices, PhoneNotices: () => <p data-part="notices" /> }));
vi.mock("./PhoneFiles", () => ({ usePhoneFiles: () => parts.files, PhoneFiles: () => <p data-part="files" /> }));
import { PhoneCard } from "./PhoneCard";
import { phoneFace } from "./phoneFace";

afterEach(() => { cleanup(); setLanguage("de"); });
const show = async (notices: PartState, files: PartState) => { Object.assign(parts, { notices, files }); await render(<PhoneCard />); };
const shown = () => [...document.querySelectorAll<HTMLElement>("[data-part]")].map((el) => el.dataset.part);

describe("what the card shows", () => {
  it("is every part that has something, the notifications first", () => {
    expect(phoneFace("filled", "filled")).toEqual(["notices", "files"]);
    for (const rest of ["empty", "unset"] as const) {
      expect(phoneFace("filled", rest)).toEqual(["notices"]);
      expect(phoneFace(rest, "filled")).toEqual(["files"]);
    }
  });

  it("is one sentence when nothing came yet, another when no part is set up", () => {
    expect([phoneFace("empty", "empty"), phoneFace("empty", "unset"), phoneFace("unset", "empty")]).toEqual(["empty", "empty", "empty"]);
    expect(phoneFace("unset", "unset")).toBe("unset");
  });
});

describe("the card", () => {
  it("gives one part all of its room and shares it between two", async () => {
    await show("filled", "empty");
    expect(shown()).toEqual(["notices"]);
    expect(document.querySelector<HTMLElement>(".phone-card")!.childElementCount).toBe(1);
    cleanup();
    await show("filled", "filled");
    expect(shown()).toEqual(["notices", "files"]);
    expect(document.querySelector<HTMLElement>(".phone-card")!.childElementCount).toBe(2);
  });

  it("says calmly that there is nothing yet, or that nothing is set up, in both languages", async () => {
    for (const [language, state, text] of [["de", "empty", "Noch nichts vom Handy"], ["en", "empty", "Nothing from your phone yet"], ["de", "unset", "Noch kein Handy eingerichtet"], ["en", "unset", "No phone set up yet"]] as const) {
      setLanguage(language);
      await show(state, state);
      expect(document.querySelector(".empty-state strong")?.textContent).toBe(text);
      expect(shown()).toEqual([]);
      cleanup();
    }
  });
});
