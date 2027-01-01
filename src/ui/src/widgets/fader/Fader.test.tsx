// The one fader for every volume: a pull is relative and never jumps, a tap mutes, sideways belongs to the page, the wheel and the
// keys step, and the number stands in a bubble only while something is set. Where the bubble stands: bubblePlace.test.ts.
import { act } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
import { setLanguage } from "../../i18n";
import { blur, cleanup, click, fingerTap, focus, getByRole, key, queryByRole, render } from "../../test/dom";
import { fakeDeck } from "../../test/fakeDeck";
import { cssRules } from "../../test/cssRules";
import { asRole } from "../../test/roles";
import { Fader, WaitingFader, type FaderProps } from "./Fader";

const onVolume = vi.fn<(percent: number) => void>(), onMute = vi.fn<(muted: boolean) => void>();
const show = (props: Partial<FaderProps> = {}) => render(<div className="app"><Fader name="Musik" value={50} onVolume={onVolume} onMute={onMute} {...props} /></div>);
const surface = () => document.querySelector<HTMLElement>(".fader")!, slider = () => getByRole("slider"), level = () => Number(slider().getAttribute("aria-valuenow"));
/** Where the level is drawn, in percent of the fader. */
const drawn = () => Number(surface().style.getPropertyValue("--fader-level"));
const bubble = () => document.querySelector<HTMLElement>(".fader-bubble"), number = () => bubble()?.querySelector("b")?.textContent;
/** The fader's box: 87 × 138 px like a column of the usual mixer card, its corner at 100, 200. */
const box = (width = 87, height = 138) => { surface().getBoundingClientRect = () => ({ left: 100, top: 200, right: 100 + width, bottom: 200 + height, width, height, x: 100, y: 200, toJSON: () => ({}) }); };
const at = (type: string, x: number, y: number, more: object = {}) => act(async () => { (document.querySelector(".level-tap") ?? surface()).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 4, isPrimary: true, pointerType: "touch", button: 0, ...more })); });
const pull = async (from: [number, number], ...to: [number, number][]) => { await at("pointerdown", ...from); for (const point of to) await at("pointermove", ...point); };
const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const wheel = async (deltaY: number, more: object = {}) => { const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY, clientX: 140, clientY: 300 }); for (const [name, value] of Object.entries(more)) Object.defineProperty(event, name, { value }); await act(async () => { slider().dispatchEvent(event); }); return event; };

beforeEach(() => { asRole("panel"); fakeDeck.reset(); onVolume.mockReset(); onMute.mockReset(); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); setLanguage("de"); });

