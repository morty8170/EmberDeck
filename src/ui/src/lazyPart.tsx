// Parts of the interface that most starts never show (the setup; settings areas such as "Handy & Tablet"; the device
// centre once it exists) load the first time they are needed instead of with the start bundle (bundleBudget.ts). Vite
// writes each one as its own file (assets/shared-<hash>.js, vite.config.ts); `script-src 'self'` covers it, nothing
// runs inline.
//
// While a part loads its place stays calm: for the first moment nothing shows ("waiting"), so the usual load from disk
// (a few milliseconds) is not seen at all; only a slow load shows the usual loading line. No Suspense on purpose: React
// holds back content that follows a Suspense fallback for at least 300 ms (FALLBACK_THROTTLE_MS), which would keep the
// first-run setup away for that long. A file that cannot be loaded (incomplete installation, removed by an antivirus)
// shows a readable message with "Erneut versuchen" instead of an empty place and is reported like any interface error
// (main.tsx). Errors inside a loaded part reach the error boundaries around it as before.
// Inside a widget's card (`inCard`) nothing shows while the part loads, and a missing file says so at once: the card never
// stays empty without a word. A phone or tablet, whose files come over the network, asks again by itself for a while.
//
// Use: `const Part = lazyPart(() => import("./area/Part").then((m) => m.Part));` and render <Part …/> where the
// component was. `Part.preload()` starts loading ahead of time, for example when the dialog that contains it opens.
// Data and functions (not a component) load the same way with `lazyModule` (below), drawings with `useModule`.
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { AlertTriangle, LoaderCircle, RotateCcw } from "lucide-react";
import { t } from "./i18n";
import { hostRole } from "./transport";

/** "waiting": the first moment of a load, nothing visible yet; "loading": a slow load; "failed": the file is missing. */
export type PartState = "waiting" | "loading" | "failed";
type Outcome<P> = { part: ComponentType<P> } | { failed: unknown };

/** How long a load stays invisible before the loading line shows (a load from disk normally takes a few ms). */
export const quietLoadMs = 300;

/** When a phone or tablet asks again by itself for a part of a card it could not load (its Wi-Fi was gone for a moment);
 * after the last one only "Erneut versuchen" does. The PC reads its own disk: asking again changes nothing there. */
export const askAgainMs = [2_000, 5_000, 15_000, 30_000, 60_000];

export interface LazyPart<P> {
  (props: P): ReactNode;
  /** Starts loading now (once); the part then usually renders at once when it is first shown. */
  preload: () => void;
}

export interface LazyPartOptions<P = object> {
  /** Surrounds the loading line and the error message, e.g. the setup's full-screen layer; default: in place. */
  frame?: (content: ReactNode, state: PartState) => ReactNode;
  /** More ways out beside "Erneut versuchen" when the file is missing (the setup: put it off or cancel the re-run, so a
   * missing file never locks the dashboard). */
  failedActions?: () => ReactNode;
  /** On a phone or tablet the part asks again by itself (askAgainMs). */
  askAgain?: boolean;
  /** What stands in the place of a missing file instead of the message, e.g. the plain clock for a clock design. */
  instead?: (props: P) => ReactNode;
}

/** For a part of a widget's card, which is empty without it. */
export const inCard = { askAgain: true, frame: (content: ReactNode, state: PartState) => (state === "failed" ? content : null) };

/** How every part and module of this page is loaded, in the order they were made (but those only used beside the PC). */
const loads = new Set<() => Promise<unknown>>();
/** Fetches every part and module there is, one after the other, also those the fetched ones bring along: a phone on the road
 * cannot fetch them later (remote/road.ts). Quiet: what does not load now is asked for as usual when it is needed. */
export async function preloadParts(): Promise<void> {
  for (const load of loads) await load().catch(() => undefined); // asked for again when it is shown
}

/** Loads in flight, for the component tests: they wait for a part like a person waits for it (test/dom.tsx). */
const inFlight = new Set<Promise<unknown>>();
export const partsLoading = (): Promise<unknown> | null => inFlight.size ? Promise.all(inFlight) : null;
// The PC window that copies cards from a phone page of its own asks that page, too (devices/studio/stillLab.ts).
if (typeof window !== "undefined") Object.assign(window, { partsLoading });

