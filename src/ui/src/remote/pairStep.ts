// A page that is not paired yet asks the PC once for itself, and that one request does two things.
// - It says which of its screens it shows ("/?step=home": the way to the Home Screen, "/?step=code": the Home Screen app
//   waits for the code), so the pairing dialog on the PC turns to the same page (host: RemotePairSteps). A hint: two fixed
//   words, no right, nothing about the device.
// - It shows whether the PC still has this page. The browser keeps the start page (RemoteStatic.StartCache), and a page that
//   never signs in would not hear that the PC runs another version.
import { useEffect, useRef } from "react";
import { cablePage } from "./pairing";
import { appBridge } from "./appBridge";
import { mayReload } from "./reloadGuard";
import { refreshStart } from "./road";

export type PairStep = "home" | "code";
const WAIT_MS = 5_000;

/** The entry script a start page names ("remote-<hash>.js"); null for any other text. */
export const entryOf = (html: string): string | null => /\/assets\/(remote-[A-Za-z0-9_-]+\.js)"/.exec(html)?.[1] ?? null;

/** "same": the PC has this page; "other": it has another one now; "unknown": it did not say. `own`: the address of this
 * page's entry script. */
export async function askForPage(step: PairStep | null, own: string | undefined, fetchImpl: (path: string, init?: RequestInit) => Promise<Response> = (path, init) => fetch(path, init)): Promise<"same" | "other" | "unknown"> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), WAIT_MS);
  try {
    const answer = await fetchImpl(step ? `/?step=${step}` : "/", { cache: "no-store", credentials: "omit", signal: abort.signal });
    const now = answer.ok ? entryOf(await answer.text()) : null, mine = own?.split("/").at(-1);
    return !now || !mine?.startsWith("remote-") ? "unknown" : now === mine ? "same" : "other";
  } catch { return "unknown"; } finally { clearTimeout(timer); }
}

const ownEntry = () => document.querySelector<HTMLScriptElement>("script[type=module][src]")?.src;
const sessionStore = () => { try { return globalThis.sessionStorage; } catch { return undefined; } };

/** Tells the PC the screen shown, once each. `outdated`: the PC has another page; it loads after that (at most twice a minute,
 * reloadGuard.ts), so what must outlive the reload is kept there. */
export function usePairStep(step: PairStep | null, shown: boolean, outdated: () => void) {
  const latest = useRef(outdated);
  latest.current = outdated;
  useEffect(() => {
    if (!shown || appBridge() || cablePage(location)) return;
    let live = true;
    void askForPage(step, ownEntry()).then((page) => {
      if (!live || page !== "other" || !mayReload(sessionStore(), Date.now())) return;
      latest.current();
      void refreshStart().finally(() => location.reload());
    });
    return () => { live = false; };
  }, [step, shown]);
}