describe("pulling", () => {
  it("never jumps to the finger, wherever it comes down, and does not begin with a step", async () => {
    await show(); box();
    // At the very top, where 100 % would be.
    await pull([140, 205]);
    expect([level(), onVolume.mock.calls.length]).toEqual([50, 0]);
    // The 10 px that make it a pull count for nothing: 11 px are one pixel's worth.
    await at("pointermove", 140, 194);
    expect(level()).toBe(51);
    // From there on 1:1: half of its height is half of the range.
    await at("pointermove", 140, 195 + 69);
    expect(level()).toBe(0);
  });

  it("goes with the finger one to one on a high fader, and calmly on a low one: 12 px are 10 %", async () => {
    await show(); box(87, 400);
    await pull([140, 400], [140, 380], [140, 350]);
    expect(level()).toBe(50 + 10);
    cleanup();
    await show(); box(87, 50);
    await pull([140, 240], [140, 218]);
    expect(level()).toBe(60);
    // The finger may leave it.
    await at("pointermove", 140, 90);
    expect(level()).toBe(100);
  });

  it("is drawn where the finger is, between two percents as well; what is said and sent are whole ones, also where it stays", async () => {
    await show(); box(87, 400);
    await pull([140, 400], [140, 380], [140, 378]);
    // 12 px of 400 are 3 %, one more is a quarter.
    expect([drawn(), level()]).toEqual([53, 53]);
    await at("pointermove", 140, 377);
    expect([drawn(), level(), number()]).toEqual([53.3, 53, "53\u202f%"]);
    await at("pointermove", 140, 900);
    expect([drawn(), level()]).toEqual([0, 0]);
    await at("pointermove", 140, 377);
    await at("pointerup", 140, 377);
    expect([drawn(), level()]).toEqual([53, 53]);
    expect(onVolume).toHaveBeenLastCalledWith(53);
  });

  it("sends at most seven times a second, the last one always, and shows it until the PC says so", async () => {
    await show(); box();
    await pull([140, 300], [140, 276]);
    await pass(0);
    for (const y of [270, 262, 255]) await at("pointermove", 140, y);
    expect(onVolume).toHaveBeenCalledTimes(1);
    await pass(140);
    expect(onVolume.mock.calls).toEqual([[60], [75]]);
    await at("pointermove", 140, 235);
    await at("pointerup", 140, 235);
    expect(onVolume.mock.calls).toEqual([[60], [75], [90]]);
    expect(level()).toBe(90);
    await pass(1500);
    expect(level()).toBe(50);
  });

  it("belongs to what the finger came down on", async () => {
    await show({ target: "speakers" }); box();
    await pull([140, 300], [140, 276]);
    await show({ target: "phones", value: 20 });
    await at("pointermove", 140, 235);
    await at("pointerup", 140, 235);
    await pass(500);
    expect(onVolume).not.toHaveBeenCalled();
    expect(level()).toBe(20);
  });

  /** A second finger or the palm on the same surface: never the first pointer. */
  const palm = (type: string, x = 150, y = 320) => at(type, x, y, { pointerId: 9, isPrimary: false });

  it("never carries a level over to another output, whoever else touches it meanwhile", async () => {
    // Speakers at 80 % are pulled, headphones at 10 % take over, and a second finger or the palm comes down.
    await show({ target: "speakers", value: 80 }); box();
    await pull([140, 300], [140, 285]);
    await pass(0);
    expect(onVolume.mock.calls).toEqual([[84]]);
    await at("pointermove", 140, 280);
    await show({ target: "phones", value: 10 });
    await palm("pointerdown"); await palm("pointermove", 150, 290);
    await at("pointermove", 140, 276);
    await palm("pointerup", 150, 290);
    await at("pointerup", 140, 276);
    await pass(500);
    expect([onVolume.mock.calls, level()]).toEqual([[[84]], 10]);
    // The next pull is theirs, from where they are.
    await pull([140, 300], [140, 276]);
    await at("pointerup", 140, 276);
    expect(onVolume).toHaveBeenLastCalledWith(20);
  });

  it("belongs to what the finger came down on, also when that changes before it moves", async () => {
    await show({ target: "speakers", value: 80 }); box();
    await at("pointerdown", 140, 300);
    await show({ target: "phones", value: 10 });
    // The move and the end arrive together, before anything is drawn.
    await act(async () => { for (const [type, y] of [["pointermove", 276], ["pointerup", 276]] as const) document.querySelector(".level-tap")!.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: 140, clientY: y, pointerId: 4, isPrimary: true, pointerType: "touch" })); });
    await pass(500);
    expect([onVolume.mock.calls, level()]).toEqual([[], 10]);
  });

  it("is not taken over by a mouse or a second finger, nor is the number", async () => {
    await show(); box();
    await pull([140, 300], [140, 276]);
    const place = () => bubble()!.style.translate, before = place();
    await at("pointerdown", 180, 210, { pointerId: 1, pointerType: "mouse" }); await at("pointermove", 180, 330, { pointerId: 1, pointerType: "mouse" });
    await palm("pointerdown", 110, 330); await palm("pointermove", 110, 205);
    expect([level(), place()]).toEqual([60, before]);
    await at("pointerup", 180, 330, { pointerId: 1, pointerType: "mouse" });
    await at("pointermove", 140, 262);
    expect(level()).toBe(70);
    await at("pointerup", 140, 262);
    expect(onVolume).toHaveBeenLastCalledWith(70);
  });

  it("lying runs sideways, and a person's goes to 200 % with a mark at 100 %", async () => {
    await show({ axis: "x", max: 200, value: 100 }); box(300, 56);
    expect(slider().getAttribute("aria-orientation")).toBe("horizontal");
    expect([slider().getAttribute("aria-valuemax"), slider().getAttribute("aria-valuetext"), drawn(), surface().style.getPropertyValue("--mark")]).toEqual(["200", "100\u202f%", 50, "50"]);
    await pull([120, 220], [130 + 75, 222]);
    expect(level()).toBe(150);
    await at("pointermove", 900, 222);
    expect(level()).toBe(200);
  });
});

