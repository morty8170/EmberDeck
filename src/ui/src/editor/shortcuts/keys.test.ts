// Every key a person can press here is one the host can send, by the shared rule of the two sides (actions/stepCheck.ts).
import { afterEach, describe, expect, it } from "vitest";
import { readyKeys } from "../../actions/catalogue";
import { validKeys } from "../../actions/stepCheck";
import { setLanguage } from "../../i18n";
import { inOrder, isModifier, keptByWindows, keyOf, keyRows, modifiers, sayKeys, type KeyGroup } from "./keys";

afterEach(() => setLanguage("de"));
const press = (key: string, code = "") => keyOf({ key, code });

describe("a key that is pressed", () => {
  it("is a word the host knows", () => {
    const pressed: [string, string, string][] = [["a", "KeyA", "A"], ["Z", "KeyY", "Z"], ["5", "Digit5", "5"], ["!", "Digit1", "1"], ["7", "Numpad7", "NUM7"], ["+", "NumpadAdd", "NUMPLUS"], ["Enter", "NumpadEnter", "ENTER"], ["F13", "F13", "F13"], [" ", "Space", "SPACE"], ["ArrowUp", "ArrowUp", "UP"],
      ["PageDown", "PageDown", "PGDN"], ["Control", "ControlLeft", "CTRL"], ["AltGraph", "AltRight", "ALTGR"], ["Meta", "MetaLeft", "WIN"], ["MediaPlayPause", "", "PLAYPAUSE"], ["Escape", "Escape", "ESC"], ["@", "KeyQ", "Q"], ["PrintScreen", "PrintScreen", "PRINTSCREEN"]];
    for (const [key, code, word] of pressed) { expect(press(key, code), key).toBe(word); expect(validKeys(word), word).toBe(true); }
  });
  it("is none when its place depends on the keyboard, or it cannot be sent", () => {
    for (const [key, code] of [["#", "Backslash"], ["ä", "Quote"], ["Dead", "Equal"], ["CapsLock", "CapsLock"], ["Unidentified", ""], ["constructor", ""]]) expect(press(key!, code), key).toBeNull();
  });
});
it("keys to tap on the screen are words the host knows, in both languages, each once", () => {
  for (const lang of ["de", "en"] as const) {
    setLanguage(lang);
    const all = (["letters", "digits", "function", "more"] as KeyGroup[]).flatMap((group) => keyRows(group).flat());
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((key) => !validKeys(key) || isModifier(key))).toEqual([]);
    expect(keyRows("letters").flat()).toHaveLength(26);
  }
});
it("modifiers come first, in one order, whatever was pressed first", () => {
  expect(inOrder(["M", "SHIFT", "CTRL", "SHIFT"])).toEqual(["CTRL", "SHIFT", "M"]);
  expect(validKeys(inOrder([...modifiers.slice(0, 4), "A"]).join("+"))).toBe(true);
});
it("are said as they stand on the keyboard", () => {
  expect([sayKeys("CTRL+SHIFT+M"), sayKeys("WIN+LEFT"), sayKeys("NUM7"), sayKeys("ctrl+del")]).toEqual(["Strg + Umschalt + M", "Win + ←", "Num 7", "Strg + Entf"]);
  setLanguage("en");
  expect([sayKeys("CTRL+SHIFT+M"), sayKeys("DEL")]).toEqual(["Ctrl + Shift + M", "Delete"]);
  for (const { keys } of readyKeys) expect(sayKeys(keys), keys).not.toMatch(/CTRL|SHIFT/);
});
it("knows what Windows keeps for itself", () => {
  expect([keptByWindows("CTRL+ALT+DEL"), keptByWindows("ALT+CTRL+DELETE"), keptByWindows("WIN+L"), keptByWindows("WIN+D")]).toEqual([true, true, true, false]);
});
