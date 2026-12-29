// What the page says about photos and files on their way to the PC. The whole sentences are those of contract-upload section 9
// and the same as in the Android app's "An den PC"; a row has only room for a word or two.
import { msg, t } from "../../i18n";
import "../../locales/en-send";
import { num } from "../../numberFormat";
import type { Why } from "./sendFile";
import type { Row, Sending } from "./sendQueue";

/** Names are the person's: put in after the translation, so nothing in them is taken for a placeholder or a word of ours. */
const withNames = (text: string, names: Record<string, string>) => t(text).replace(/\{(\w+)\}/g, (all, key: string) => names[key] ?? all);

const units = [["B", 1], ["KB", 1e3], ["MB", 1e6], ["GB", 1e9]] as const;
/** The unit of a size, thousand by thousand as phones count it. */
const unitOf = (bytes: number) => units[bytes >= 999.5e6 ? 3 : bytes >= 999.5e3 ? 2 : bytes >= 1e3 ? 1 : 0];
const digits = (bytes: number, [name]: (typeof units)[number]) => (name === "GB" || (name === "MB" && bytes < 100e6) ? 1 : 0);
export const sizeText = (bytes: number) => { const unit = unitOf(bytes); return `${num(bytes / unit[1], digits(bytes, unit))} ${unit[0]}`; };
export const amountText = (sent: number, total: number) => {
  const unit = unitOf(total);
  return withNames(msg("{sent} von {total}"), { sent: num(sent / unit[1], digits(total, unit)), total: sizeText(total) });
};

/** A long name in a sentence: shortened in the middle, its ending stays. */
export function shortName(name: string): string {
  const letters = [...name];
  return letters.length <= 34 ? name : `${letters.slice(0, 23).join("").trimEnd()}…${letters.slice(-10).join("")}`;
}

function whyText(why: Why, name: string | null, count: number): string {
  switch (why) {
    case "refused": return t("Dieses Gerät darf keine Dateien senden. Am PC unter „Handy & Tablet“ einschalten.");
    case "space": return t("Am PC ist nicht genug Platz frei.");
    // "Ordner für Empfangenes" is open there by then and says why (dialogs/RemoteSettings.tsx).
    case "folder": return t("Am PC unter Einstellungen → Handy & Tablet einen anderen Ordner wählen.");
  }
  if (name === null) return t("{n} Dateien wurden nicht gesendet.", { n: count });
  const names = { name: shortName(name) };
  return why === "size" ? withNames(msg("„{name}“ ist größer als 4 GB."), names) : why === "read" ? withNames(msg("„{name}“ lässt sich auf dem Handy nicht lesen."), names)
    : withNames(msg("„{name}“ wurde nicht gesendet."), names);
}

/** Where they are: one with its name on the PC, several with their number. */
export const savedText = (count: number, name: string, folder: string | null) =>
  folder === null ? t("Alles ist am PC angekommen.") : count === 1 ? withNames(msg("„{name}“ ist am PC im Ordner „{folder}“."), { name: shortName(name), folder })
    : withNames(msg("{n} Dateien sind am PC im Ordner „{folder}“."), { n: String(count), folder });
export const keepOpenText = () => t("Lass EmberDeck offen und den Bildschirm an, bis alles da ist.");
export const linkLostText = () => t("Verbindung unterbrochen. Geht von selbst weiter.");

export interface Told { tone: "busy" | "paused" | "good" | "bad" | "none"; title: string; text: string }
/** The whole list in a title and one sentence. */
export function told({ rows, busy, reloaded }: Sending): Told {
  if (reloaded) {
    const { total, saved } = reloaded;
    return { tone: "bad", title: saved ? t("Nicht alles gesendet") : t("Nicht gesendet"),
      text: saved ? t("{saved} von {total} sind angekommen. Wähle die übrigen noch einmal aus.", { saved, total }) : total === 1 ? t("Die Datei ist nicht angekommen. Wähle sie noch einmal aus.")
        : t("Die {total} Dateien sind nicht angekommen. Wähle sie noch einmal aus.", { total }) };
  }
  const wanted = rows.filter((row) => row.state !== "cancelled"), saved = wanted.filter((row) => row.state === "saved"), lost = wanted.filter((row) => row.state === "failed");
  if (busy) {
    const phase = rows.find((row) => row.state === "active")?.phase ?? "sending", paused = phase === "link" || phase === "road" || phase === "waiting";
    return { tone: paused ? "paused" : "busy", title: wanted.length === 1 ? t("Wird gesendet") : t("{done} von {n} gesendet", { done: saved.length, n: wanted.length }),
      text: phase === "link" ? linkLostText() : phase === "road" ? t("Geht zu Hause im WLAN von selbst weiter.") : phase === "waiting" ? t("Der PC ist gerade beschäftigt. Geht gleich weiter.") : keepOpenText() };
  }
  if (lost.length) {
    const why = lost.every((row) => row.why === lost[0].why) ? lost[0].why! : "failed";
    return { tone: "bad", title: saved.length ? t("Nicht alles gesendet") : t("Nicht gesendet"), text: whyText(why, lost.length === 1 ? lost[0].name : null, lost.length) };
  }
  if (saved.length) return { tone: "good", title: t("Angekommen"), text: savedText(saved.length, saved[0].savedAs ?? saved[0].name, saved.some((row) => row.before) ? null : saved[0].folder) };
  return { tone: "none", title: t("Abgebrochen"), text: "" };
}

export function rowWord(row: Row): string {
  switch (row.state) {
    case "queued": return t("Wartet");
    case "saved": return row.before ? t("Schon am PC") : sizeText(row.size);
    case "cancelled": return t("Abgebrochen");
    case "failed": return row.why === "size" ? t("Größer als 4 GB") : row.why === "read" ? t("Nicht lesbar") : t("Nicht gesendet");
    case "active": break;
  }
  switch (row.phase) {
    case "link": return t("Unterbrochen");
    case "road": return t("Geht zu Hause weiter");
    case "waiting": return t("Wartet");
    case "saving": return t("Wird gespeichert");
    case "sending": return amountText(row.sent, row.size);
  }
}

/** How much of what is still wanted has arrived, 0 to 1. */
export function share({ rows, busy }: Sending): number {
  let sent = 0, size = 0;
  for (const row of rows) if (row.state !== "cancelled" && row.state !== "failed") { sent += row.sent; size += row.size; }
  return size ? sent / size : busy ? 0 : 1;
}
