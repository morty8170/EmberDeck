// Whether a direct tile lies under the open "+N" sheet that shows the same tile again (PcControlDirect.tsx FittedTiles):
// the covered one rests – no brightness or monitor reads of its own – and the one in the sheet reads; it reads again at
// once when the sheet closes. Only the device's lazy parts use it (PcControlDirect.tsx, DeviceOled.tsx), never the
// panel's start.
import { createContext, useContext } from "react";

export const UnderSheet = createContext(false);
export const useUnderSheet = () => useContext(UnderSheet);
