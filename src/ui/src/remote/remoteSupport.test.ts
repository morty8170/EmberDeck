// What a phone or tablet shows for each widget kind: the widget itself ("live"), a calm "Auf dem PC verfügbar" surface
// (pc-only) or "Für dieses Gerät nicht freigegeben" when the widget's data area is off for the device.
import { describe, expect, it } from "vitest";
import { widgetCatalog } from "../profile";
import type { Widget, WidgetKind } from "../types";
import { remoteKinds, remoteSupport, supportOf, widgetAvailability } from "./remoteSupport";
import { defaultScopes, parseScopes, scopeNames } from "./scopes";

const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 2, config });

describe("remote support of widget kinds", () => {
  it("every widget kind is classified", () => {
    const kinds = Object.keys(widgetCatalog).sort();
    expect(Object.keys(remoteSupport).sort()).toEqual(kinds);
    for (const [kind, entry] of remoteKinds()) {
      if (entry.support === "live") {
        expect([kind, entry.scopes.every((scope) => scopeNames.includes(scope))]).toEqual([kind, true]);
        expect([kind, Array.isArray(entry.commands) && Array.isArray(entry.config)]).toEqual([kind, true]);
      } else expect([kind, entry.why.length > 10]).toEqual([kind, true]);
    }
  });

  it("follows the phase 1 split of the plan", () => {
    const live: WidgetKind[] = ["clock", "sensors", "network", "storage", "batteries", "media", "mixer", "volume", "audiodevices", "weather",
      "homecontrols", "game", "agents", "news", "markets", "github"];
    const pcOnly: WidgetKind[] = ["shortcuts", "windows", "custom", "oled", "power", "notifications"];
    expect(live.filter((kind) => remoteSupport[kind].support !== "live")).toEqual([]);
    expect(pcOnly.filter((kind) => remoteSupport[kind].support !== "pc-only")).toEqual([]);
    // The sleep timer is live, the kitchen timer runs and rings on the PC.
    expect(supportOf(widget("timer", { timerMode: "sleep" })).support).toBe("live");
    expect(supportOf(widget("timer")).support).toBe("pc-only");
  });

  it("decides per widget and data area", () => {
    expect(widgetAvailability(widget("shortcuts"), defaultScopes)).toBe("pc-only");
    expect(widgetAvailability(widget("custom", {}), null)).toBe("pc-only");
    expect(widgetAvailability(widget("weather"), defaultScopes)).toBe("live");
    expect(widgetAvailability(widget("weather"), ["system", "media"])).toBe("not-shared");
    expect(widgetAvailability(widget("notes"), defaultScopes)).toBe("not-shared");
    expect(widgetAvailability(widget("notes"), [...defaultScopes, "notes"])).toBe("live");
    expect(widgetAvailability(widget("clock"), [])).toBe("live");
    // The calendar needs Home Assistant and Calendar.
    expect(widgetAvailability(widget("calendar"), [...defaultScopes])).toBe("not-shared");
    expect(widgetAvailability(widget("calendar"), ["calendar"])).toBe("not-shared");
    expect(widgetAvailability(widget("calendar"), ["homeAssistant", "calendar"])).toBe("live");
    // Not known (yet): the widget shows what arrives, never invented data.
    expect(widgetAvailability(widget("weather"), null)).toBe("live");
  });

  it("starts shortcut and game tiles only over a secure link with the tier Launch", () => {
    // Without Launch (Wi-Fi, or the tier not granted): shortcuts stay on the PC, games are only looked at.
    expect(widgetAvailability(widget("shortcuts"), defaultScopes, false)).toBe("pc-only");
    expect(supportOf(widget("game"))).toMatchObject({ commands: ["games.library", "games.cover"] });
    // With it: shortcut tiles start by id, game tiles start games; the data area still counts.
    expect(widgetAvailability(widget("shortcuts"), defaultScopes, true)).toBe("live");
    expect(supportOf(widget("shortcuts"), true)).toMatchObject({ commands: ["shortcut.start"] });
    expect(supportOf(widget("game"), true)).toMatchObject({ commands: ["games.library", "games.cover", "games.launch"] });
    expect(widgetAvailability(widget("game"), ["system"], true)).toBe("not-shared");
    // Nothing else changes with Launch.
    expect(widgetAvailability(widget("custom", {}), defaultScopes, true)).toBe("pc-only");
    expect(widgetAvailability(widget("power"), defaultScopes, true)).toBe("pc-only");
    // The checks see the Launch entries only when asked (the views' "no PC-only action" check stays strict).
    expect(remoteKinds().map(([name]) => name)).not.toContain("shortcuts:launch");
    expect(remoteKinds(true).map(([name]) => name)).toEqual(expect.arrayContaining(["shortcuts:launch", "game:launch"]));
  });
});

describe("data areas", () => {
  it("reads the areas however the host writes them", () => {
    expect(parseScopes(1 | 2 | 1024)).toEqual(["system", "media", "discordVoice"]);
    expect(parseScopes("System, Media, HomeAssistant")).toEqual(["system", "media", "homeAssistant"]);
    expect(parseScopes(["weather", "Agents", "unknown"])).toEqual(["weather", "agents"]);
    expect(parseScopes("None")).toEqual([]);
    expect(parseScopes("Default")).toEqual(defaultScopes);
    expect(parseScopes(63)).toEqual(defaultScopes);
    expect(parseScopes(undefined)).toBeNull();
    expect(parseScopes({})).toBeNull();
    expect(parseScopes(-1)).toBeNull();
  });
});