describe("a tap", () => {
  it("mutes, with a finger that trembles as well as with a key; the word, the crossed symbol and the name say so at once", async () => {
    await show({ sign: <i className="own" /> }); box();
    await at("pointerdown", 140, 300); await at("pointermove", 146, 307);
    await fingerTap(getByRole("button", "Musik stummschalten"));
    expect(onMute.mock.calls).toEqual([[true]]);
    expect(onVolume).not.toHaveBeenCalled();
    expect(getByRole("button", "Musik: Stummschaltung aufheben").getAttribute("aria-pressed")).toBe("true");
    expect(surface().querySelector(".fader-mute")?.textContent).toBe("Stumm");
    expect([surface().querySelector(".own"), surface().querySelector(".fader-sign svg.lucide-volume-x")].map(Boolean)).toEqual([false, true]);
    await click(getByRole("button", "Musik: Stummschaltung aufheben"));
    expect(onMute).toHaveBeenLastCalledWith(false);
  });

  it("is none after a pull, and none when the finger moves across it first: that is the page's", async () => {
    await show(); box();
    await pull([140, 300], [140, 270]);
    await at("pointerup", 140, 270);
    await act(async () => { document.querySelector(".level-tap")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    onVolume.mockReset();
    await pull([140, 300], [160, 303], [200, 250]);
    await at("pointerup", 200, 250);
    await act(async () => { document.querySelector(".level-tap")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    expect([onMute.mock.calls, onVolume.mock.calls]).toEqual([[], []]);
    expect(surface().style.touchAction).toBe("pan-x");
    // The page's swipe leaves only the slider itself alone (shell/useSwipes.ts), and a finger never comes down on that.
    expect(document.querySelector(".level-tap")!.closest("[role=slider], [data-direct-sideways]")).toBeNull();
  });

  it("mutes what the finger came down on or nothing, whoever else touches it meanwhile", async () => {
    await show({ target: "speakers" }); box();
    await at("pointerdown", 140, 300);
    await show({ target: "phones" });
    await at("pointerdown", 150, 320, { pointerId: 9, isPrimary: false });
    await at("pointerup", 140, 300);
    await act(async () => { document.querySelector(".level-tap")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    expect(onMute).not.toHaveBeenCalled();
    await fingerTap(getByRole("button", "Musik stummschalten"));
    expect(onMute.mock.calls).toEqual([[true]]);
  });

  it("keeps a face while it is muted, and has no button where there is nothing to mute", async () => {
    await show({ face: <i className="picture" />, muted: true });
    expect(surface().querySelector(".picture")).not.toBeNull();
    expect(surface().querySelector(".fader-mute")?.textContent).toBe("Stumm");
    cleanup();
    await show({ onMute: undefined });
    expect(queryByRole("button")).toBeNull();
  });
});

describe("the bubble with the number", () => {
  it("is there only while it is pulled and a moment after, with the name; screen readers have the slider's value", async () => {
    await show(); box();
    expect([bubble(), surface().textContent]).toEqual([null, "Musik"]);
    await at("pointerdown", 140, 300);
    expect(bubble()).toBeNull();
    await at("pointermove", 140, 276);
    expect([number(), bubble()!.querySelector("span")!.textContent, bubble()!.getAttribute("aria-hidden"), bubble()!.dataset.side]).toEqual(["60\u202f%", "Musik", "true", "above"]);
    expect(slider().getAttribute("aria-valuetext")).toBe("60\u202f%");
    await at("pointerup", 140, 276);
    await pass(400);
    expect(bubble()?.dataset.leaving).toBeUndefined();
    await pass(100);
    expect(bubble()?.dataset.leaving).toBe("true");
    await pass(200);
    expect(bubble()).toBeNull();
  });

  it("follows the finger, and says that what is set stays muted", async () => {
    await show({ muted: true }); box();
    await pull([140, 300], [140, 276]);
    const place = () => bubble()!.style.translate;
    const first = place();
    await at("pointermove", 180, 240);
    expect(place()).not.toBe(first);
    expect(bubble()!.querySelector("span")!.textContent).toBe("Musik · Stumm");
  });

  it("shows for the wheel at the mouse, 2 % a notch, also when it turns faster than the page draws", async () => {
    await show(); box();
    expect((await wheel(-100)).defaultPrevented).toBe(true);
    await act(async () => { for (let i = 0; i < 3; i++) slider().dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 })); });
    expect([level(), number()]).toEqual([58, "58\u202f%"]);
    await pass(140);
    expect(onVolume).toHaveBeenLastCalledWith(58);
    await pass(1300);
    expect(bubble()).toBeNull();
    // Zooming the page is not setting a volume.
    expect((await wheel(-100, { ctrlKey: true })).defaultPrevented).toBe(false);
  });

  it("stays while the keyboard stands on it, and follows arrows, page keys, Home and End", async () => {
    document.documentElement.setAttribute("data-ring", "");
    await show(); box();
    await focus(slider());
    expect(number()).toBe("50\u202f%");
    await key(slider(), "ArrowUp"); expect(level()).toBe(51);
    await key(slider(), "PageDown"); expect(level()).toBe(41);
    await key(slider(), "End"); expect(level()).toBe(100);
    await key(slider(), "Home");
    expect([level(), number()]).toEqual([0, "0\u202f%"]);
    expect(onVolume.mock.calls.flat()).toEqual([51, 41, 100, 0]);
    await pass(5000);
    expect(bubble()).not.toBeNull();
    await blur(slider());
    await pass(200);
    expect(bubble()).toBeNull();
    // After a tap the focus is no reason for it.
    document.documentElement.removeAttribute("data-ring");
    await focus(slider());
    expect(bubble()).toBeNull();
  });
});

describe("who may only look", () => {
  it("is told why at every way to set it, and nothing is sent; the wheel stays the page's", async () => {
    await show({ refusal: "Nur ansehen: am PC freigeben." }); box();
    expect(surface().dataset.readonly).toBe("true");
    await pull([140, 300], [140, 250]);
    expect([level(), drawn(), slider().getAttribute("aria-readonly"), bubble()]).toEqual([50, 50, "true", null]);
    // While the finger is still down, and only once.
    await at("pointermove", 140, 230);
    expect(fakeDeck.actions.toast.mock.calls).toEqual([["Nur ansehen: am PC freigeben."]]);
    await at("pointerup", 140, 230);
    await key(slider(), "ArrowUp");
    await click(getByRole("button", "Musik stummschalten"));
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(3);
    expect((await wheel(-100)).defaultPrevented).toBe(false);
    await pass(500);
    expect([onVolume.mock.calls, onMute.mock.calls, level()]).toEqual([[], [], 50]);
  });

  it("the device centre's preview shows a change and sends nothing", async () => {
    asRole("preview");
    await show({ refusal: null });
    await key(slider(), "ArrowUp");
    expect(level()).toBe(51);
    await pass(500);
    expect(onVolume).not.toHaveBeenCalled();
  });

  it("before anybody knows the level there is its frame alone", async () => {
    await render(<div className="app"><WaitingFader name="Ausgabe" /></div>);
    expect([surface().getAttribute("aria-hidden"), queryByRole("slider"), queryByRole("button"), surface().textContent]).toEqual(["true", null, null, "Ausgabe"]);
  });
});

describe("a name", () => {
  it("stands in whole words, each with its own ellipsis; the letters follow its length in one line and its widest word in more", async () => {
    const fit = () => Number(document.querySelector<HTMLElement>(".fader-name")!.style.getPropertyValue("--fit"));
    await show({ name: "Music production suite" });
    expect([...document.querySelectorAll(".fader-word")].map((word) => word.textContent)).toEqual(["Music", "production", "suite"]);
    const whole = fit();
    cleanup();
    await show({ name: "Music production suite", lines: 2 });
    expect(fit()).toBeLessThan(whole);
    expect(surface().style.getPropertyValue("--lines")).toBe("2");
    cleanup();
    // A hyphen of its own and a soft one count only where there is a second line to break to.
    const words = () => [...document.querySelectorAll(".fader-word")].map((word) => word.textContent), whole2 = () => document.querySelector(".fader-name")!.textContent;
    await show({ name: "Demo-Player Pro", lines: 2 });
    expect([words(), whole2()]).toEqual([["Demo-", "Player", "Pro"], "Demo-Player Pro"]);
    cleanup();
    await show({ name: "Demo-Player Pro" });
    expect([words(), whole2()]).toEqual([["Demo-Player", "Pro"], "Demo-Player Pro"]);
    cleanup();
    // A name of one word, as Windows has it, breaks where its title says so.
    for (const [lines, pieces] of [[2, ["Rocket", "League"]], [1, ["RocketLeague"]]] as const) {
      await show({ name: "RocketLeague", title: "Rocket\u200bLeague", lines });
      expect([words(), whole2()]).toEqual([pieces, "RocketLeague"]);
      cleanup();
    }
    await show({ name: "Systemklänge", title: "System\u00adklänge", lines: 2 });
    expect(document.querySelector(".fader-word")!.classList.contains("soft")).toBe(true);
    cleanup();
    await show({ name: "Systemklänge", title: "System\u00adklänge" });
    expect(document.querySelector(".fader-word")!.classList.contains("soft")).toBe(false);
  });

  it("is said in English as well", async () => {
    setLanguage("en");
    await show({ name: "Music" });
    expect(getByRole("slider", "Music volume")).toBeTruthy();
    await click(getByRole("button", "Mute Music"));
    expect(surface().querySelector(".fader-mute")?.textContent).toBe("Muted");
  });
});

describe("the stylesheet", () => {
  const css = readFileSync(join(__dirname, "fader.css"), "utf8");
  it("ends a name that has no room with “…”, and rather leaves out the word for muted than a part of the name", () => {
    expect(css).toMatch(/\.app \.fader-name \{[^}]*-webkit-line-clamp: var\(--lines, 1\);/);
    expect(css).toMatch(/& > \.fader-mute \{[^}]*max-width: clamp\(0px, \([^;]*var\(--name, 8\)[^;]*\* 999, 8em\);/);
  });
  it("fades the bubble with “Bewegung reduzieren”, although that stops every other transition, and does not let it grow", () => {
    expect(css).toMatch(/\.app\.reduce-motion \.fader-bubble \{ transition: opacity [^;]+ !important; @starting-style \{ scale: 1; \} \}/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s+\.app \.fader-bubble \{ transition: opacity [^;]+ !important;/);
  });
  // (That they stay together in the browser: e2e/fader.spec.ts.)
  it("lets one number glide, on the fader itself, and no part of the level by itself", () => {
    const gliding = cssRules(css).filter((rule) => rule.declarations.some(({ prop, value }) => prop === "transition" && value !== "none") && !rule.selector.includes(".fader-bubble"));
    expect(gliding.map((rule) => `${rule.selector} ${rule.declarations.find(({ prop }) => prop === "transition")!.value}`)).toEqual([".app .fader --fader-level .12s ease-out"]);
    expect(css).toMatch(/@property --fader-level \{ syntax: "<number>"; inherits: true; initial-value: 0; \}/);
  });
});
