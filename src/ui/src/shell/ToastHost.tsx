import { useDeckActions, useToastState } from "../DeckContext";
import { t } from "../i18n";
import { openReport } from "../report/launch";
import { hostRole } from "../transport";

/** The short messages at the bottom (DeckContext toast, up to three, the same one with a counter); renders on its own
 * when a message comes or goes. An error of an action the person started (errorKey) offers "Bericht erstellen", which
 * opens Einstellungen → Problem melden for that action; a message with its own button (e.g. "Details" after a start
 * Windows blocked) keeps only that one, and plain notes get none. A phone or tablet always has the place for what only a screen
 * reader hears (`heard`): a live region has to be there before its words. */
export function ToastHost() {
  const { toasts, heard } = useToastState();
  const { dismissToast } = useDeckActions();
  const quiet = hostRole() === "remote" && <span className="sr-only" role="status">{heard}</span>;
  if (!toasts.length) return quiet || null;
  return (<>
    {quiet}
    <div className="toast-stack" role="status">
      {toasts.map((item) => (
        <div key={item.id} className={`toast glass ${item.action || item.errorKey ? "with-action" : ""}`}>
          <span>{t(item.text)}{item.count > 1 && <small className="toast-count"> ×{item.count}</small>}</span>
          {item.action ? <button className="toast-action" onClick={() => { item.action!.run(); dismissToast(item.id); }}>{item.action.label}</button>
            : item.errorKey && <button className="toast-action" onClick={() => { openReport({ source: "toast", errorKey: item.errorKey }); dismissToast(item.id); }}>
              {t("Bericht erstellen")}</button>}
        </div>
      ))}
    </div>
  </>);
}
