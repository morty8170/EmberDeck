// One-time hints (lane L9a, rule 5; fix round 1): a hint never covers the content or controls it explains. A widget asks
// useOnceHint(id) whether its hint is due and puts the in-flow HintChip into a slot it already has (normally the head
// line's count); the chip itself is the dismiss target (the full sentence is its name). Shown on a phone or tablet only,
// remembered on this device once tapped or once the gesture was used, never on the PC's panel or in the preview.
// Storage that fails never breaks it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cssRules } from "../../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../../test/dom";
import { asRole } from "../../test/roles";
import { dismissHint, forgetHintsForTests, HintChip, hintKey, useOnceHint } from "./OnceHint";
import { useDirectGesture } from "./useDirectGesture";

const text = "Tippe auf dich, um dein Mikrofon stummzuschalten.";

/** A head line with its count as the slot: the chip while the hint is due, else the count. */
function Head({ id = "discord-self", enabled = true }: { id?: string; enabled?: boolean }) {
  const hint = useOnceHint(id, enabled);
  return <div className="head"><strong>Lounge</strong>
    <span className="slot">{hint.visible ? <HintChip text={text} onDismiss={hint.dismiss} /> : <span className="count">8</span>}</span>
  </div>;
}
const chip = () => queryByRole("button", text);
const count = () => document.querySelector(".count");

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); asRole("remote"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("useOnceHint and HintChip", () => {
  it("puts the chip into the widget's own slot instead of the count, until the chip is tapped – then never again", async () => {
    await render(<Head />);
    expect(chip()).not.toBeNull();
    expect(chip()!.parentElement?.className).toBe("slot");
    expect(count()).toBeNull();
    // The whole sentence is the button's name and tooltip (the visible text may end with "…").
    expect(chip()!.title).toBe(text);
    await click(chip()!);
    expect(chip()).toBeNull();
    expect(count()?.textContent).toBe("8");
    expect(localStorage.getItem(hintKey("discord-self"))).toBe("1");
    cleanup();
    forgetHintsForTests();
    await render(<Head />);
    expect(chip()).toBeNull();
  });

  it("goes as soon as the gesture was used (dismissHint from the control), also while it is shown", async () => {
    await render(<Head />);
    await act(async () => { dismissHint("discord-self"); });
    expect(chip()).toBeNull();
    expect(count()).not.toBeNull();
  });

  it("is only due while the widget says so (direct controls, the right given) and keeps each hint apart", async () => {
    await render(<Head enabled={false} />);
    expect(chip()).toBeNull();
    cleanup();
    dismissHint("media-cover");
    await render(<><Head id="media-cover" /><Head /></>);
    expect(document.querySelectorAll(".hint-chip")).toHaveLength(1);
  });

  it("never shows on the PC's panel or in the device centre's preview, and stores nothing there", async () => {
    for (const role of ["panel", "preview"] as const) {
      asRole(role);
      await render(<Head />);
      expect([role, chip()]).toEqual([role, null]);
      cleanup();
    }
    expect(localStorage.length).toBe(0);
  });

  it("works without storage (private mode, blocked): shown, and gone for this visit after a tap", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    await render(<Head />);
    await click(getByRole("button", text));
    expect(chip()).toBeNull();
    cleanup();
    await render(<Head />);
    expect(chip()).toBeNull();
  });

  it("is its own control inside a gesture surface: tapping or holding the chip never taps or holds the surface", async () => {
    const surfaceTap = vi.fn(), surfaceHold = vi.fn();
    function Title() {
      const hint = useOnceHint("media-cover");
      const g = useDirectGesture({ onTap: surfaceTap, onLongPress: surfaceHold, label: "Titel" });
      return <div className="title" {...g.surface}><strong>Song</strong>{hint.visible ? <HintChip text={text} onDismiss={hint.dismiss} /> : <small>Band</small>}</div>;
    }
    await render(<Title />);
    vi.useFakeTimers();
    const touch = (type: string) => act(async () => { chip()!.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 4, isPrimary: true, pointerType: "touch", button: 0 })); });
    await touch("pointerdown");
    await act(async () => { vi.advanceTimersByTime(1000); });
    await touch("pointerup");
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    await act(async () => { chip()!.dispatchEvent(menu); });
    expect(surfaceHold).not.toHaveBeenCalled();
    await act(async () => { chip()!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    expect(surfaceTap).not.toHaveBeenCalled();
    expect(chip()).toBeNull();
    vi.useRealTimers();
  });
});

describe("HintChip covers nothing", () => {
  const css = cssRules(readFileSync(join(__dirname, "hintChip.css"), "utf8"));
  const all = css.flatMap((r) => r.declarations.map((d) => ({ selector: r.selector, ...d })));
  it("stays in the flow of its slot: never positioned, moved or pulled over its neighbours", () => {
    expect(all.filter((d) => d.prop === "position" && d.value !== "static" && d.value !== "relative")).toEqual([]);
    expect(all.filter((d) => ["top", "right", "bottom", "left", "inset", "transform", "translate", "z-index"].includes(d.prop))).toEqual([]);
    expect(all.filter((d) => d.prop.startsWith("margin") && d.value.includes("-"))).toEqual([]);
  });
  it("is a finger-sized target through the head line, ends its text with … instead of wrapping, uses nothing Chromium-only", () => {
    const button = css.find((r) => r.selector === ".hint-chip")!.declarations;
    expect(button).toContainEqual({ prop: "min-height", value: "44px", important: false });
    const textRule = css.find((r) => r.selector === ".hint-chip-text")!.declarations;
    expect(textRule).toEqual(expect.arrayContaining([{ prop: "text-overflow", value: "ellipsis", important: false }, { prop: "white-space", value: "nowrap", important: false }]));
    expect(all.filter((d) => d.prop.startsWith("-webkit-"))).toEqual([]);
    for (const r of css.filter((r) => r.declarations.some((d) => d.prop.startsWith("animation")))) {
      expect(r.context).toContain("@media (prefers-reduced-motion: no-preference)");
      expect(r.selector).toContain(".app:not(.reduce-motion)");
    }
  });
});
