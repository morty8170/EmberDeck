// Texts and decisions for "Sicherheit & Kompatibilität" (host SecurityCheck). Kept apart from the panel so the rules
// are tested: a part counts as blocked only with proof, Smart App Control alone is never a problem, and hints about the
// missing signature disappear by themselves once this copy is signed.
import { t } from "./i18n";
import type { SecurityComponent, SecurityPart, SecurityReport } from "./types";
import { dayAndTime } from "./calendarTime";

/** Same window event as openSettingsEvent in IntegrationGuide.tsx (not imported: that module imports the context). */
export const securitySettingsEvent = "emberdeck:open-settings";
/** Opens Einstellungen → Sicherheit & Kompatibilität from anywhere (toast, notification, Hilfe & Info). */
export const openSecuritySettings = () => window.dispatchEvent(new CustomEvent(securitySettingsEvent, { detail: "security" }));

export const securityParts: Record<SecurityPart, () => [name: string, scope: string]> = {
  restart: () => [t("EmberDeck starten"), t("Neustart, Autostart und Start nach Updates")],
  cpuSensor: () => [t("CPU-Sensordienst"), t("CPU-Temperatur und FPS in Spielen")],
  uninstaller: () => [t("Deinstallation"), t("Entfernen über die Windows-Einstellungen")],
  update: () => [t("Update-Installer"), t("Neue Versionen installieren")],
  modules: () => [t("EmberDeck-Bausteine"), t("Bibliotheken, die EmberDeck lädt")],
  programs: () => [t("Programme aus Kacheln"), t("Shortcuts, Spiele und Musik-Apps")],
};

/** Parts worth a row: everything except a service that is not installed. */
export const visibleParts = (report: SecurityReport) => report.components.filter((c) => c.state !== "absent");

export const blockedParts = (report?: SecurityReport) => report?.components.filter((c) => c.state === "blocked") ?? [];

/** The texts the host sends when Windows refused a start (see AppControl.cs); the interface adds "Details" to them. */
export const appControlMessages = [
  "Windows hat den Programmstart blockiert (Smart App Control oder eine andere Windows-Richtlinie). Unbekannte oder nicht signierte Programme startet Windows dann nicht.",
  "Update nicht installiert: Windows hat den Installer blockiert (Smart App Control oder eine andere Windows-Richtlinie). Nichts wurde verändert.",
];
export const isAppControlMessage = (text: string) => appControlMessages.includes(text);

/** Overall line at the top: "blocked" (proven), "attention" (may happen), "ok". */
export function summaryText(report?: SecurityReport): [title: string, detail: string] {
  if (!report) return [t("Wird geprüft …"), t("EmberDeck sieht nach, ob Windows einzelne Teile blockiert.")];
  const blocked = blockedParts(report).length;
  if (report.summary === "blocked")
    return [blocked === 1 ? t("Windows blockiert einen EmberDeck-Teil") : t("Windows blockiert {n} EmberDeck-Teile", { n: blocked }),
      t("Alles andere funktioniert normal. Unten steht, was betroffen ist und was du tun kannst.")];
  if (report.summary === "attention") {
    if (report.components.some((c) => c.state === "suspected"))
      return [t("Ein Teil ist vielleicht blockiert"), t("Es gibt Hinweise, aber keinen sicheren Nachweis. Unten steht, was EmberDeck gesehen hat.")];
    return [t("Alles läuft, Windows prüft EmberDeck genauer"),
      t("Die Intelligente App-Steuerung ist eingeschaltet und diese Version ist noch nicht signiert. Gerade ist nichts blockiert; falls sich das ändert, zeigt EmberDeck es hier.")];
  }
  return [t("Keine Probleme mit dem Windows-Schutz"), t("EmberDeck prüft das beim Start, nach einer Blockade und wenn du hier „Erneut prüfen“ tippst.")];
}

const when = (iso: string | null) => (iso ? dayAndTime(Date.parse(iso)) : "");

/** Who blocks it, in plain words. */
export function causeText(cause: SecurityComponent["cause"]) {
  if (cause === "appLocker") return t("AppLocker oder eine Softwarerichtlinie");
  if (cause === "appControl") return t("eine Windows-Richtlinie (App Control, oft von einer Organisation)");
  return t("die Intelligente App-Steuerung");
}

/** What a blocked part means for the person. */
const effects: Record<SecurityPart, () => string> = {
  restart: () => t("Das laufende EmberDeck arbeitet weiter. Nach dem Schließen startet es vielleicht nicht wieder, also bis zu einer Lösung geöffnet lassen."),
  cpuSensor: () => t("CPU-Temperatur und FPS fehlen; alles andere funktioniert."),
  uninstaller: () => t("Entfernen über die Windows-Einstellungen kann scheitern, solange das so ist."),
  update: () => t("Updates lassen sich gerade nicht installieren; die laufende Version bleibt."),
  modules: () => t("Einzelne Funktionen können fehlen; der Rest funktioniert."),
  programs: () => t("Das betrifft dieses Programm, nicht EmberDeck selbst."),
};

