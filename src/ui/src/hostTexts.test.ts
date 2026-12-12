import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "./i18n";
import { en } from "./locales/en";
import { enHost } from "./locales/en-host";
import { displaySlotName } from "./slotNames";

// Texts the profile store and the profile list send to the interface: error messages (also those not thrown, like
// the reason the recovery dialog shows) and the names the host gives profiles by itself. Each needs an English text.
const services = join(__dirname, "..", "..", "EmberDeck", "Services");
const files = ["Storage.cs", "ProfileSlots.cs"].map((name) => readFileSync(join(services, name), "utf8"));
const messages = [...new Set(files.flatMap((code) => [...code.matchAll(/"([A-ZÄÖÜ][^"{}\\/]*[a-zäöüß)]\.)"/g)].map((m) => m[1])))]
  .filter((text) => /[a-zäöüß] [a-zäöüß]/i.test(text));

afterEach(() => setLanguage("de"));

describe("host texts of profiles and backups", () => {
  it("are found in the sources", () => {
    expect(messages).toContain("Die Profildatei ist beschädigt oder nicht lesbar.");
    expect(messages).toContain("Diese Sicherung ist beschädigt.");
  });
  it("all have an English text", () => {
    expect(messages.filter((text) => !(text in enHost) && !(text in en))).toEqual([]);
  });
  it("show the default profile names in the interface language", () => {
    setLanguage("en");
    expect(displaySlotName({ id: "main", name: "Mein Profil" })).toBe("My profile");
    expect(displaySlotName({ id: "x1", name: "Aktives Profil" })).toBe("Active profile");
    expect(displaySlotName({ id: "x2", name: "Profil 3" })).toBe("Profile 3");
    // Names people typed stay as they are, also "Mein Profil" on another profile.
    expect(displaySlotName({ id: "x3", name: "Lara" })).toBe("Lara");
    expect(displaySlotName({ id: "x4", name: "Mein Profil" })).toBe("Mein Profil");
  });
});
