// Error boundaries: an error while drawing one widget, card or dialog only replaces that part with a short notice and
// "Erneut versuchen" instead of emptying the whole interface. The boundary around the whole app offers to load the
// interface again. Reporting to the host's log happens centrally (main.tsx, createRoot's onCaughtError).
import { Component, type ReactNode } from "react";
import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";
import { t } from "./i18n";

interface Props { children: ReactNode; fallback: (retry: () => void) => ReactNode }
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children; }
}

/** Inside a widget card or a card of a fixed view. */
export function WidgetBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary fallback={(retry) => <div className="widget-error" role="alert">
    <AlertTriangle size={20} aria-hidden="true" />
    <span>{t("Widget konnte nicht angezeigt werden.")}</span>
    <button className="secondary-button" onClick={retry}><RotateCcw size={16} />{t("Erneut versuchen")}</button>
  </div>}>{children}</ErrorBoundary>;
}

/** Inside every dialog (settings, mixer, AI center …): the window stays and can be closed. */
export function DialogBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary fallback={(retry) => <div className="info-box widget-error" role="alert">
    <AlertTriangle size={20} aria-hidden="true" />
    <span>{t("Dieser Bereich konnte nicht angezeigt werden.")}</span>
    <button className="secondary-button" onClick={retry}><RotateCcw size={16} />{t("Erneut versuchen")}</button>
  </div>}>{children}</ErrorBoundary>;
}

/** Around the whole interface (dock, pages, dialogs): a last resort that loads the interface again. */
export function RootBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary fallback={() => <div className="root-error" role="alert">
    <AlertTriangle size={32} aria-hidden="true" />
    <h1>{t("Die Oberfläche hat einen Fehler")}</h1>
    <p>{t("Deine Einstellungen sind gespeichert. Neu laden holt alles vom Windows-Teil zurück.")}</p>
    <button className="primary-button" onClick={() => window.location.reload()}><RefreshCw size={18} />{t("Neu laden")}</button>
  </div>}>{children}</ErrorBoundary>;
}