export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>, options: LazyPartOptions<P> = {}): LazyPart<P> {
  loads.add(load);
  const frame = options.frame ?? ((content: ReactNode) => content);
  // One load for every place that shows the part; a failure stays until "Erneut versuchen" asks again.
  let outcome: Outcome<P> | null = null;
  let pending: Promise<Outcome<P>> | null = null;
  // How often in a row the file was missing: only the first miss is reported.
  let misses = 0;
  const start = () => {
    if (pending) return pending;
    const loading = pending = load().then(
      (part): Outcome<P> => { misses = 0; return (outcome = { part }); },
      (failed: unknown): Outcome<P> => {
        // To the host's log through the window's error event (main.tsx), like an uncaught error.
        if (misses++ === 0 && typeof reportError === "function") reportError(failed);
        return (outcome = { failed });
      });
    inFlight.add(loading);
    void loading.then(() => inFlight.delete(loading));
    return loading;
  };
  function Part(props: P) {
    const [shown, setShown] = useState(outcome);
    const [slow, setSlow] = useState(false);
    useEffect(() => {
      if (shown) return;
      let live = true;
      const timer = window.setTimeout(() => setSlow(true), quietLoadMs);
      void start().then((result) => { if (live) setShown(result); });
      return () => { live = false; window.clearTimeout(timer); };
    }, [shown]);
    useEffect(() => {
      const pause = askAgainMs[misses - 1];
      if (!options.askAgain || !shown || !("failed" in shown) || pause === undefined || hostRole() !== "remote") return;
      let live = true;
      // The message stays until the answer is there.
      const timer = window.setTimeout(() => { outcome = pending = null; void start().then((result) => { if (live) setShown(result); }); }, pause);
      return () => { live = false; window.clearTimeout(timer); };
    }, [shown]);
    if (!shown) return slow ? frame(<PartLoading />, "loading") : frame(null, "waiting");
    if ("failed" in shown && options.instead) return options.instead(props);
    if ("failed" in shown) return frame(<PartFailed onRetry={() => { outcome = pending = null; setSlow(false); setShown(null); }} actions={options.failedActions} />, "failed");
    const Loaded = shown.part;
    return <Loaded {...props} />;
  }
  Part.preload = () => { void start(); };
  return Part;
}

export interface LazyModule<T> {
  /** The module, loading it the first time it is asked for. */
  (): Promise<T>;
  /** The module once it is loaded, else null. */
  now: () => T | null;
  /** Starts loading now (a failure is reported, not thrown), e.g. when the window that shows it opens. */
  preload: () => void;
}

/** A module most starts never need that is not a component, for example the release notes (onboarding/releaseNotes.ts):
 * loaded once, the first time it is asked for. A file that cannot be loaded is reported like a part's (main.tsx) and
 * asked for again on the next ask; the caller decides what shows meanwhile. Tests wait for it like for a part.
 * `nearPcOnly`: of no use without the PC in reach, so no device fetches it ahead for the road (preloadParts). */
export function lazyModule<T>(load: () => Promise<T>, { nearPcOnly = false }: { nearPcOnly?: boolean } = {}): LazyModule<T> {
  if (!nearPcOnly) loads.add(load);
  let loaded: T | null = null;
  let pending: Promise<T> | null = null;
  // How often in a row the file was missing: only the first miss is reported.
  let misses = 0;
  const get = () => {
    if (loaded !== null) return Promise.resolve(loaded);
    if (pending) return pending;
    const loading = pending = load().then(
      (value) => (loaded = value),
      (failed: unknown) => {
        pending = null;
        if (misses++ === 0 && typeof reportError === "function") reportError(failed);
        throw failed;
      });
    // What the tests wait for never fails (partsLoading); the caller gets the failure.
    const settled = loading.then(() => undefined, () => undefined);
    inFlight.add(settled);
    void settled.then(() => inFlight.delete(settled));
    return loading;
  };
  get.now = () => loaded;
  // Reported already (above) and asked for again when it is really needed.
  get.preload = () => { void get().catch(() => undefined); };
  return get;
}

/** A module a component draws with (the pictures of a theme, XmasArt.tsx): null until it is there; meanwhile the component
 * shows what it showed before. A phone or tablet asks again by itself (askAgainMs). `null`: nothing is asked for. */
export function useModule<T>(get: LazyModule<T> | null): T | null {
  const [, arrived] = useState(0);
  const loaded = get?.now() ?? null;
  useEffect(() => {
    if (!get || loaded) return;
    let live = true, timer = 0;
    const ask = (miss: number) => void get().then(() => { if (live) arrived((n) => n + 1); }, () => {
      if (live && askAgainMs[miss] !== undefined && hostRole() === "remote") timer = window.setTimeout(() => ask(miss + 1), askAgainMs[miss]);
    });
    ask(0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [get, loaded]);
  return loaded;
}

/** The interface's usual loading line (as in the settings areas). */
function PartLoading() {
  return <p className="muted part-loading" role="status"><LoaderCircle className="spin" size={15} aria-hidden="true" /> {t("Wird geladen …")}</p>;
}

function PartFailed({ onRetry, actions }: { onRetry: () => void; actions?: () => ReactNode }) {
  return <div className="info-box widget-error part-failed" role="alert">
    <AlertTriangle size={20} aria-hidden="true" />
    <span>{hostRole() === "remote" ? t("Das konnte nicht geladen werden. Prüfe die Verbindung zum PC.")
      : t("Dieser Teil von EmberDeck konnte nicht geladen werden. Starte EmberDeck neu; hilft das nicht, installiere es erneut.")}</span>
    <button className="secondary-button" onClick={onRetry}><RotateCcw size={16} aria-hidden="true" />{t("Erneut versuchen")}</button>
    {actions?.()}
  </div>;
}
