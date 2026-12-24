// What a phone or tablet adds to a checklist or a notes card, and the Discord channels it keeps as favourites. The profile has
// one writer, the PC's interface: the host checks the device and its text, makes the ids and sends the event "device.entry"
// (RemoteCommands.Entries.cs, RemoteCommands.Discord.cs, DeviceEntries.cs).
// DeckContext writes it with the change below, saves at once, and only then the device hears that it is there.
import type { DeviceEntry } from "../commands";
import { allPages } from "../deviceLayouts";
import { limits } from "../featureConfig";
import { t } from "../i18n";
import type { Profile, WidgetConfig } from "../types";

/** The change that writes `entry` into the card with that id, on whichever page it is: new ones at the end, as on the PC. A
 * list, task or card that is gone, and a full one, stay as they are (the device then hears that nothing was saved). Applied
 * again it changes nothing: every kept undo step gets it as well. */
export function withEntry(entry: DeviceEntry): (profile: Profile) => void {
  if (entry.op === "discordFavorite") return ({ settings }) => {
    // As the star in the PC's Discord widget: at the end of the list, at most 12.
    const saved = settings.discordFavorites ?? [], there = saved.some((f) => f.id === entry.channel.id);
    if (!entry.on) { if (there) settings.discordFavorites = saved.filter((f) => f.id !== entry.channel.id); }
    else if (!there && saved.length < 12) settings.discordFavorites = [...saved, entry.channel];
  };
  const kind = entry.op === "note" ? "notes" : "checklist", now = Date.now();
  return (profile) => {
    for (const page of allPages(profile)) for (const widget of page.widgets)
      if (widget.id === entry.widget && widget.kind === kind) write(widget.config, entry, now);
  };
}

function write(config: WidgetConfig, entry: Exclude<DeviceEntry, { op: "discordFavorite" }>, now: number) {
  if (entry.op === "note") {
    const { id, title, text } = entry.note, notes = config.notes ?? [];
    if (notes.length < limits.notes && !notes.some((n) => n.id === id)) config.notes = [...notes, { id, title, text, updated: now }];
    return;
  }
  const { id, text } = entry.item;
  if (entry.op === "tick") {
    const item = config.lists?.find((l) => l.id === entry.list)?.items.find((i) => i.id === id);
    if (item) item.done = entry.done;
    return;
  }
  // A card without a list gets one with its first task; another device's first task may have made it a moment ago.
  if (entry.listTitle !== undefined && !config.lists?.length) config.lists = [{ id: entry.list, title: t(entry.listTitle), items: [] }];
  const list = config.lists?.find((l) => l.id === entry.list) ?? (entry.listTitle !== undefined ? config.lists?.[0] : undefined);
  if (list && list.items.length < limits.items && !list.items.some((i) => i.id === id)) list.items.push({ id, text, done: false });
}
