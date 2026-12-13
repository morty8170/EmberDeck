// Which role the phone page takes. At the panel's own origin (https://emberdeck.local) it is only ever the device
// center's preview, and only inside that frame: a web wallpaper frame may navigate itself to remote.html#preview (the
// frame rule allows that address for every frame), so the frame element must carry the preview's marker. Anywhere else
// at that origin the page stays inert. On the PC's network address it is a phone or tablet.
import { describe, expect, it } from "vitest";
import { pageRole, PANEL_ORIGIN, PREVIEW_MARKER } from "./pageRole";

type FrameLike = Pick<Element, "hasAttribute">;
type Fake = { location: { origin: string; hash: string }; parent: unknown; frameElement: FrameLike | null };
const frame = (marked: boolean): FrameLike => ({ hasAttribute: (name: string) => marked && name === PREVIEW_MARKER });
function page(origin: string, hash: string, frameElement: FrameLike | null, framed = true): Fake {
  const self = { location: { origin, hash }, parent: undefined as unknown, frameElement };
  self.parent = framed ? {} : self;
  return self;
}

describe("page role", () => {
  it("is the preview only in the marked frame of the device center", () => {
    expect(pageRole(page(PANEL_ORIGIN, "#preview", frame(true)))).toBe("preview");
  });

  it("stays inert in any other frame or window at the panel's origin, whatever the fragment says", () => {
    expect(pageRole(page(PANEL_ORIGIN, "#preview", frame(false)))).toBe("inert"); // a wallpaper frame navigated here
    expect(pageRole(page(PANEL_ORIGIN, "#preview", null))).toBe("inert"); // frameElement not readable
    expect(pageRole(page(PANEL_ORIGIN, "#preview", null, false))).toBe("inert"); // opened on its own
    expect(pageRole(page(PANEL_ORIGIN, "#pair=ICEiIyQlJicoKSorLC0uLw", frame(true)))).toBe("inert");
    expect(pageRole(page(PANEL_ORIGIN, "", frame(true)))).toBe("inert");
  });

  it("does not let a throwing frameElement getter decide", () => {
    const p = page(PANEL_ORIGIN, "#preview", null);
    Object.defineProperty(p, "frameElement", { get() { throw new Error("cross-origin"); } });
    expect(pageRole(p)).toBe("inert");
  });

  it("is a phone or tablet on the PC's network address", () => {
    expect(pageRole(page("http://192.0.2.10:47823", "", null, false))).toBe("remote");
    expect(pageRole(page("http://192.0.2.10:47823", "#preview", frame(true)))).toBe("remote");
    expect(pageRole(page("http://127.0.0.1:47823", "#pair=x", null, false))).toBe("remote");
  });
});
