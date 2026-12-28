// The shortcuts on a phone or tablet: equal tiles that fill the card, the rest behind "+N" (direct/EvenTiles.tsx). A
// device starts a shortcut by its id only; the PC resolves the action, including any confirmation, and a tile it refuses
// says why (deviceStart.ts). Loaded only there (Shortcuts.tsx).
import { LayoutGrid } from "lucide-react";
import { FitLabel } from "../FitLabel";
import { t } from "../i18n";
import type { Shortcut } from "../types";
import { DeviceAskDialog } from "./deviceParts";
import { useDeviceStart } from "./deviceStart";
import { EvenTiles, type EvenTile } from "./direct/EvenTiles";
import { ShortcutIcon } from "./Shortcuts";
import { startShortcut } from "./shortcutStart";

/** Why the PC refused a start, then in fewer letters for a narrow tile, nothing rather than half a word. */
const wordings = (reason: string) => [reason, ...(reason === t("Nur am PC möglich.") ? [t("Nur am PC"), t("Am PC")] : [t("Nicht freigegeben"), t("Kein Recht")]), ""];

export function ShortcutsDevice({ shortcuts }: { shortcuts: readonly Shortcut[] }) {
  const { refused, notice, start, question, answer } = useDeviceStart();
  const tiles = shortcuts.map((shortcut): EvenTile => {
    const { id, label } = shortcut, reason = refused.get(id);
    return { names: [label], node: <button key={id} type="button" className="shortcut-button" data-id={id} title={reason ? `${label} · ${reason}` : label} aria-label={label}
      aria-description={reason} data-refused={!!reason || undefined} onClick={() => void start(id, label, (token) => startShortcut(id, token))}>
      <ShortcutIcon shortcut={shortcut} /><span>{label}</span>{reason && <small><FitLabel options={wordings(reason)} /></small>}
    </button> };
  });
  return <>
    <EvenTiles title={t("Shortcuts")} icon={<LayoutGrid size={20} />} tiles={tiles} />
    <span className="sr-only" role="status">{notice}</span>
    {question && <DeviceAskDialog ask={question} onAnswer={answer} />}
  </>;
}
