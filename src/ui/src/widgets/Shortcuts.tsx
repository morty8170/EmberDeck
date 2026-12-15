// Shortcuts: programs, games, web pages and Windows settings as tiles; as many as fit, the rest behind "Alle".
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ExternalLink, Gamepad2, LayoutGrid, Monitor, Settings2 } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { hostRole } from "../transport";
import { Empty } from "./Basics";
import { DeviceAskDialog } from "./deviceParts";
import { useDeviceStart } from "./deviceStart";
import { startShortcut } from "./shortcutStart";

/** A tile's name fits on its one line: `needed` is the name's own width, `room` the tile's inner width (half a pixel of
 * rounding allowed). */
export const labelFits = (needed: number, room: number) => needed <= room + 0.5;

/** The tiles (by shortcut id) whose name does not fit on one line. On a phone or tablet those show only their icon, and
 * the name stays the button's name and tooltip, so no name is ever cut (remote.css). The name keeps its own width while it
 * is hidden, so it is measured the same way in both states. */
export function iconOnlyTiles(grid: HTMLElement): Set<string> {
  const iconOnly = new Set<string>();
  for (const button of grid.querySelectorAll<HTMLElement>(":scope > .shortcut-button[data-id]")) {
    const label = button.querySelector<HTMLElement>(":scope > span");
    if (!label) continue;
    const style = getComputedStyle(button);
    const room = button.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    if (!labelFits(label.scrollWidth, room)) iconOnly.add(button.dataset.id!);
  }
  return iconOnly;
}
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((id) => b.has(id));

export function ShortcutsWidget({ expanded = false, onOpen, group }: { expanded?: boolean; onOpen?: () => void; group?: string }) {
  const { run } = useDeckActions();
  const profile = useProfile();
  // The widget shows as many shortcuts as fit (tiles of at least 104 x 60 px); "Alle" only
  // appears when some do not fit.
  const box = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(4);
  useEffect(() => {
    if (expanded || !box.current) return;
    const element = box.current;
    const measure = () => {
      // Columns as actually rendered (other rules, e.g. in edit mode, may change the template).
      const { height } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const cols = Math.max(1, style.gridTemplateColumns.split(" ").filter(Boolean).length);
      const gap = parseFloat(style.rowGap) || 8;
      const rows = Math.max(1, Math.floor((height + gap) / (60 + gap)));
      setCapacity(cols * rows);
    };
    const observer = new ResizeObserver(measure); observer.observe(element); measure();
    return () => observer.disconnect();
  }, [expanded]);
  // A phone or tablet (only shown there with the tier Launch, over USB or Wi-Fi: remote/RemoteWidgets.tsx) starts a tile by its id,
  // every kind (lane L8b); the PC reads the rest from the saved profile, and a tile it marked to ask first asks here
  // (DeviceAsk.tsx). It has no "Alle" dialog: the tiles scroll (remote.css).
  const device = hostRole() !== "panel";
  const { refused, notice, start, question, answer } = useDeviceStart();
  const noteId = useId();
  const all = group && !expanded ? profile.shortcuts.filter((s) => (s.group ?? "") === group) : profile.shortcuts;
  // The widget has no visible header, so when not everything fits, the last tile becomes "Alle".
  const overflow = !expanded && !device && all.length > capacity;
  const visible = expanded ? all : overflow ? all.slice(0, Math.max(0, capacity - 1)) : all;
  // On a phone or tablet a name that does not fit shows the icon only (iconOnlyTiles). Measured again when the card, a
  // tile or a name changes size (rotation, text size, fonts loaded).
  const [iconOnly, setIconOnly] = useState<ReadonlySet<string>>(() => new Set());
  const names = visible.map((s) => `${s.id}:${s.label}`).join("|");
  useLayoutEffect(() => {
    const grid = box.current;
    if (!device || !grid) return;
    const measure = () => setIconOnly((was) => { const next = iconOnlyTiles(grid); return sameSet(was, next) ? was : next; });
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    for (const part of grid.querySelectorAll(":scope > .shortcut-button, :scope > .shortcut-button > span")) observer.observe(part);
    measure();
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [device, names]);
  return (
    <div ref={box} className={expanded ? "shortcut-grid all-shortcuts" : "shortcut-grid quick-shortcuts fill"}>
      {visible.map((shortcut, index) => (
        <button
          key={shortcut.id}
          className="shortcut-button"
          data-id={shortcut.id}
          data-icon-only={(device && iconOnly.has(shortcut.id)) || undefined}
          title={shortcut.label}
          aria-label={shortcut.label}
          aria-describedby={refused.has(shortcut.id) ? `${noteId}-${index}` : undefined}
          data-refused={refused.has(shortcut.id) || undefined}
          onClick={() =>
            void (device ? start(shortcut.id, shortcut.label, (confirmed) => startShortcut(shortcut.id, confirmed)) : run(
              shortcut.type === "system" ? "system.open" : "shortcut.run",
              shortcut.type === "system" ? { name: shortcut.target } : shortcut,
            ))
          }
        >
          {shortcut.icon ? (
            <img src={shortcut.icon} alt="" />
          ) : shortcut.type === "system" ? (
            <Monitor size={23} />
          ) : shortcut.type === "url" ? (
            <ExternalLink size={23} />
          ) : (
            <Gamepad2 size={23} />
          )}
          <span>{shortcut.label}</span>
          {refused.has(shortcut.id) && <small id={`${noteId}-${index}`}>{refused.get(shortcut.id)}</small>}
        </button>
      ))}
      {device && <span className="sr-only" role="status">{notice}</span>}
      {question && <DeviceAskDialog ask={question} onAnswer={answer} />}
      {overflow && <button className="shortcut-all" onClick={onOpen}><LayoutGrid size={18}/>{t("Alle")}{" "}{all.length}</button>}
      {profile.shortcuts.length === 0 && (
        <Empty
          icon={Gamepad2}
          title={t("Platz für deine Favoriten")}
          detail={t("Shortcuts in den Einstellungen hinzufügen.")}
        />
      )}
      {/* A chosen group without shortcuts (renamed, or its last one deleted): say so instead of an empty card. */}
      {profile.shortcuts.length > 0 && all.length === 0 && (
        <Empty
          icon={LayoutGrid}
          title={t("Keine Shortcuts in der Gruppe {name}", { name: group ?? "" })}
          detail={t("Shortcuts einer Gruppe zuordnen oder in den Widget-Einstellungen eine andere Gruppe wählen.")}
          action={device ? undefined : () => openSettingsTab("shortcuts")}
          actionLabel={t("Shortcuts bearbeiten")}
          actionIcon={Settings2}
        />
      )}
    </div>
  );
}
