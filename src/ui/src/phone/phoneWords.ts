// Symbols and words of "Vom Handy" (PhoneCard.tsx, PhoneSheet.tsx, PhoneSettings.tsx). What a notification or a file's name says is
// never passed through t(): it was written by somebody else.
import { AlarmClock, Bell, CalendarDays, File, FileArchive, FileText, Film, Image, Mail, MessageCircle, Music, PhoneMissed, UsersRound, type LucideIcon } from "lucide-react";
import { t } from "../i18n";
import { percent } from "../numberFormat";
import "../locales/en-phone";
import type { Burst } from "./phoneFace";
import type { FileKind, FolderWord, NoticeKind, PhoneFiles, PhoneNotice, PhoneWay } from "./phoneState";

const noticeIcons: Record<NoticeKind, LucideIcon> = { message: MessageCircle, mail: Mail, missed: PhoneMissed, calendar: CalendarDays, reminder: AlarmClock, social: UsersRound, other: Bell };
export const noticeIcon = (kind: string): LucideIcon => noticeIcons[kind as NoticeKind] ?? Bell;
export const fileIcons: Record<FileKind, LucideIcon> = { photo: Image, video: Film, audio: Music, document: FileText, archive: FileArchive, file: File };

/** Who, and what: a phone that sends the name alone says no more than that something came. */
export const whoOf = ({ title, app }: PhoneNotice) => title ?? app;
export const textOf = ({ title, text, app }: PhoneNotice) => text ?? (title ? app : t("Neue Mitteilung"));

/** "jetzt", "12 Min", "3 Std": a notification stays for a day at most. */
export function shortTime(at: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  return !(minutes >= 1) ? t("jetzt") : minutes < 60 ? t("{n} Min", { n: minutes }) : t("{n} Std", { n: Math.floor(minutes / 60) });
}

/** "3 Fotos auf dem PC", and shorter for a narrow card. */
export function onThePc({ count, photos, videos, more }: Pick<PhoneFiles, "count" | "photos" | "videos" | "more">): [whole: string, short: string] {
  const n = more ? `${count}+` : `${count}`;
  if (photos === count) return count === 1 ? [t("1 Foto auf dem PC"), t("1 Foto")] : [t("{n} Fotos auf dem PC", { n }), t("{n} Fotos", { n })];
  if (videos === count) return count === 1 ? [t("1 Video auf dem PC"), t("1 Video")] : [t("{n} Videos auf dem PC", { n }), t("{n} Videos", { n })];
  return count === 1 ? [t("1 Datei auf dem PC"), t("1 Datei")] : [t("{n} Dateien auf dem PC", { n }), t("{n} Dateien", { n })];
}
/** "Kommt an … 45 %" of one file; of several how many, for their share would jump back with each new one. */
export function arriving({ files }: Burst, running: PhoneFiles["running"]): [whole: string, short: string] {
  const kinds = [...files.values()].map(({ kind }) => kind), all = (kind: FileKind) => kinds.filter((one) => one === kind).length;
  const size = running.reduce((sum, file) => sum + file.size, 0), part = size > 0 ? running.reduce((sum, file) => sum + file.received, 0) / size : 1;
  const says = kinds.length > 1 ? onThePc({ count: kinds.length, photos: all("photo"), videos: all("video"), more: false })[1] : percent(Math.floor(part * 100));
  return [t("Kommt an … {percent}", { percent: says }), says];
}
/** What keeps a part of the card away although the other one may come. */
export function awayText(part: "notices" | "files", way: PhoneWay | undefined): string | undefined {
  if (way === "app") return t("Mitteilungen gibt es nur mit der EmberDeck-App für Android.");
  if (way !== "denied") return undefined;
  return part === "notices" ? t("Mitteilungen sind noch aus. Erlaube sie beim Gerät unter „Rechte“.") : t("Fotos und Dateien sind noch aus. Erlaube sie beim Gerät unter „Rechte“.");
}
export const noticeCount = (n: number) => (n === 1 ? t("1 Mitteilung") : t("{n} Mitteilungen", { n }));

/** One plain sentence when a folder takes nothing. */
export function folderSentence(word: FolderWord): string {
  switch (word) {
    case "fine": return "";
    case "refused": case "programs": return t("Dieser Ordner geht nicht, weil von dort Programme starten können. Bitte einen eigenen Ordner für Dateien vom Handy wählen.");
    case "network": case "link": return t("Netzwerkordner und Verknüpfungen gehen hier nicht. Bitte einen Ordner auf diesem PC wählen.");
    case "noMark": return t("Dieses Laufwerk kann nicht festhalten, dass Dateien von außen kommen. Bitte einen Ordner auf einem anderen Laufwerk wählen.");
    case "missing": return t("Dieser Ordner ist gerade nicht erreichbar.");
    case "unknown": return t("EmberDeck kann gerade nicht prüfen, ob von dort Programme starten. Bitte gleich noch einmal versuchen.");
  }
}
