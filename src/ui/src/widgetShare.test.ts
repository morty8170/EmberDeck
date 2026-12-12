// Sharing built widgets: web links leave without query, fragment and sign-in data; an imported file is checked and
// described before anything is loaded, and refused (not taken over in part) when it is invalid or dangerous.
import { describe, expect, it } from "vitest";
import type { CustomWidget } from "./custom";
import { checkWidgetImport, linksToShorten, shareableTemplate, shareableUrl } from "./widgetShare";

const widget = (url: string): CustomWidget => ({ layout: "row", blocks: [
  { id: "b1", type: "button", label: "Status", action: { kind: "url", url }, longAction: { kind: "url", url: "https://example.com/help" } },
  { id: "b2", type: "value", label: "CPU", source: { kind: "sensor", id: "windows/cpu/load" } },
] });
const here = { shortcuts: [{ id: "s-local" }], audioProfiles: [{ id: "a-local" }] };

describe("exporting a built widget", () => {
  it("keeps scheme, host and path of a web link and leaves out query, fragment and sign-in data", () => {
    expect(shareableUrl("https://user:secret@example.com:8443/status/page?token=abc&room=1#top")).toEqual({ url: "https://example.com:8443/status/page", shortened: true });
    expect(shareableUrl("http://example.com/a?b")).toEqual({ url: "http://example.com/a", shortened: true });
    expect(shareableUrl("https://example.com/path")).toEqual({ url: "https://example.com/path", shortened: false });
    expect(shareableUrl("https://")).toBeNull();
    expect(shareableUrl("ftp://example.com/")).toBeNull();
  });

  it("writes the shortened links into the file and counts them, without changing the widget being edited", () => {
    const custom = widget("https://example.com/dash?key=123#x");
    const file = shareableTemplate("Status", custom);
    expect(file).toMatchObject({ shortened: 1, data: { name: "Status" } });
    expect("data" in file && file.data.custom.blocks[0].action).toEqual({ kind: "url", url: "https://example.com/dash" });
    expect("data" in file && file.data.custom.blocks[0].longAction).toEqual({ kind: "url", url: "https://example.com/help" });
    expect(custom.blocks[0].action).toEqual({ kind: "url", url: "https://example.com/dash?key=123#x" });
    expect(linksToShorten(custom)).toBe(1);
    expect(linksToShorten(widget("https://example.com/"))).toBe(0);
  });

  it("does not export an address it cannot read", () => {
    expect(shareableTemplate("Status", widget("https://"))).toEqual({ error: "Eine Webadresse im Widget ist ungültig. Bitte im Baukasten korrigieren." });
  });
});

describe("importing a widget file", () => {
  it("describes the blocks, the data sources and every action before anything is loaded", () => {
    const file = { name: "Wohnzimmer", custom: { layout: "grid", columns: 2, blocks: [
      { id: "b1", type: "toggle", label: "Licht", source: { kind: "ha", entity: "light.living_room" }, action: { kind: "ha", entity: "light.living_room" } },
      { id: "b2", type: "button", label: "Aus", action: { kind: "power", action: "shutdown" }, longAction: { kind: "shortcut", id: "s-foreign" } },
      { id: "b3", type: "value", source: { kind: "formula", expr: "a / 2", vars: { a: { kind: "network", field: "ping" } } }, action: { kind: "audio", profile: "a-local" } },
      { id: "b4", type: "text", text: "{wert}", source: { kind: "media", field: "title" }, action: { kind: "deck", action: "micMute" } },
    ] } };
    const checked = checkWidgetImport(file, here);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(checked.widget.name).toBe("Wohnzimmer");
    expect(checked.widget.sources).toEqual([
      { kind: "ha", detail: "light.living_room" },
      { kind: "formula", detail: "a / 2" },
      { kind: "network", detail: "ping" },
      { kind: "media", detail: "title" },
    ]);
    expect(checked.widget.actions.map(({ kind, detail, long, missing }) => ({ kind, detail, long, missing }))).toEqual([
      { kind: "ha", detail: "light.living_room", long: false, missing: undefined },
      { kind: "power", detail: "shutdown", long: false, missing: undefined },
      { kind: "shortcut", detail: "s-foreign", long: true, missing: true },
      { kind: "audio", detail: "a-local", long: false, missing: undefined },
      { kind: "deck", detail: "micMute", long: false, missing: undefined },
    ]);
    // The preview owns a copy: the file stays as it was.
    expect(checked.widget.custom).not.toBe(file.custom);
  });

  it("refuses invalid files with the known reason", () => {
    expect(checkWidgetImport(null, here)).toEqual({ ok: false, reason: "Diese Datei ist keine gültige EmberDeck-Widget-Vorlage." });
    expect(checkWidgetImport({ name: "", custom: widget("https://example.com/") }, here).ok).toBe(false);
    expect(checkWidgetImport({ name: "x", custom: { layout: "row", blocks: [] } }, here).ok).toBe(false);
    expect(checkWidgetImport({ name: "x", custom: widget("javascript:alert(1)") }, here).ok).toBe(false);
  });

  it("refuses dangerous content instead of loading it", () => {
    // A right-to-left override or a zero-width space can make a label or an entity look like another one.
    const disguised = widget("https://example.com/");
    disguised.blocks[0].label = `Licht${String.fromCharCode(0x202e)}aus`;
    expect(checkWidgetImport({ name: "x", custom: disguised }, here)).toEqual({ ok: false, reason: "Die Vorlage enthält unsichtbare Steuerzeichen, die Texte oder Ziele verschleiern können. Sie wird nicht geladen." });
    expect(checkWidgetImport({ name: `Wohn${String.fromCharCode(0x200b)}zimmer`, custom: widget("https://example.com/") }, here).ok).toBe(false);
    // Hangul and braille fillers look like nothing; a line break hides the rest of a label.
    for (const code of [0x3164, 0x2800, 0x0a]) expect(checkWidgetImport({ name: `Lampe${String.fromCharCode(code)}`, custom: widget("https://example.com/") }, here).ok).toBe(false);
    // "https://bank.example.com@example.org/" opens example.org.
    expect(checkWidgetImport({ name: "x", custom: widget("https://bank.example.com@example.org/") }, here)).toEqual({ ok: false, reason: "Eine Webadresse der Vorlage enthält einen Namen oder ein Passwort vor dem Host. Sie wird nicht geladen." });
    expect(checkWidgetImport({ name: "x", custom: widget("https://") }, here)).toEqual({ ok: false, reason: "Eine Webadresse der Vorlage ist ungültig. Sie wird nicht geladen." });
    const entity = { name: "x", custom: { layout: "row", blocks: [{ id: "b1", type: "button", action: { kind: "ha", entity: "light.desk; rm" } }] } };
    expect(checkWidgetImport(entity, here)).toEqual({ ok: false, reason: "Eine Home-Assistant-Entität der Vorlage ist ungültig. Sie wird nicht geladen." });
    const source = { name: "x", custom: { layout: "row", blocks: [{ id: "b1", type: "value", source: { kind: "ha", entity: "Light Desk" } }] } };
    expect(checkWidgetImport(source, here).ok).toBe(false);
  });

  it("accepts its own export, also with a Home Assistant action that has no entity yet", () => {
    const own = { layout: "row", blocks: [{ id: "b1", type: "button", label: "Lampe", action: { kind: "ha", entity: "" } }] } as CustomWidget;
    const file = shareableTemplate("Lampe", own);
    expect("data" in file && checkWidgetImport(file.data, here).ok).toBe(true);
  });
});