/** One line per part: the state, the evidence (confirmed or only suspected) and what it means. */
export function componentText(c: SecurityComponent): string {
  const earlier = c.lastBlocked ? " " + t("Zuletzt blockiert: {when}.", { when: when(c.lastBlocked) }) : "";
  if (c.state === "blocked") {
    const subject = c.id === "programs" && c.detail ? t("„{file}“ wurde nicht gestartet.", { file: c.detail }) + " " : "";
    return subject + t("Bestätigt: {cause} blockiert es.", { cause: causeText(c.cause) }) + " " + effects[c.id]();
  }
  if (c.state === "suspected") {
    if (c.evidence === "missing") return t("Vermutet: Die Datei fehlt, vielleicht hat ein Virenschutz sie entfernt. Setup erneut ausführen repariert die Installation.");
    return t("Vermutet: Windows hat es am {when} blockiert. Ob das noch gilt, zeigt der nächste Start.", { when: when(c.lastBlocked) });
  }
  if (c.state === "untested") return t("Konnte nicht geprüft werden.");
  return t("Windows lässt es starten (eben geprüft).") + earlier;
}

export function smartAppControlText(report: SecurityReport) {
  switch (report.smartAppControl.state) {
    case "on": return t("Eingeschaltet: Windows blockiert unbekannte Programme ohne vertrauenswürdige Signatur.");
    case "evaluation": return t("Auswertungsmodus: blockiert noch nichts. Windows entscheidet später selbst, ob sie sich einschaltet.");
    case "off": return t("Ausgeschaltet.");
    case "unavailable": return t("Gibt es auf dieser Windows-Version nicht.");
    default: return t("Zustand nicht lesbar, etwa weil ein anderer Virenschutz aktiv ist. EmberDeck nimmt deshalb nichts an.");
  }
}

export function smartScreenText(report: SecurityReport) {
  if (report.smartScreen === "on") return t("Eingeschaltet: warnt einmal vor dem ersten Start heruntergeladener Programme; „Trotzdem ausführen“ ist möglich.");
  if (report.smartScreen === "off") return t("Ausgeschaltet.");
  return t("Zustand nicht lesbar (Windows-Standard: eingeschaltet).");
}

export function signatureText(report: SecurityReport) {
  const s = report.signature;
  if (s.state === "trusted") return t("Signiert von {publisher}. Windows vertraut dieser Version.", { publisher: s.publisher ?? "?" });
  if (s.state === "untrusted") return t("Eine Signatur ist vorhanden, aber Windows vertraut ihr nicht.");
  if (s.state === "notSigned") return t("Noch nicht signiert. EmberDeck hat noch kein öffentlich vertrauenswürdiges Code-Signing-Zertifikat. An einer dauerhaften Lösung wird gearbeitet; ein Termin steht noch nicht fest.");
  return t("Nicht prüfbar.");
}

/** How Smart App Control can be turned on again on this Windows. */
export function reenableText(report: SecurityReport) {
  if (report.smartAppControl.reenable === "direct") return t("Auf dieser Windows-Version lässt sie sich später in der Windows-Sicherheit wieder einschalten.");
  if (report.smartAppControl.reenable === "reset") return t("Auf dieser Windows-Version lässt sie sich danach nur durch Zurücksetzen oder Neuinstallieren von Windows wieder einschalten. Ein Windows-Update kann das ändern.");
  return t("Ob sie sich danach wieder einschalten lässt, zeigt die Windows-Sicherheit auf derselben Seite.");
}

/** The guide and options are shown where they help: something blocked or suspected, or Smart App Control checks an
 * unsigned EmberDeck. A signed copy with nothing blocked needs neither. */
export const showGuide = (report?: SecurityReport) =>
  !!report && (report.summary !== "ok" || (report.signature.state !== "trusted" && (report.smartAppControl.state === "on" || report.smartAppControl.state === "evaluation")));

/** Short hint for the settings tile/tab and the check in Hilfe & Info. */
export function securityHint(report?: SecurityReport) {
  const blocked = blockedParts(report).length;
  if (blocked) return blocked === 1 ? t("1 Teil blockiert") : t("{n} Teile blockiert", { n: blocked });
  if (report?.summary === "attention") return t("Hinweis ansehen");
  return t("Windows-Schutz, blockierte Teile, Signatur");
}
