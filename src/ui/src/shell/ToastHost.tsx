import { useDeckActions, useToastState } from "../DeckContext";
import { t } from "../i18n";

/** The short messages at the bottom (DeckContext toast, up to three, the same one with a counter); renders on its own
 * when a message comes or goes. */
export function ToastHost() {
  const { toasts } = useToastState();
  const { dismissToast } = useDeckActions();
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" role="status">
      {toasts.map((item) => (
        <div key={item.id} className={`toast glass ${item.action ? "with-action" : ""}`}>
          <span>{t(item.text)}{item.count > 1 && <small className="toast-count"> ×{item.count}</small>}</span>
          {item.action && <button className="toast-action" onClick={() => { item.action!.run(); dismissToast(item.id); }}>{item.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
