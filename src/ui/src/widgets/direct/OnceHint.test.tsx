// OnceHint (lane L9a, rule 5): a calm hint the first time a direct control is there ("Tippe auf dich, um dein Mikrofon
// stummzuschalten"), on a phone or tablet only, remembered on this device once it is closed or the gesture was used,
// never again after that. Never on the PC's panel and never in the device centre's preview (a picture of the device,
// which may not write the panel's storage). Storage that fails never breaks it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cssRules } from "../../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../../test/dom";
import { setTransport, type HostRole } from "../../transport";
import { dismissHint, forgetHintsForTests, hintKey, OnceHint } from "./OnceHint";

const roles: Record<HostRole, string> = { panel: "webview", remote: "socket", preview: "preview" };
const asRole = (role: HostRole) => setTransport({ kind: roles[role] as never, send: () => undefined, onMessage: () => undefined, ready: () => true,
  onState: (fn) => { fn("open"); return () => undefined; } }, role);
const text = "Tippe auf dich, um dein Mikrofon stummzuschalten.";
const hint = () => queryByRole("note", text);

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); asRole("remote"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("OnceHint", () => {
  it("shows once on a phone, until it is closed – then never again on this device", async () => {
    await render(<OnceHint id="discord-self" text={text} />);
    expect(hint()).not.toBeNull();
    await click(getByRole("button", "Hinweis schließen"));
    expect(hint()).toBeNull();
    expect(localStorage.getItem(hintKey("discord-self"))).toBe("1");
    cleanup();
    forgetHintsForTests();
    await render(<OnceHint id="discord-self" text={text} />);
    expect(hint()).toBeNull();
  });

  it("goes as soon as the gesture was used (dismissHint), also while it is shown", async () => {
    await render(<OnceHint id="discord-self" text={text} />);
    expect(hint()).not.toBeNull();
    await act(async () => { dismissHint("discord-self"); });
    expect(hint()).toBeNull();
    expect(localStorage.getItem(hintKey("discord-self"))).toBe("1");
  });

  it("keeps each hint apart", async () => {
    dismissHint("media-cover");
    await render(<><OnceHint id="media-cover" text="Cover antippen" /><OnceHint id="discord-self" text={text} /></>);
    expect(queryByRole("note", "Cover antippen")).toBeNull();
    expect(hint()).not.toBeNull();
  });

  it("never shows on the PC's panel or in the device centre's preview", async () => {
    for (const role of ["panel", "preview"] as const) {
      asRole(role);
      await render(<OnceHint id="discord-self" text={text} />);
      expect([role, hint()]).toEqual([role, null]);
      cleanup();
    }
    expect(localStorage.length).toBe(0);
  });

  it("works without storage (private mode, blocked): shown, and closed for this visit", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    await render(<OnceHint id="discord-self" text={text} />);
    expect(hint()).not.toBeNull();
    await click(getByRole("button", "Hinweis schließen"));
    expect(hint()).toBeNull();
    cleanup();
    await render(<OnceHint id="discord-self" text={text} />);
    expect(hint()).toBeNull();
  });

  it("sits in the widget's card when given an element of it (never moving the card's content)", async () => {
    function Card() {
      const ref = useRef<HTMLSpanElement>(null);
      return <div className="grid-stack-item-content"><div className="widget-body"><span ref={ref}>Avatar</span><OnceHint id="discord-self" text={text} anchor={ref} /></div></div>;
    }
    await render(<Card />);
    expect(hint()?.parentElement?.className).toBe("grid-stack-item-content");
  });
});

describe("OnceHint styles", () => {
  const css = cssRules(readFileSync(join(__dirname, "onceHint.css"), "utf8"));
  const decl = (selector: string, prop: string) => css.find((r) => r.selector === selector && r.context.length === 0)?.declarations.find((d) => d.prop === prop)?.value;
  it("lies over the card without taking its taps, with a finger-sized close button", () => {
    expect(decl(".once-hint", "position")).toBe("absolute");
    expect(decl(".once-hint", "pointer-events")).toBe("none");
    expect(decl(".once-hint-close", "pointer-events")).toBe("auto");
    expect(decl(".once-hint-close", "min-width")).toBe("44px");
    expect(decl(".once-hint-close", "min-height")).toBe("44px");
    expect(decl(".once-hint", "font-size")).toContain("var(--font-scale)");
  });
  it("moves only without „reduce motion“ and uses nothing Chromium-only", () => {
    for (const r of css.filter((r) => r.declarations.some((d) => d.prop.startsWith("animation")))) {
      expect(r.context).toContain("@media (prefers-reduced-motion: no-preference)");
      expect(r.selector).toContain(".app:not(.reduce-motion)");
    }
    expect(css.flatMap((r) => r.declarations.map((d) => d.prop)).filter((p) => p.startsWith("-webkit-"))).toEqual([]);
  });
});
