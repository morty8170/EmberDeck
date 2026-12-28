// The phone page's interface did not load (remoteMain.tsx's dynamic import failed: the PC was updated while the page was
// open and the old file is gone, or the link dropped during the load). The page reloads once to get the current files –
// never in a loop (reloadGuard.ts: at most two reloads a minute) – and otherwise shows a plain notice with "Neu laden".
// No module of the interface is loaded at this point (not even its texts), so the notice brings its few words in both of
// the page's languages itself and is built from plain elements (no stylesheet of the interface either). The same plain
// notice says when the file takes unusually long (E-LOAD-TIMEOUT); public/assets/boot.js draws it alike before the entry.
import { BOOT_CODES, markBoot, TOO_OLD_EVENT, type BootCode } from "./bootCodes";
import { noteBootFailure, openDiagnosis } from "./bootLog";
import { mayReload } from "./reloadGuard";

export interface LoadFailureEnv {
  root: HTMLElement | null;
  storage: Pick<Storage, "getItem" | "setItem"> | undefined;
  reload: () => void;
  /** Asks the PC for the start page anew before a reload (road.ts refreshStart); false: it did not answer. */
  renew?: () => Promise<boolean>;
  /** The page's language ("de…" shows German). */
  language: string;
  now: number;
  /** The page came over the USB cable (the phone's 127.0.0.1, pairing.ts cablePage): asks about the cable, not the Wi-Fi. */
  cable?: boolean;
  /** What the import failed with (only its kind counts, it is never shown). */
  error?: unknown;
}

/** The file arrived, but the engine cannot read it: too old a browser, not the network. boot.js then shows its notice
 * (E-BROWSER-OLD); false without it (a start page kept from an older version). */
const tooOldShown = (error: unknown) => (error as { name?: unknown } | null | undefined)?.name === "SyntaxError"
  && !window.dispatchEvent(new Event(TOO_OLD_EVENT, { cancelable: true }));

export interface StartNotice {
  title: string;
  detail?: string;
  code: BootCode;
  button: string;
  onButton: () => void;
  /** The next step on the PC and the way to the diagnosis view (#diag). */
  help?: { text: string; diag: string; onDiag: () => void };
}

/** The next step on the PC, in the notice's language (the same words as boot.js). Before the first pairing the phone's
 * language may differ from the PC's, so the way on the PC is named in both languages. */
export const startHelp = (german: boolean, onDiag: () => void = () => openDiagnosis()) => ({
  text: german ? "Klappt es weiter nicht? Am PC: Einstellungen → Handy & Tablet → „Es klappt nicht?“ prüft die Verbindung (am englischen PC: Settings → Phone & tablet → “Not working?”)."
    : "Still not working? On the PC: Settings → Phone & tablet → “Not working?” checks the connection (on a German PC: Einstellungen → Handy & Tablet → „Es klappt nicht?“).",
  diag: german ? "Diagnose anzeigen" : "Show diagnostics",
  onDiag,
});

/** A plain notice in `root` (role alert): title, detail, the code and one button. Readable without any stylesheet:
 * 16 px text or larger, a button of at least 48 px height. Only fixed texts, never an address or an error message. */
export function showStartNotice(root: HTMLElement, notice: StartNotice) {
  const box = document.createElement("main");
  box.setAttribute("role", "alert");
  box.style.cssText = "min-height:100dvh;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;"
    + "background:#101114;color:#f1f1f3;font:16px/1.45 system-ui,sans-serif;text-align:center";
  const title = document.createElement("p");
  title.style.cssText = "margin:0;max-width:30em;font-size:18px;font-weight:600";
  title.textContent = notice.title;
  box.append(title);
  if (notice.detail) {
    const detail = document.createElement("p");
    detail.style.cssText = "margin:0;max-width:30em;color:#c4c7ce";
    detail.textContent = notice.detail;
    box.append(detail);
  }
  const code = document.createElement("p");
  code.style.cssText = "margin:0;color:#a4a8b2;font-family:ui-monospace,Consolas,monospace";
  code.textContent = "Code: " + notice.code;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = notice.button;
  button.style.cssText = "min-height:48px;min-width:48px;padding:12px 24px;border-radius:12px;border:0;background:#ff7a59;color:#160f0c;font:inherit;font-weight:600";
  button.addEventListener("click", notice.onButton);
  box.append(code, button);
  if (notice.help) {
    const help = document.createElement("p");
    help.style.cssText = "margin:0;max-width:30em;color:#c4c7ce";
    help.textContent = notice.help.text;
    const diag = document.createElement("button");
    diag.type = "button";
    diag.textContent = notice.help.diag;
    diag.style.cssText = "min-height:44px;min-width:44px;padding:10px 16px;border:0;background:none;color:#c4c7ce;font:inherit;text-decoration:underline";
    diag.addEventListener("click", notice.help.onDiag);
    box.append(help, diag);
  }
  root.replaceChildren(box);
  // Kept on this device and sent to the PC after the next sign-in (bootLog.ts).
  noteBootFailure(notice.code, Date.now());
}

