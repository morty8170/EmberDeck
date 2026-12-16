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
//
// Use: `const Part = lazyPart(() => import("./area/Part").then((m) => m.Part));` and render <Part …/> where the
// component was. `Part.preload()` starts loading ahead of time, for example when the dialog that contains it opens.
// Data and functions (not a component) load the same way with `lazyModule` (below).
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { AlertTriangle, LoaderCircle, RotateCcw } from "lucide-react";
import { t } from "./i18n";

/** "waiting": the first moment of a load, nothing visible yet; "loading": a slow load; "failed": the file is missing. */
export type PartState = "waiting" | "loading" | "failed";
type Outcome<P> = { part: ComponentType<P> } | { failed: unknown };

/** How long a load stays invisible before the loading line shows (a load from disk normally takes a few ms). */
export const quietLoadMs = 300;

export interface LazyPart<P> {
  (props: P): ReactNode;
  /** Starts loading now (once); the part then usually renders at once when it is first shown. */
  preload: () => void;
}

export interface LazyPartOptions {
  /** Surrounds the loading line and the error message, e.g. the setup's full-screen layer; default: in place. */
  frame?: (content: ReactNode, state: PartState) => ReactNode;
  /** More ways out beside "Erneut versuchen" when the file is missing (the setup: put it off or cancel the re-run, so a
   * missing file never locks the dashboard). */
  failedActions?: () => ReactNode;
}

/** Loads in flight, for the component tests: they wait for a part like a person waits for it (test/dom.tsx). */
const inFlight = new Set<Promise<unknown>>();
export const partsLoading = (): Promise<unknown> | null => inFlight.size ? Promise.all(inFlight) : null;

export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>, options: LazyPartOptions = {}): LazyPart<P> {
  const frame = options.frame ?? ((content: ReactNode) => content);
  // One load for every place that shows the part; a failure stays until "Erneut versuchen" asks again.
  let outcome: Outcome<P> | null = null;
  let pending: Promise<Outcome<P>> | null = null;
  const start = () => {
    if (pending) return pending;
    const loading = pending = load().then(
      (part): Outcome<P> => (outcome = { part }),
      (failed: unknown): Outcome<P> => {
        // To the host's log through the window's error event (main.tsx), like an uncaught error.
        if (typeof reportError === "function") reportError(failed);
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
    if (!shown) return slow ? frame(<PartLoading />, "loading") : frame(null, "waiting");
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
 * asked for again on the next ask; the caller decides what shows meanwhile. Tests wait for it like for a part. */
export function lazyModule<T>(load: () => Promise<T>): LazyModule<T> {
  let loaded: T | null = null;
  let pending: Promise<T> | null = null;
  const get = () => {
    if (loaded !== null) return Promise.resolve(loaded);
    if (pending) return pending;
    const loading = pending = load().then(
      (value) => (loaded = value),
      (failed: unknown) => {
        pending = null;
        if (typeof reportError === "function") reportError(failed);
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

/** The interface's usual loading line (as in the settings areas). */
function PartLoading() {
  return <p className="muted part-loading" role="status"><LoaderCircle className="spin" size={15} aria-hidden="true" /> {t("Wird geladen …")}</p>;
}

function PartFailed({ onRetry, actions }: { onRetry: () => void; actions?: () => ReactNode }) {
  return <div className="info-box widget-error part-failed" role="alert">
    <AlertTriangle size={20} aria-hidden="true" />
    <span>{t("Dieser Teil von EmberDeck konnte nicht geladen werden. Starte EmberDeck neu; hilft das nicht, installiere es erneut.")}</span>
    <button className="secondary-button" onClick={onRetry}><RotateCcw size={16} aria-hidden="true" />{t("Erneut versuchen")}</button>
    {actions?.()}
  </div>;
}
