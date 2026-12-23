// Without the right „Bedienen“ notes and lists are only read on a device: their normal controls sit in a disabled box. The
// direct controls of lane L9t (widgets/NotesDirect.tsx) then change nothing – a note that opens in a sheet, "+N", tasks
// that say where the right is – but as buttons a disabled box would switch them off too. While they are shown they release
// the box (useReleaseReadOnly); with the normal controls it stays disabled. With the right it is `open`: what belongs to
// the PC alone is not there then (NotesWidgets.tsx).
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";

const ReadOnlyRelease = createContext<((released: boolean) => void) | null>(null);

/** The read-only box of a device's notes and lists. */
export function DeviceReadOnly({ open = false, children }: { open?: boolean; children: ReactNode }) {
  const [released, setReleased] = useState(false);
  return <ReadOnlyRelease.Provider value={setReleased}>
    <fieldset className="remote-readonly" disabled={!open && !released}>{children}</fieldset>
  </ReadOnlyRelease.Provider>;
}

/** Called by a part that edits nothing and needs its buttons: the box around it lets them work while it is shown. */
export function useReleaseReadOnly() {
  const release = useContext(ReadOnlyRelease);
  useLayoutEffect(() => {
    release?.(true);
    return () => release?.(false);
  }, [release]);
}
