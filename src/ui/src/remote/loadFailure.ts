// The phone page's interface did not load (remoteMain.tsx's dynamic import failed: the PC was updated while the page was
// open and the old file is gone, or the link dropped during the load). The page reloads once to get the current files –
// never in a loop (reloadGuard.ts: at most two reloads a minute) – and otherwise shows a plain notice with "Neu laden".
// No module of the interface is loaded at this point (not even its texts), so the notice brings its few words in both of
// the page's languages itself and is built from plain elements (no stylesheet of the interface either).
import { mayReload } from "./reloadGuard";

export interface LoadFailureEnv {
  root: HTMLElement | null;
  storage: Pick<Storage, "getItem" | "setItem"> | undefined;
  reload: () => void;
  /** The page's language ("de…" shows German). */
  language: string;
  now: number;
}

/** Reloads when allowed, else shows the notice in `root`. Returns what it did. */
export function handleLoadFailure(env: LoadFailureEnv): "reloaded" | "notice" {
  if (mayReload(env.storage, env.now)) { env.reload(); return "reloaded"; }
  const german = env.language.toLowerCase().startsWith("de");
  if (env.root) {
    const box = document.createElement("main");
    box.setAttribute("role", "alert");
    box.style.cssText = "min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;"
      + "background:#101114;color:#f1f1f3;font:16px system-ui,sans-serif;text-align:center";
    const text = document.createElement("p");
    text.textContent = german ? "EmberDeck ließ sich nicht laden. Bitte die Seite neu laden." : "EmberDeck could not be loaded. Please reload the page.";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = german ? "Neu laden" : "Reload";
    button.style.cssText = "padding:12px 20px;border-radius:12px;border:0;background:#ff7a59;color:#160f0c;font:inherit";
    button.addEventListener("click", () => env.reload());
    box.append(text, button);
    env.root.replaceChildren(box);
  }
  return "notice";
}
