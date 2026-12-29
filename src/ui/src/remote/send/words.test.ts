// What the page says about files on their way (words.ts): the sentences of contract-upload section 9, the same as in the app's
// "An den PC", and the few words of a row.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../../i18n";
import type { Row, Sending } from "./sendQueue";
import { amountText, rowWord, share, shortName, sizeText, told } from "./words";

afterEach(() => setLanguage("de"));
let id = 0;
const row = (patch: Partial<Row> = {}): Row => ({ id: ++id, name: "IMG_0001.jpg", size: 3_200_000, type: "image/jpeg", state: "queued", sent: 0, phase: "sending", ending: false, why: null, savedAs: null, folder: null, before: false, ...patch });
const saved = (patch: Partial<Row> = {}) => row({ state: "saved", sent: 3_200_000, savedAs: "IMG_0001.jpg", folder: "EmberDeck", ...patch });
const failed = (why: Row["why"], patch: Partial<Row> = {}) => row({ state: "failed", why, ...patch });
const list = (...rows: Row[]): Sending => ({ rows, busy: rows.some((r) => r.state === "queued" || r.state === "active"), stoppable: true, reloaded: null });

describe("while files are on their way", () => {
  it("counts them, and says what a phone needs", () => {
    expect(told(list(row({ state: "active" })))).toEqual({ tone: "busy", title: "Wird gesendet", text: "Lass EmberDeck offen und den Bildschirm an, bis alles da ist." });
    expect(told(list(saved(), row({ state: "active" }), row())).title).toBe("1 von 3 gesendet");
    // One the person took out does not count.
    expect(told(list(saved(), row({ state: "cancelled" }), row({ state: "active" }))).title).toBe("1 von 2 gesendet");
  });
  it("says in words why nothing moves", () => {
    const text = (phase: Row["phase"]) => told(list(row({ state: "active", phase }), row())).text;
    expect(text("link")).toBe("Verbindung unterbrochen. Geht von selbst weiter.");
    expect(text("road")).toBe("Geht zu Hause im WLAN von selbst weiter.");
    expect(text("waiting")).toBe("Der PC ist gerade beschäftigt. Geht gleich weiter.");
    expect(told(list(row({ state: "active", phase: "road" }))).tone).toBe("paused");
  });
});

describe("when it is over", () => {
  it("says where the files are, with the name they have there", () => {
    expect(told(list(saved({ savedAs: "IMG_0001 (2).jpg" })))).toEqual({ tone: "good", title: "Angekommen", text: "„IMG_0001 (2).jpg“ ist am PC im Ordner „EmberDeck“." });
    expect(told(list(saved(), saved(), row({ state: "cancelled" }))).text).toBe("2 Dateien sind am PC im Ordner „EmberDeck“.");
    expect(told(list(saved({ folder: null }))).text).toBe("Alles ist am PC angekommen.");
  });
  it.each([
    ["refused", "Dieses Gerät darf keine Dateien senden. Am PC unter „Handy & Tablet“ einschalten."],
    ["space", "Am PC ist nicht genug Platz frei."],
    ["folder", "Am PC unter Einstellungen → Handy & Tablet einen anderen Ordner wählen."],
    ["size", "„IMG_0001.jpg“ ist größer als 4 GB."],
    ["read", "„IMG_0001.jpg“ lässt sich auf dem Handy nicht lesen."],
    ["failed", "„IMG_0001.jpg“ wurde nicht gesendet."],
  ] as const)("says why one did not arrive: %s", (why, text) => {
    expect(told(list(failed(why)))).toEqual({ tone: "bad", title: "Nicht gesendet", text });
    expect(told(list(saved(), failed(why)))).toEqual({ tone: "bad", title: "Nicht alles gesendet", text });
  });
  it("names the common reason once, and different ones only by their number", () => {
    expect(told(list(saved(), failed("space"), failed("space"))).text).toBe("Am PC ist nicht genug Platz frei.");
    expect(told(list(failed("read"), failed("failed"))).text).toBe("2 Dateien wurden nicht gesendet.");
    expect(told(list(failed("read"), failed("read"))).text).toBe("2 Dateien wurden nicht gesendet.");
  });
  it("after the page was loaded anew says how many are there and what to do", () => {
    const anew = (total: number, saved: number) => told({ ...list(), reloaded: { total, saved } });
    expect(anew(60, 12)).toEqual({ tone: "bad", title: "Nicht alles gesendet", text: "12 von 60 sind angekommen. Wähle die übrigen noch einmal aus." });
    expect(anew(60, 0)).toEqual({ tone: "bad", title: "Nicht gesendet", text: "Die 60 Dateien sind nicht angekommen. Wähle sie noch einmal aus." });
    expect(anew(1, 0)).toEqual({ tone: "bad", title: "Nicht gesendet", text: "Die Datei ist nicht angekommen. Wähle sie noch einmal aus." });
    setLanguage("en");
    expect(anew(60, 12).text).toBe("12 of 60 have arrived. Choose the rest again.");
  });
  it("does not name a folder for what was there before: nobody has said it anew", () => {
    const before = saved({ savedAs: null, folder: null, before: true });
    expect(rowWord(before)).toBe("Schon am PC");
    expect(told(list(saved(), before)).text).toBe("Alles ist am PC angekommen.");
    expect(told(list(before)).text).toBe("Alles ist am PC angekommen.");
  });
  it("says nothing more when the person took everything out", () => {
    expect(told(list(row({ state: "cancelled" })))).toEqual({ tone: "none", title: "Abgebrochen", text: "" });
  });
  it("in English", () => {
    setLanguage("en");
    expect(told(list(saved())).text).toBe("“IMG_0001.jpg” is on the PC in the folder “EmberDeck”.");
    expect(told(list(saved(), saved())).text).toBe("2 files are on the PC in the folder “EmberDeck”.");
    expect(told(list(failed("refused"))).text).toBe("This device may not send files. Turn it on at the PC under “Phone & tablet”.");
  });
  it("leaves a file's name exactly as it is", () => {
    expect(told(list(saved({ savedAs: "100% Wi-Fi {folder}.png" }))).text).toBe("„100% Wi-Fi {folder}.png“ ist am PC im Ordner „EmberDeck“.");
  });
});

