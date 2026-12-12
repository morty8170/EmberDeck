// The small card top right (tour offer, what's new, update notice and countdown, community invitation). It is not a
// dialog: it takes no focus and blocks nothing, so it is a named region that screen readers announce politely when it
// appears. Escape while the focus is inside answers it like its first quiet button ("Später", "Schließen"). It lies
// below every dialog (--z-hint in styles/base.css), so it never covers a dialog's X.
import type { ReactNode } from "react";

export function HintCard({ label, onDismiss, children }: { label: string; onDismiss: () => void; children: ReactNode }) {
  return <div className="hint-card" role="region" aria-live="polite" aria-label={label}
    onKeyDown={(event) => { if (event.key !== "Escape") return; event.stopPropagation(); onDismiss(); }}>
    {children}
  </div>;
}
