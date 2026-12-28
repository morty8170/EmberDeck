// The ready-made own widgets on the shelf ("Fertige Widgets"), put together from what the shelf offers on this PC: a part
// whose sensor or service is missing is left out, and a widget with fewer than two parts is not offered.
import "../../locales/en-editors";
import type { Block, CustomWidget } from "../../custom";
import { newId } from "../../ids";
import { msg, t } from "../../i18n";
import { withLook } from "./customDoc";
import { thingsOf, type Shop } from "./things";

export interface Draft { id: string; name: string; words: string; custom: CustomWidget }
type Change = (block: Block) => Block;
const ring: Change = (block) => withLook(block, "ring");
const label = (text: string): Change => (block) => ({ ...block, label: text || undefined });
const large: Change = (block) => ({ ...block, size: "l" });

const drafts: { id: string; name: string; words: string; layout?: CustomWidget["layout"]; columns?: number; parts: (string | [string, Change])[] }[] = [
  { id: "pc", name: msg("Mein PC"), words: "hardware cpu gpu ram auslastung computer load", parts: ["cpu", "gpu", "ram", ["cpuHeat", label(msg("Wärme"))], "network:down"] },
  { id: "heat", name: msg("Wird er zu heiß?"), words: "temperatur hitze warm lüfter heat hot fan temperature", parts: [["cpuHeat", (b) => ring(label(msg("Prozessor"))(b))], ["gpuHeat", (b) => ring(label(msg("Grafik"))(b))], "fan"] },
  { id: "net", name: msg("Internet"), words: "netzwerk wlan download upload ping network wifi", parts: ["network:down", "network:up", ["network:ping", (b) => withLook(b, "graph")]] },
  { id: "game", name: msg("Beim Spielen"), words: "gaming fps zocken game", parts: ["game:fps", "gpu", ["gpuHeat", (b) => ring(label(msg("Wärme"))(b))], "switch:mic", "switch:dnd"] },
  { id: "music", name: msg("Musik"), words: "lied song player music", layout: "grid", columns: 3, parts: [["media:title", (b) => large(label("")(b))], ["media:artist", label("")], ["deck:mediaPrevious", label(msg("Zurück"))], ["deck:mediaToggle", label(msg("Play / Pause"))], ["deck:mediaNext", label(msg("Weiter"))]] },
  { id: "today", name: msg("Heute"), words: "uhr datum zeit tag clock date time today", parts: [["time:time", (b) => large(label("")(b))], ["time:weekday", label("")], ["time:date", label("")], "deck:unread"] },
  { id: "drives", name: msg("Laufwerke und Akkus"), words: "festplatte speicherplatz batterie drive disk battery space", parts: ["system:storageUsed", "system:storageFree", "system:battery"] },
  { id: "talk", name: msg("Im Gespräch"), words: "discord sprachkanal voice call", parts: ["discord:channel", "discord:speaking", "discord:members", "discord:mute"] },
];

export function readyMade(shop: Shop): Draft[] {
  const things = thingsOf(shop), fan = shop.snapshot.sensors.find((s) => s.kind === "Fan" && s.value), byId = new Map(things.map((thing) => [thing.id, thing]));
  if (fan) { const found = byId.get(`sensor:${fan.id}`); if (found) byId.set("fan", { ...found, make: () => ({ ...found.make(), type: "graph", label: t("Lüfter") }) }); }
  return drafts.flatMap(({ id, name, words, layout = "row", columns, parts }) => {
    const blocks = parts.flatMap((part) => {
      const [which, change] = typeof part === "string" ? [part, (b: Block) => b] : part, made = byId.get(which)?.make();
      if (!made) return [];
      const block = change({ id: newId(), ...made });
      return [{ ...block, ...(block.label ? { label: t(block.label) } : {}) }];
    });
    // The clock and the notes are there on every PC: the reading a widget is about has to be, too.
    return blocks.length > 1 ? [{ id, name: t(name), words, custom: { layout, ...(columns ? { columns } : {}), blocks } }] : [];
  });
}