describe("a row", () => {
  it("has a word for each state", () => {
    const active = (phase: Row["phase"]) => rowWord(row({ state: "active", sent: 1_250_000, phase }));
    expect(rowWord(row())).toBe("Wartet");
    expect(active("sending")).toBe("1,3 von 3,2 MB");
    expect([active("link"), active("road"), active("waiting"), active("saving")]).toEqual(["Unterbrochen", "Geht zu Hause weiter", "Wartet", "Wird gespeichert"]);
    expect(rowWord(saved())).toBe("3,2 MB");
    expect([rowWord(failed("size")), rowWord(failed("read")), rowWord(failed("space")), rowWord(row({ state: "cancelled" }))]).toEqual(["Größer als 4 GB", "Nicht lesbar", "Nicht gesendet", "Abgebrochen"]);
  });
  it("writes sizes as the phone does, both numbers in one unit", () => {
    expect([0, 999, 1_000, 45_600, 999_999, 3_240_000, 128_000_000, 4_294_967_296].map(sizeText)).toEqual(["0 B", "999 B", "1 KB", "46 KB", "1,0 MB", "3,2 MB", "128 MB", "4,3 GB"]);
    expect(amountText(12_400_000, 2_100_000_000)).toBe("0,0 von 2,1 GB");
    expect(amountText(300, 48_000)).toBe("0 von 48 KB");
  });
  it("shortens a name in the middle, so its ending stays", () => {
    expect(shortName("IMG_0001.jpg")).toBe("IMG_0001.jpg");
    const long = shortName("Urlaub an der See mit allen zusammen im Sommer 2026 (12).jpeg");
    expect(long).toBe("Urlaub an der See mit a… (12).jpeg");
    expect([...long].length).toBeLessThanOrEqual(34);
    // Never through a character.
    expect(shortName("🎉".repeat(60) + ".jpg")).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });
});

it("how much is done counts bytes of what is still wanted", () => {
  expect(share(list(saved({ size: 100, sent: 100 }), row({ size: 300, sent: 100, state: "active" }), row({ size: 900, state: "cancelled" })))).toBe(0.5);
  expect(share(list(row({ size: 0, state: "active" })))).toBe(0);
  expect(share(list(saved({ size: 0, sent: 0 })))).toBe(1);
});
