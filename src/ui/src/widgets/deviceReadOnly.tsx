// Notes and lists are read on a device, never edited there (RemoteGate in remote/RemoteWidgets.tsx): their normal controls
// sit in a disabled box. The direct controls of lane L9t (widgets/NotesDirect.tsx) edit nothing – a note that opens in a
// sheet, "+N", entries that say ticking is done on the PC – but as buttons a disabled box would switch them off too. While
// they are shown they release the box (useReleaseReadOnly); with the normal controls it stays disabled as before.
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";

const ReadOnlyRelease = createContext<((released: boolean) => void) | null>(null);

/** The read-only box of a device's notes and lists. */
export function DeviceReadOnly({ children }: { children: ReactNode }) {
  const [released, setReleased] = useState(false);
  return <ReadOnlyRelease.Provider value={setReleased}>
    <fieldset className="remote-readonly" disabled={!released}>{children}</fieldset>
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
