// Where "Layout anpassen" leads, by the usage (decision A4): with a panel only (or while the usage is unknown) into the
// panel's layout editor as before; with phones and tablets only into the editor of the device (its own preview in the
// device centre); with both the user is asked what to adjust. Pure: the dialog and the jump live in App.tsx.
import type { Usage } from "../types";

export interface EditDevice { id: string; name: string; form: "phone" | "tablet" }

export type EditTarget =
  | { kind: "panel" }
  | { kind: "device"; id: string }
  | { kind: "choose"; devices: EditDevice[]; panel: boolean }
  | { kind: "pair-first" };

export function editTarget(usage: Usage | null, devices: EditDevice[]): EditTarget {
  if (usage === "both") return { kind: "choose", devices, panel: true };
  if (usage === "devices") {
    if (devices.length === 0) return { kind: "pair-first" };
    if (devices.length === 1) return { kind: "device", id: devices[0].id };
    return { kind: "choose", devices, panel: false };
  }
  return { kind: "panel" };
}
