// The area for phones and tablets has one name, "Handy & Tablet" / "Phone & tablet", and so have its parts; the guide
// (docs/phone-and-tablet.md) uses the same ones. The names from before 0.35 must not come back in anything EmberDeck
// shows: the interface, the host, the setup, the installer, the Android app and the notes of the version in the works.
import { describe, expect, it } from "vitest";
import { androidPairs, catalogPairs, csharpTexts, earlyFiles, installerPairs, interfaceTexts, newestNotes, read, type ShownText, type TextPair } from "./test/shownTexts";

/** [the old name in either language, what it is called now] */
const oldNames: [RegExp, string][] = [
  [/Geräte (?:&|und) Layouts|Gerätezentrale|Geräte-?editor/i, "Handy & Tablet"],
  [/\bdevices (?:&|and) layouts\b|\bdevice cent(?:re|er)\b|\bdevice editor\b/i, "Phone & tablet"],
  [/\bPhone & Tablet\b|\bPhones & tablets\b/, "Phone & tablet"],
  [/Handy & Tablet [→›] [^→›]+ [→›] Rechte|Phone & tablet [→›] [^→›]+ [→›] Rights/, "… → Gerät → Einstellungen → Rechte / … → device → Settings → Rights"],
  [/\bLayout bearbeiten\b|\bEdit layout\b/i, "Gestalten / Design"],
  [/\bLayout verwenden\b|\bUse layout\b/i, "Welche Seiten zeigt dieses Gerät? / Which pages does this device show?"],
  [/\bTestgrößen?\b|\bTest sizes?\b/i, "Bildschirmgröße der Vorschau / Screen size of the preview"],
  [/^Drehen$/, "Hochformat, Querformat / Portrait, Landscape"],
  [/^Angepasst$|\bAutomatisch \(wie PC\)|\bAutomatic \(like the PC\)/, "Eigene Anordnung, Wie am PC / Own arrangement, Same as the PC"],
  [/^Bevorzugte Ausrichtung$|^Preferred orientation$/, "Hier am PC zuerst zeigen / Show first on this PC"],
  [/\bPair (?:new )?device\b/i, "Pair a device"],
];
const oldName = (text: string) => oldNames.find(([old]) => old.test(text));

const both = ({ where, german, english }: TextPair): ShownText[] => [{ where, text: german }, { where, text: english }];
function shownTexts(): ShownText[] {
  const english = new Map<string, string[]>();
  const catalogs = catalogPairs();
  for (const pair of catalogs) english.set(pair.german, [...english.get(pair.german) ?? [], pair.english]);
  return [
    // The English of an interface text counts where the text is shown, not where the catalog keeps it.
    ...interfaceTexts().flatMap(({ where, text }) => [text, ...english.get(text) ?? []].map((shown) => ({ where, text: shown }))),
    ...catalogs.filter(({ where }) => where.includes("/en-host.ts")).flatMap(both),
    ...["src/EmberDeck", "src/EmberDeck.Setup", "src/EmberDeck.CpuSensor", "src/Shared"].flatMap(csharpTexts),
    ...androidPairs().flatMap(both), ...installerPairs().flatMap(both), ...newestNotes().flatMap(both),
    ...earlyFiles.flatMap((file) => [...read(file).matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => ({ where: file, text: m[1] }))),
  ];
}

describe("the area for phones and tablets", () => {
  const texts = shownTexts(); // reads every source: on a busy PC longer than one test may take
  it("is called by its names everywhere, never by an old one", () => {
    expect(texts.length).toBeGreaterThan(8000);
    const found = texts.flatMap(({ where, text }) => {
      const old = oldName(text);
      return old ? [`${where}: ${text.slice(0, 160)}   (now: ${old[1]})`] : [];
    });
    expect([...new Set(found)]).toEqual([]);
  });

  it("recognises the old names in both languages and lets the new ones pass", () => {
    for (const text of ["Geräte & Layouts öffnen", "Rechte änderst du jederzeit in der Gerätezentrale.", "Open devices & layouts", "the device center", "Layout bearbeiten: {name}",
      "Testgrößen", "Drehen", "Angepasst", "Automatisch (wie PC)", "Handy & Tablet → {device} → Rechte", "Phone & tablet › device › Rights", "Settings → Phone & tablet → Pair device"])
      expect(oldName(text), text).toBeDefined();
    for (const text of ["Handy & Tablet", "Phone & tablet", "Am PC unter Handy & Tablet → {device} → Einstellungen → Rechte freigeben.", "Phone & tablet → {device} → Settings → Rights",
      "Pair a device", "Handy-Layout anpassen", "Customise layout", "Beim Drehen", "Dreh am Ring, um die Minuten zu stellen.", "Höchstens 8 Geräte-Layouts sind möglich."])
      expect(oldName(text), text).toBeUndefined();
  });
});