/** Reloads when allowed, else shows the notice in `root`. Returns what it did. A page the browser kept can start while the PC is
 * off: a reload would then end in the browser's own error page, so with `renew` it only follows an answer of the PC. */
export function handleLoadFailure(env: LoadFailureEnv): "reloaded" | "notice" {
  if (!mayReload(env.storage, env.now)) { showLoadFailure(env); return "notice"; }
  if (env.renew) void env.renew().then((there) => { if (there) env.reload(); else showLoadFailure(env); });
  else env.reload();
  return "reloaded";
}

function showLoadFailure(env: LoadFailureEnv) {
  const german = env.language.toLowerCase().startsWith("de");
  if (env.root && !tooOldShown(env.error)) {
    markBoot("failed", env.root.ownerDocument);
    // Over the cable as boot.js says it (the same words): the cable and the PC's USB switch instead of the Wi-Fi.
    const detail = env.cable
      ? (german ? "Hilft das nicht: Steckt das USB-Kabel noch? Ist „USB-Verbindung erlauben“ am PC an? Läuft EmberDeck am PC?"
        : "If that does not help: is the USB cable still plugged in? Is “Allow the USB connection” on at the PC? Is EmberDeck running on the PC?")
      : (german ? "Hilft das nicht: Handy und PC im selben WLAN? Läuft EmberDeck am PC?" : "If that does not help: are the phone and the PC on the same Wi-Fi? Is EmberDeck running on the PC?");
    showStartNotice(env.root, {
      title: german ? "EmberDeck ließ sich nicht laden. Bitte die Seite neu laden." : "EmberDeck could not be loaded. Please reload the page.",
      detail,
      code: BOOT_CODES.loadFailed,
      button: german ? "Neu laden" : "Reload",
      onButton: () => { if (env.renew) void env.renew().then(env.reload); else env.reload(); },
      help: startHelp(german),
    });
  }
}

/** The interface's file takes unusually long (E-LOAD-TIMEOUT): a notice with "Neu laden", while the page keeps waiting
 * (if the file arrives after all, the interface replaces the notice and the entry drops the code: bootLog.ts
 * forgetSlowStart). `cable`: the page came over the USB cable, so the notice asks about the cable, not the Wi-Fi. */
export function showLoadTimeout(root: HTMLElement, german: boolean, reload: () => void, cable = false) {
  showStartNotice(root, {
    title: german ? "EmberDeck lädt ungewöhnlich lange." : "EmberDeck is taking unusually long to load.",
    detail: cable
      ? (german ? "Die Seite wartet weiter. Oft hilft „Neu laden“. Steckt das USB-Kabel noch?" : "The page keeps waiting. “Reload” often helps. Is the USB cable still plugged in?")
      : (german ? "Die Seite wartet weiter. Ist das WLAN schwach, hilft oft „Neu laden“. Handy und PC müssen im selben Netz sein."
        : "The page keeps waiting. On a weak Wi-Fi, “Reload” often helps. The phone and the PC must be on the same network."),
    code: BOOT_CODES.loadTimeout,
    button: german ? "Neu laden" : "Reload",
    onButton: reload,
    help: startHelp(german),
  });
}
